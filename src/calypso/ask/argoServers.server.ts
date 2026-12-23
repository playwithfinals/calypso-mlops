// The three public Argo servers a float's latest profile can come from.
//   erddap  Ifremer ERDDAP: a query server that returns CSV rows
//   gdac    the Argo Global Data Assembly Centre file server (Ifremer)
//   s3      the public copy of the GDAC on Amazon S3
// The two GDAC servers hold the original NetCDF files that floats' data
// centres publish, so they're read with netcdf.server.ts.
import { readNetcdf } from "./netcdf.server";

export type ServerId = "erddap" | "gdac" | "s3";
export const SERVER_IDS: ServerId[] = ["erddap", "gdac", "s3"];
export const SERVER_NAMES: Record<ServerId, string> = {
  erddap: "Ifremer ERDDAP",
  gdac: "Argo GDAC (Ifremer)",
  s3: "Argo GDAC mirror (S3)",
};

const ERDDAP = "https://erddap.ifremer.fr/erddap/tabledap/ArgoFloats.csv";
const GDAC = "https://data-argo.ifremer.fr";
const S3 = "https://argo-gdac-sandbox.s3.amazonaws.com";
const TIMEOUT_MS = 10000; // GDAC listings for long-lived floats can take several seconds
const LOOKBACK_DAYS = 12; // ERDDAP query window when we have no profile yet
const MAX_LOOKBACK_DAYS = 60; // never ask for more than this, to keep queries light

type Reading = { pressureDbar: number; temperatureC: number; salinityPsu: number };
export type LatestProfile = {
  time: string;
  lat: number;
  lon: number;
  readings: Reading[];
  fixes: { lat: number; lon: number; time: string }[];
  mode?: string | undefined; // Argo's data mode: R, A or D
};

const GOOD_QC = new Set(["1", "2"]); // good, probably good

// ---- ERDDAP ---------------------------------------------------------------

// Columns requested from ERDDAP, in this order.
export const COLUMNS =
  "cycle_number,time,latitude,longitude,data_mode," +
  "pres,temp,psal,pres_qc,temp_qc,psal_qc," +
  "pres_adjusted,temp_adjusted,psal_adjusted,pres_adjusted_qc,temp_adjusted_qc,psal_adjusted_qc";

// Picks the values Argo recommends, like argopy's "standard" mode: adjusted
// values for corrected profiles (data mode A or D), raw values for
// real-time ones (R), and only readings flagged good or probably good.
function csvReading(cols: string[]): Reading | null {
  const [, , , , mode, p, t, s, pq, tq, sq, pa, ta, sa, paq, taq, saq] = cols;
  const useAdjusted = mode === "A" || mode === "D";
  const v = useAdjusted ? [pa, ta, sa, paq, taq, saq] : [p, t, s, pq, tq, sq];
  if (![v[3], v[4], v[5]].every((q) => GOOD_QC.has(q ?? ""))) return null;
  if (v.slice(0, 3).some((x) => x === undefined || x === "")) return null;
  const r = { pressureDbar: Number(v[0]), temperatureC: Number(v[1]), salinityPsu: Number(v[2]) };
  // Below 0 dbar the sensor is out of the water.
  return [r.pressureDbar, r.temperatureC, r.salinityPsu].every(Number.isFinite) &&
    r.pressureDbar >= 0
    ? r
    : null;
}

// Parses ERDDAP's CSV (header row, units row, then data) and keeps the
// newest cycle. Returns null if there's nothing usable.
export function parseErddapCsv(csv: string): LatestProfile | null {
  const rows = csv.trim().split("\n").slice(2);
  let best = -1;
  const byCycle = new Map<
    number,
    { time: string; lat: number; lon: number; readings: Reading[] }
  >();
  for (const line of rows) {
    const cols = line.split(",");
    const [cyc, time, lat, lon] = cols;
    const c = Number(cyc);
    const r = csvReading(cols);
    if (!Number.isFinite(c) || !time || !r) continue;
    if (!byCycle.has(c)) byCycle.set(c, { time, lat: Number(lat), lon: Number(lon), readings: [] });
    byCycle.get(c)!.readings.push(r);
    if (c > best) best = c;
  }
  const latest = byCycle.get(best);
  if (!latest || !latest.readings.length) return null;
  const fixes = [...byCycle.keys()]
    .sort((a, b) => a - b)
    .map((k) => {
      const p = byCycle.get(k)!;
      return { lat: p.lat, lon: p.lon, time: p.time };
    });
  const readings = latest.readings.sort((a, b) => a.pressureDbar - b.pressureDbar);
  return { time: latest.time, lat: latest.lat, lon: latest.lon, readings, fixes };
}

// Only rows after `since` (the profile we already have), so a float with
// nothing new costs one tiny "no rows" reply.
export function erddapStart(since: string | null, now = Date.now()): string {
  const floor = now - MAX_LOOKBACK_DAYS * 86_400_000;
  const t = since ? Date.parse(since) : NaN;
  const start = Number.isFinite(t) ? Math.max(t, floor) : now - LOOKBACK_DAYS * 86_400_000;
  return new Date(start).toISOString().replace(/\.\d+Z$/, "Z");
}

