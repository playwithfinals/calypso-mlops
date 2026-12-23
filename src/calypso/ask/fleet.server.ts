// The Argo fleet: every float that surfaced in the last 7 days, from the
// Argo GDAC's index of this week's profiles. The daily data job
// (scripts/build-floats.ts) keeps 100 of them up to date (nextFloats), each
// with a complete profile (isComplete) and picked by chance (shuffled).
// "Ask this float" uses the same reader for a float's newest file.
import { parseArgoProfile } from "./argoServers.server";
import type { FloatData } from "./liveFloat.server";
import { readNetcdf } from "./netcdf.server";

const INDEX_URLS = [
  "https://data-argo.ifremer.fr/ar_index_this_week_prof.txt",
  "https://argo-gdac-sandbox.s3.amazonaws.com/pub/idx/ar_index_this_week_prof.txt", // up to a day behind
];
const FILE_SERVERS = [
  "https://data-argo.ifremer.fr/dac/", // the GDAC itself
  "https://argo-gdac-sandbox.s3.amazonaws.com/pub/dac/", // its copy on S3
];
const INDEX_TTL_MS = 10 * 60 * 1000; // Argo adds to the index all day long
const TTL_MS = 60 * 60 * 1000; // each profile is kept an hour
const TIMEOUT_MS = 10_000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// `cycle` is the dive number, from the file name (R1902111_089.nc is
// float 1902111's dive 89).
export type FleetFloat = {
  wmo: number;
  lat: number;
  lon: number;
  time: string;
  dac: string;
  file: string;
  cycle: number;
};

