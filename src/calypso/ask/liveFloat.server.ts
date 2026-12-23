// Gets a float's latest profile from a live Argo server when someone asks
// about it, so answers use today's data, not only the daily snapshot.
// The visitor picks the server in the "Data servers" panel; "auto" tries
// ERDDAP, then the GDAC, then the S3 mirror. Results are cached an hour per
// float and server. If no server has anything newer, the bundled float is
// used as is.
import {
  fetchLatest,
  SERVER_IDS,
  SERVER_NAMES,
  type LatestProfile,
  type ServerId,
} from "./argoServers.server";

export { parseErddapCsv as parseLatestProfile } from "./argoServers.server";

const HIT_TTL_MS = 60 * 60 * 1000;
const MISS_TTL_MS = 10 * 60 * 1000;

type Reading = { pressureDbar: number; temperatureC: number; salinityPsu: number };
type Fix = { lat: number; lon: number; time: string };
export type FloatData = {
  wmo: number;
  lat: number;
  lon: number;
  time: string;
  surfaceTempC: number;
  maxDepthDbar: number;
  depthProfile: Reading[];
  trajectory: Fix[];
  dac?: string | null;
  mode?: string | undefined; // Argo's data mode: R, A or D
  file?: string; // its file on the GDAC, e.g. aoml/3902319/profiles/R3902319_120.nc
};
export type Source = ServerId | "auto" | "snapshot";
// answered: at least one server replied (false means every one tried was
// down or too slow, so "nothing newer" isn't known).
export type LiveResult = {
  float: FloatData;
  live: boolean;
  server: string | null;
  answered: boolean;
};

// Keeps the raw profile each server gave, not a merged float.
const cache = new Map<
  string,
  { at: number; latest: LatestProfile | null; server: ServerId | null; answered: boolean }
>();

// The bundled float, updated with the newest profile if the server has one.
export function mergeLatest(bundled: FloatData, latest: LatestProfile | null): FloatData | null {
  if (!latest || Date.parse(latest.time) <= Date.parse(bundled.time)) return null;
  const known = new Set(bundled.trajectory.map((f) => f.time.slice(0, 16)));
  const newFixes = latest.fixes.filter(
    (f) => !known.has(f.time.slice(0, 16)) && Date.parse(f.time) > Date.parse(bundled.time),
  );
  return {
    ...bundled,
    time: latest.time,
    lat: latest.lat,
    lon: latest.lon,
    depthProfile: latest.readings,
    surfaceTempC: latest.readings[0]!.temperatureC,
    maxDepthDbar: latest.readings[latest.readings.length - 1]!.pressureDbar,
    trajectory: [...bundled.trajectory, ...newFixes].slice(-15),
  };
}

export async function getLatestFloat(
  bundled: FloatData,
  source: Source = "auto",
  fetchImpl: typeof fetch = fetch,
): Promise<LiveResult> {
  if (source === "snapshot") return { float: bundled, live: false, server: null, answered: true };
  const result = (
    latest: LatestProfile | null,
    server: ServerId | null,
    answered: boolean,
  ): LiveResult => {
    // Compared with the bundled float on every call, so a newer data file
    // is never hidden behind an older cached answer.
    const fresh = server ? mergeLatest(bundled, latest) : null;
    return fresh && server
      ? { float: fresh, live: true, server: SERVER_NAMES[server], answered: true }
      : { float: bundled, live: false, server: null, answered };
  };
  const key = `${bundled.wmo}:${source}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < (hit.latest ? HIT_TTL_MS : MISS_TTL_MS)) {
    return result(hit.latest, hit.server, hit.answered);
  }
  let latest: LatestProfile | null = null;
  let used: ServerId | null = null;
  let answered = false;
  for (const server of source === "auto" ? SERVER_IDS : [source]) {
    // The GDAC servers file floats under their data centre; without it
    // they can't be asked.
    if (server !== "erddap" && !bundled.dac) continue;
    try {
      const p = await fetchLatest(
        server,
        bundled.wmo,
        bundled.dac ?? null,
        fetchImpl,
        bundled.time,
      );
      answered = true;
      if (mergeLatest(bundled, p)) {
        latest = p;
        used = server;
      }
      // The servers hold the same Argo data, so "auto" stops at the first
      // one that answers and asks the next only if one is down or slow.
      break;
    } catch {
      // slow or down: try the next one
    }
  }
  // Failures are kept only a minute, so a server that comes back is used soon.
  const at = answered ? Date.now() : Date.now() - MISS_TTL_MS + 60_000;
  cache.set(key, { at, latest, server: used, answered });
  return result(latest, used, answered);
}