async function fromErddap(
  wmo: number,
  since: string | null,
  fetchImpl: typeof fetch,
): Promise<LatestProfile | null> {
  const query = `${COLUMNS}&platform_number="${Math.trunc(wmo)}"&time>${erddapStart(since)}`;
  const res = await fetchImpl(`${ERDDAP}?${encodeURI(query)}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 404) return null; // ERDDAP's answer for "no matching rows"
  if (!res.ok) throw new Error(`ERDDAP ${res.status}`);
  return parseErddapCsv(await res.text());
}

// ---- GDAC files (Ifremer and S3) -----------------------------------------

// The newest core profile file among a float's file names: R (real-time)
// or D (delayed-mode) files, ascending only (a "D" after the cycle number
// marks a descending profile; BR/SR files are other sensors).
export function latestProfileFile(names: string[], wmo: number): string | null {
  const re = new RegExp(`^([RD])${Math.trunc(wmo)}_(\\d+)\\.nc$`);
  let best: { name: string; cyc: number } | null = null;
  for (const n of names) {
    const m = re.exec(n);
    if (m && (!best || Number(m[2]) > best.cyc)) best = { name: n, cyc: Number(m[2]) };
  }
  return best?.name ?? null;
}

const FILL = 99990; // Argo fill value is 99999; anything this large is missing

// Reads profile 0 (the primary profile) of an Argo profile file, with the
// same value and QC rules as the ERDDAP path.
export function parseArgoProfile(buf: ArrayBuffer): LatestProfile | null {
  const nc = readNetcdf(buf);
  const str = (n: string) => ((nc.read(n) as string[] | null) ?? [])[0] ?? "";
  const num = (n: string) => (nc.read(n) as number[] | null) ?? [];
  const mode = str("DATA_MODE")[0];
  const adj = mode === "A" || mode === "D" ? "_ADJUSTED" : "";
  const nLevels = nc.vars.get("PRES")?.shape[1] ?? 0;
  const [p = [], t = [], s = []] = ["PRES", "TEMP", "PSAL"].map((k) =>
    num(k + adj).slice(0, nLevels),
  );
  const [pq = "", tq = "", sq = ""] = ["PRES", "TEMP", "PSAL"].map((k) => str(`${k}${adj}_QC`));
  const readings: Reading[] = [];
  for (let i = 0; i < nLevels; i++) {
    const v = [p[i], t[i], s[i]];
    if (v.some((x) => x === undefined || !Number.isFinite(x) || Math.abs(x) > FILL)) continue;
    if (p[i]! < 0) continue; // out of the water
    if (![pq[i], tq[i], sq[i]].every((q) => GOOD_QC.has(q ?? ""))) continue;
    readings.push({
      pressureDbar: Math.round(p[i]! * 100) / 100,
      temperatureC: Math.round(t[i]! * 1000) / 1000,
      salinityPsu: Math.round(s[i]! * 10000) / 10000,
    });
  }
  const juld = num("JULD")[0];
  const lat = num("LATITUDE")[0];
  const lon = num("LONGITUDE")[0];
  if (
    !readings.length ||
    juld === undefined ||
    juld > FILL ||
    lat === undefined ||
    lon === undefined ||
    // A position or time that Argo estimated (8) or doubts isn't a measurement.
    !GOOD_QC.has(str("POSITION_QC")[0] ?? "") ||
    !GOOD_QC.has(str("JULD_QC")[0] ?? "")
  )
    return null;
  // JULD is days since 1950-01-01 00:00 UTC.
  const time = new Date(Date.UTC(1950, 0, 1) + juld * 86_400_000)
    .toISOString()
    .replace(/\.\d+Z$/, "Z");
  readings.sort((a, b) => a.pressureDbar - b.pressureDbar);
  return { time, lat, lon, readings, fixes: [{ lat, lon, time }], mode };
}

async function fromGdac(server: "gdac" | "s3", wmo: number, dac: string, fetchImpl: typeof fetch) {
  const dir = `dac/${dac}/${Math.trunc(wmo)}/profiles/`;
  const listUrl = server === "gdac" ? `${GDAC}/${dir}` : `${S3}/?list-type=2&prefix=pub/${dir}`;
  const list = await fetchImpl(listUrl, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (list.status === 404) return null; // no such float on this server
  if (!list.ok) throw new Error(`${server} ${list.status}`);
  const text = await list.text();
  const names =
    server === "gdac"
      ? [...text.matchAll(/href="([^"/]+\.nc)"/g)].map((m) => m[1]!)
      : [...text.matchAll(/<Key>[^<]*\/([^/<]+\.nc)<\/Key>/g)].map((m) => m[1]!);
  const file = latestProfileFile(names, wmo);
  if (!file) return null;
  const url = server === "gdac" ? `${GDAC}/${dir}${file}` : `${S3}/pub/${dir}${file}`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${server} ${res.status}`);
  return parseArgoProfile(await res.arrayBuffer());
}

// The float's latest profile from one server, or null if it has none.
// Throws if the server doesn't answer.
export function fetchLatest(
  server: ServerId,
  wmo: number,
  dac: string | null,
  fetchImpl: typeof fetch = fetch,
  since: string | null = null,
): Promise<LatestProfile | null> {
  if (server === "erddap") return fromErddap(wmo, since, fetchImpl);
  if (!dac || !/^[a-z]+$/.test(dac)) return Promise.resolve(null);
  return fromGdac(server, wmo, dac, fetchImpl);
}