// One line of the index: file,date,latitude,longitude,ocean,profiler_type,
// institution,date_update, e.g.
// aoml/1901514/profiles/R1901514_549.nc,20261207192320,1.627,44.637,I,846,AO,20261208194037
// Keeps each float's newest core profile (R or D files; not the B/S
// files of extra sensors, and not descending profiles, which end in "D").
// The index lists files *updated* this week, which includes old profiles
// that scientists re-checked, so with `since` (ms) floats whose newest
// profile is older than that are left out.
export function parseFleetIndex(text: string, since = -Infinity): FleetFloat[] {
  const latest = new Map<number, FleetFloat>();
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#") || line.startsWith("file,")) continue;
    const [file = "", date = "", lat = "", lon = ""] = line.split(",");
    const m = /^([a-z]+)\/(\d+)\/profiles\/[RD](\d+)_(\d+)\.nc$/.exec(file);
    if (!m || m[2] !== m[3] || !/^\d{14}$/.test(date)) continue;
    const la = Number(lat);
    const lo = Number(lon);
    if (
      !lat ||
      !lon ||
      !Number.isFinite(la) ||
      !Number.isFinite(lo) ||
      Math.abs(la) > 90 ||
      Math.abs(lo) > 180
    )
      continue;
    const time = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T${date.slice(8, 10)}:${date.slice(10, 12)}:${date.slice(12, 14)}Z`;
    const wmo = Number(m[2]);
    const prev = latest.get(wmo);
    if (!prev || time > prev.time)
      latest.set(wmo, { wmo, lat: la, lon: lo, time, dac: m[1]!, file, cycle: Number(m[4]) });
  }
  return [...latest.values()]
    .filter((f) => Date.parse(f.time) >= since)
    .sort((a, b) => a.wmo - b.wmo);
}

let fleet: { at: number; floats: FleetFloat[] } | null = null;

// The fleet, from the cache if it's less than ten minutes old. If the GDAC
// doesn't answer, the last good copy is used; with none, this throws.
export async function getFleetFloats(
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
): Promise<{ at: number; floats: FleetFloat[] }> {
  if (fleet && now - fleet.at < INDEX_TTL_MS) return fleet;
  let lastError: unknown = null;
  for (const url of INDEX_URLS) {
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`GDAC index ${res.status}`);
      const floats = parseFleetIndex(await res.text(), now - WEEK_MS);
      if (floats.length < 100) throw new Error(`GDAC index has only ${floats.length} floats`);
      return (fleet = { at: now, floats });
    } catch (e) {
      lastError = e;
    }
  }
  if (!fleet) throw lastError;
  return fleet;
}

const profiles = new Map<string, { at: number; float: FloatData | null }>();

// One float's profile file (e.g. "bodc/1902111/profiles/R1902111_089.nc"),
// from the GDAC, or its S3 copy if the GDAC fails. Null if it has no
// readings flagged good.
export async function readProfileFile(
  wmo: number,
  file: string,
  fetchImpl: typeof fetch = fetch,
): Promise<FloatData | null> {
  const hit = profiles.get(file);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.float;
  let lastError: unknown = null;
  for (const base of FILE_SERVERS) {
    try {
      const res = await fetchImpl(base + file, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`${res.status}`);
      const p = parseArgoProfile(await res.arrayBuffer());
      const float: FloatData | null = p
        ? {
            wmo,
            lat: p.lat,
            lon: p.lon,
            time: p.time,
            surfaceTempC: p.readings[0]!.temperatureC,
            maxDepthDbar: p.readings[p.readings.length - 1]!.pressureDbar,
            depthProfile: p.readings,
            trajectory: p.fixes,
            dac: file.split("/")[0]!,
            mode: p.mode,
            file,
          }
        : null;
      profiles.set(file, { at: Date.now(), float });
      if (profiles.size > 500) profiles.delete(profiles.keys().next().value!);
      return float;
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

// A float's newest profile, looked up in this week's index (for "Ask this
// float"). Null if the float isn't in the index.
export async function loadFleetFloat(
  wmo: number,
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
): Promise<FloatData | null> {
  const f = (await getFleetFloats(fetchImpl, now)).floats.find((x) => x.wmo === wmo);
  return f ? readProfileFile(wmo, f.file, fetchImpl) : null;
}

// Whether a profile is good enough to show: it starts near the surface, goes
// down to about 2,000 dbar, and has no big hole in between (a hole would mean
// guessing the temperature at that depth). And its top reading fits the water
// just below: near the surface a float's salt sensor can be half in the air,
// and Argo's automatic checks sometimes pass that as good.
export const COMPLETE = { top: 10, bottom: 1900, gap: 150, saltJump: 0.5 };
export function isComplete(f: FloatData): boolean {
  const p = f.depthProfile.map((r) => r.pressureDbar);
  const below = f.depthProfile.find((r) => r.pressureDbar >= Math.max(4, p[0]! + 1));
  return (
    p.length > 0 &&
    p[0]! <= COMPLETE.top &&
    p[p.length - 1]! >= COMPLETE.bottom &&
    p.every((v, i) => i === 0 || v - p[i - 1]! <= COMPLETE.gap) &&
    Math.abs(below!.salinityPsu - f.depthProfile[0]!.salinityPsu) <= COMPLETE.saltJump
  );
}

// The floats in an order that depends only on their ID numbers, not on where
// they are. The first 100 are a fair sample: where Argo has many floats, the
// map does too. The same floats stay in front from one day to the next.
export function shuffled<T extends { wmo: number }>(floats: T[]): T[] {
  const key = (wmo: number) => {
    const h = Math.imul(wmo ^ (wmo >>> 15), 2654435761);
    return (h ^ (h >>> 13)) >>> 0;
  };
  return [...floats].sort((a, b) => key(a.wmo) - key(b.wmo));
}

const round = (v: number, digits: number) => Number(v.toFixed(digits));

// A float as it's written in the data file.
export const toRow = (
  f: FloatData,
  track: FloatData["trajectory"],
  launched: string | null = null,
) => ({
  wmo: f.wmo,
  launched, // the day it was put in the water
  dac: f.dac,
  mode: f.mode,
  file: f.file,
  lat: round(f.lat, 3),
  lon: round(f.lon, 3),
  time: f.time,
  pressure_dbar: f.depthProfile.map((r) => round(r.pressureDbar, 1)),
  temperature_c: f.depthProfile.map((r) => round(r.temperatureC, 3)),
  salinity_psu: f.depthProfile.map((r) => round(r.salinityPsu, 3)),
  trajectory: track.map((p) => ({ lat: round(p.lat, 3), lon: round(p.lon, 3), time: p.time })),
});

// For every visit and download: the floats on the map that have surfaced since,
// read from their newest files. `have` is [wmo, time of the profile on the map].
// `at` is when Argo's index was read.
export async function newerProfiles(
  have: [number, string][],
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
) {
  const known = new Map(have.map(([wmo, time]) => [wmo, Date.parse(time)]));
  const { at, floats } = await getFleetFloats(fetchImpl, now);
  const newer = floats
    .filter((f) => Date.parse(f.time) > (known.get(f.wmo) ?? Infinity) + 60_000)
    .slice(0, 40); // a few days' worth; keeps one visit cheap
  const opened = await Promise.all(
    newer.map((f) => readProfileFile(f.wmo, f.file, fetchImpl).catch(() => null)),
  );
  const rows = opened
    .filter((f): f is FloatData => !!f && isComplete(f))
    .map((f) => toRow(f, [{ lat: f.lat, lon: f.lon, time: f.time }]));
  return { at, rows };
}

export type Row = ReturnType<typeof toRow>;
const COUNT = 100;
const SILENT_MS = 30 * 24 * 60 * 60 * 1000; // about three missed dives
const MIN_TRACK = 5;
const MOST_TRIES = 100; // how many other floats to look at for a free place

// Checks the rounded numbers, the ones that get saved.
const rowIsComplete = (r: Row) =>
  isComplete({
    depthProfile: r.pressure_dbar.map((pressureDbar, i) => ({
      pressureDbar,
      temperatureC: r.temperature_c[i],
      salinityPsu: r.salinity_psu[i],
    })),
  } as FloatData);

// For the daily data job: tomorrow's 100 floats, from today's (`before`). A
// float stays, with its newest complete dive, until it has been silent for 30
// days. Then the next one in `shuffled` order takes its place; if none can be
// read, it stays a little longer. Throws if Argo can't be read.
export async function nextFloats(
  before: Row[],
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
): Promise<Row[]> {
  const week = (await getFleetFloats(fetchImpl, now)).floats;
  const newest = new Map(week.map((f) => [f.wmo, f]));
  let tried = 0;
  let failed = 0;
  const open = async (f: FleetFloat) => {
    tried++;
    try {
      return await readProfileFile(f.wmo, f.file, fetchImpl);
    } catch {
      failed++;
      return null;
    }
  };

  const rows: Row[] = [];
  for (let i = 0; i < before.length; i += 20) {
    const batch = before.slice(i, i + 20);
    const tracks = await fetchTracks(
      batch.map((r) => r.wmo),
      fetchImpl,
      now,
    ).catch(() => new Map<number, FloatData["trajectory"]>());
    rows.push(
      ...(await Promise.all(
        batch.map(async (old) => {
          const f = newest.get(old.wmo);
          // The same dive is read again too: Argo may have corrected it.
          const dive = f && Date.parse(f.time) >= Date.parse(old.time) ? await open(f) : null;
          const known = tracks.get(old.wmo) ?? [];
          const track = known.length >= MIN_TRACK ? known : old.trajectory;
          if (!dive) return old;
          const row = toRow(dive, withDive(track, dive), old.launched);
          return rowIsComplete(row) ? row : old;
        }),
      )),
    );
  }
  if (failed > tried / 2) throw new Error(`${failed} of ${tried} files didn't load`);

  const isSilent = (r: Row) => now - Date.parse(r.time) > SILENT_MS;
  const alive = rows.filter((r) => !isSilent(r)).slice(0, COUNT);
  const silent = rows.filter(isSilent).sort((a, b) => (a.time < b.time ? 1 : -1));
  const had = new Set(rows.map((r) => r.wmo));
  const others = shuffled(week).filter((f) => !had.has(f.wmo));
  for (const f of others.slice(0, MOST_TRIES)) {
    if (alive.length >= COUNT) break;
    const dive = await open(f);
    if (!dive || !isComplete(dive)) continue;
    const track = (await fetchTracks([f.wmo], fetchImpl, now).catch(() => null))?.get(f.wmo) ?? [];
    const row = toRow(dive, withDive(track, dive));
    if (row.trajectory.length < MIN_TRACK || !rowIsComplete(row)) continue;
    alive.push({ ...row, launched: await readLaunch(f.wmo, f.dac, fetchImpl) });
  }
  return [...alive, ...silent].slice(0, COUNT);
}

// The day a float was deployed, from Argo's file about the float itself. Null if
// that can't be read (some are in a newer format than our reader knows).
async function readLaunch(wmo: number, dac: string, fetchImpl: typeof fetch) {
  for (const base of FILE_SERVERS) {
    try {
      const res = await fetchImpl(`${base}${dac}/${wmo}/${wmo}_meta.nc`, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const date = (
        (readNetcdf(await res.arrayBuffer()).read("LAUNCH_DATE") as string[] | null) ?? []
      ).join("");
      const m = /^((?:19|20)\d\d)(\d\d)(\d\d)/.exec(date);
      if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    } catch {
      // try the next server
    }
  }
  return null;
}

// A drift track that ends at this dive. ERDDAP can be a few hours behind.
function withDive(track: FloatData["trajectory"], f: FloatData) {
  const last = track[track.length - 1];
  const behind = !last || Date.parse(f.time) - Date.parse(last.time) > 3_600_000;
  return (behind ? [...track, { lat: f.lat, lon: f.lon, time: f.time }] : track).slice(
    -TRACK_POINTS,
  );
}

const TRACK_DAYS = 160;
const TRACK_POINTS = 15; // about 150 days of drift

// ERDDAP's positions (wmo, dive, time, lat, lon) as one track per float,
// oldest first: one position per dive, for the last 15 dives.
export function parseTracks(csv: string): Map<number, FloatData["trajectory"]> {
  const byFloat = new Map<number, Map<number, FloatData["trajectory"][number]>>();
  for (const line of csv.trim().split("\n").slice(2)) {
    const [wmo, dive, time, lat, lon] = line.split(",");
    if (
      !wmo ||
      !dive ||
      !time ||
      !lat ||
      !lon ||
      !Number.isFinite(Number(lat)) ||
      !Number.isFinite(Number(lon))
    )
      continue;
    const dives = byFloat.get(Number(wmo)) ?? new Map();
    dives.set(Number(dive), { lat: Number(lat), lon: Number(lon), time });
    byFloat.set(Number(wmo), dives);
  }
  return new Map(
    [...byFloat].map(([wmo, dives]) => [
      wmo,
      [...dives]
        .sort((a, b) => a[0] - b[0])
        .map(([, fix]) => fix)
        .slice(-TRACK_POINTS),
    ]),
  );
}

const erddapUrl = (query: string) =>
  `https://erddap.ifremer.fr/erddap/tabledap/ArgoFloats.csv?${encodeURI(query).replace(/\|/g, "%7C")}`;

// Where these floats surfaced over the last few months before `now`, from
// ERDDAP.
export async function fetchTracks(
  wmos: number[],
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
) {
  const day = (t: number) => new Date(t).toISOString().slice(0, 19) + "Z";
  const since = day(now - TRACK_DAYS * 86_400_000).slice(0, 10);
  const query =
    `platform_number,cycle_number,time,latitude,longitude&platform_number=~"${wmos.join("|")}"` +
    `&position_qc=~"[12]"&time>=${since}T00:00:00Z&time<=${day(now + 60_000)}&distinct()`;
  const res = await fetchImpl(erddapUrl(query), { signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`ERDDAP ${res.status}`);
  return parseTracks(await res.text());
}
