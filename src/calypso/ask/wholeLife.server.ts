// Every dive a float has ever made, or one year of them, for the graphs, the PDF
// and the CSV. Argo keeps them in one file per float, <wmo>_prof.nc; if a newer
// dive is already in Argo's list, its own file is read too. Same rules as
// everywhere else: adjusted values for modes A and D, raw ones for R, only
// readings flagged 1 or 2, none above the water.
//
// The ranges and counts are worked out from every reading. To keep the page
// light, the dives themselves are thinned: one real reading (never an average)
// per 5 dbar down to 200, per 10 to 1,000 and per 20 below that, plus each
// dive's highest and lowest temperature and salinity, so no odd reading hides.
import { getFleetFloats } from "./fleet.server";
import { readNetcdf } from "./netcdf.server";
import { densityAt } from "./teos10.server";

const SERVERS = [
  "https://data-argo.ifremer.fr/dac/", // the GDAC itself
  "https://argo-gdac-sandbox.s3.amazonaws.com/pub/dac/", // its copy on S3
];
const TIMEOUT_MS = 45_000;
const PATIENCE_MS = 6_000;
const MAX_BYTES = 60e6; // the largest today is 25 MB
const FILL = 99990;

// Temperature (°C), salinity (psu) and density (kg/m3 above 1,000) travel as
// whole thousandths, pressure as whole tenths of a dbar.
export type Range = {
  n: number; // how many readings
  min: number;
  max: number;
  low: number; // the colour scale's ends: 1st and 99th percentile, or the
  high: number; // 5th and 95th for density, as on Euro-Argo's charts
  from: number; // the axis: everything but readings far from all the others
  to: number;
  off: number; // how many readings lie outside the axis
};
type Water = { p: number; t: number | null; s: number | null; d: number | null };
export type LifeDive = {
  cycle: number;
  time: string;
  mode: string; // how far Argo has checked it: R, A or D
  p: number[];
  t: number[];
  s: (number | null)[];
  d: (number | null)[];
  mixed: number | null; // depth of the mixed layer, dbar
  lat: number | null;
  lon: number | null;
  at: Water[]; // the water at each of DEPTHS
  down?: true; // measured on the way down: nothing good on the way up
};
export type WholeLife = {
  wmo: number;
  file: string;
  newestFile?: string; // the newest dive's own file, if `file` doesn't have it yet
  // As Argo's file has it. `updated`: when Argo last wrote the file.
  about: { model: string; project: string; lead: string; updated: string };
  readings: number; // good temperature readings in all dives
  dives: LifeDive[];
  // The last of these dives with all its readings, unrounded.
  newest: {
    cycle: number;
    time: string;
    lat: number | null;
    lon: number | null;
    mode: string;
    readings: Reading[];
  } | null;
  lastTime: string; // the last dive in the files, whatever its year or quality
  t: Range | null;
  s: Range | null;
  d: Range | null;
  // Density at the surface for a grid of salinities and temperatures.
  water: { salt: number[]; warmth: number[]; density: number[][] } | null;
};

// Counts values in steps of a thousandth, so percentiles need no sorting.
const ZERO = 10_000;
class Counts {
  private n = new Uint32Array(60_000);
  total = 0;
  add(v: number) {
    const i = v + ZERO;
    if (i < 0 || i >= this.n.length) return;
    this.n[i]!++;
    this.total++;
  }
  at(q: number): number {
    const want = q * (this.total - 1);
    let seen = 0;
    for (let i = 0; i < this.n.length; i++) {
      seen += this.n[i]!;
      if (seen > want) return i - ZERO;
    }
    return 0;
  }
  // `edge`: the share of readings beyond each end of the colour scale.
  range(edge: number): Range | null {
    if (!this.total) return null;
    const [min, max] = [this.at(0), this.at(1)];
    // A reading is off the axis when it is further from 99.8% of the others
    // than a quarter of the range those cover.
    const [a, b] = [this.at(0.001), this.at(0.999)];
    const reach = Math.max(50, (b - a) / 4);
    const from = min < a - reach ? a - reach : min;
    const to = max > b + reach ? b + reach : max;
    let off = 0;
    for (let v = min; v < from; v++) off += this.n[v + ZERO]!;
    for (let v = max; v > to; v--) off += this.n[v + ZERO]!;
    return { n: this.total, min, max, low: this.at(edge), high: this.at(1 - edge), from, to, off };
  }
}

const step = (p: number) => (p < 200 ? 5 : p < 1000 ? 10 : 20);

export type Reading = {
  p: number;
  t: number;
  s: number | null;
  d: number | null;
  flags?: string; // Argo's, for pressure, temperature and salinity: 1 good, 2 probably good
};

// The depths (dbar) at which dives are compared with each other.
export const DEPTHS = [10, 100, 500, 1000, 1900];
const GAP = 150; // dbar without a reading: nothing is worked out across it

// The water at one depth: a straight line between the readings above and below.
export function waterAt(all: Reading[], p: number, key: "t" | "s" | "d"): number | null {
  let above: Reading | null = null;
  for (const r of all) {
    if (r[key] === null) continue;
    if (r.p === p) return r[key];
    if (r.p > p) {
      if (!above || r.p - above.p > GAP) return null;
      return above[key]! + ((p - above.p) / (r.p - above.p)) * (r[key]! - above[key]!);
    }
    above = r;
  }
  return null;
}

// The middle value: half of them are lower, half are higher.
export function median(values: number[]): number | null {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m]! : (v[m - 1]! + v[m]!) / 2;
}

// One line per depth: the newest of these dives beside all of them.
export function depthTable(dives: LifeDive[]) {
  return DEPTHS.map((p, i) => {
    const of = (key: "t" | "s") => {
      const v = dives.map((d) => d.at[i]![key]).filter((x) => x !== null);
      return {
        newest: dives.at(-1)?.at[i]![key] ?? null,
        middle: median(v),
        low: v.length ? Math.min(...v) : null,
        high: v.length ? Math.max(...v) : null,
        dives: v.length,
      };
    };
    return { p, t: of("t"), s: of("s") };
  });
}

// Which readings to send: the one nearest the middle of each step, and the extremes.
export function thin(all: Reading[]): Reading[] {
  const keep = new Set<Reading>([all[0]!, all[all.length - 1]!]);
  let best: Reading | null = null;
  let bin = -1;
  let off = Infinity;
  for (const r of all) {
    const w = step(r.p);
    const b = Math.floor(r.p / w) * w;
    if (b !== bin) {
      if (best) keep.add(best);
      best = null;
      bin = b;
      off = Infinity;
    }
    // A reading without a good salinity only when the step has no other.
    const d = Math.abs(r.p - b - w / 2) + (r.s === null ? 100 : 0);
    if (d < off) {
      off = d;
      best = r;
    }
  }
  if (best) keep.add(best);
  const salty = all.filter((r) => r.s !== null);
  const extreme = (rows: Reading[], of: (r: Reading) => number) => {
    if (!rows.length) return;
    keep.add(rows.reduce((a, b) => (of(b) < of(a) ? b : a)));
    keep.add(rows.reduce((a, b) => (of(b) > of(a) ? b : a)));
  };
  extreme(all, (r) => r.t);
  extreme(salty, (r) => r.s!);
  return all.filter((r) => keep.has(r));
}

// The mixed layer ends where the water is 0.03 kg/m3 denser than at 10 dbar
// (de Boyer Montégut et al. 2004), between readings in a straight line.
export function mixedLayer(all: Reading[]): number | null {
  const r = all.filter((x) => x.d !== null);
  const i = r.findIndex((x) => x.p >= 10);
  if (i < 0 || r[i]!.p > 20) return null;
  const [a, b] = [r[i - 1], r[i]!];
  const at10 = a ? a.d! + ((10 - a.p) / (b.p - a.p)) * (b.d! - a.d!) : b.d!;
  const limit = at10 + 0.03;
  for (let k = i; k < r.length; k++) {
    if (r[k]!.d! < limit) continue;
    const up = k === i ? { p: 10, d: at10 } : r[k - 1]!;
    if (r[k]!.p - up.p > GAP) return null; // it ends somewhere in between
    return up.p + ((limit - up.d!) / (r[k]!.d! - up.d!)) * (r[k]!.p - up.p);
  }
  return null; // mixed all the way down
}

// Covers the graph of temperature against salinity and a little more.
function waterGrid(s: Range, t: Range, { lat, lon }: { lat: number | null; lon: number | null }) {
  if (lat === null || lon === null) return null;
  const along = ({ from, to }: Range) => {
    const pad = (to - from) * 0.05 || 20;
    return Array.from(
      { length: 40 },
      (_, i) => (from - pad + (i / 39) * (to - from + 2 * pad)) / 1000,
    );
  };
  const [salt, warmth] = [along(s).map((v) => Math.max(0, v)), along(t)];
  const density = densityAt(lon, lat);
  return { salt, warmth, density: salt.map((sv) => warmth.map((tv) => density(sv, tv, 0))) };
}

// Argo's names are padded with blanks and may have accents.
const words = (t = "") =>
  new TextDecoder()
    .decode(Uint8Array.from(t, (c) => c.charCodeAt(0)))
    .replace(/[\s\0]+/g, " ")
    .trim();

const milli = (v: number) => Math.round(v * 1000);

export function parseWholeLife(
  files: ArrayBuffer[],
  wmo: number,
  file: string,
  year: number | null = null,
): WholeLife {
  const [ts, ss, ds] = [new Counts(), new Counts(), new Counts()];
  const dives: LifeDive[] = [];
  const done = new Set<number>();
  let newest: WholeLife["newest"] = null;
  let lastTime = "";
  const about = { model: "", project: "", lead: "", updated: "" };
  for (const buf of files) {
    const nc = readNetcdf(buf);
    const num = (n: string) => (nc.read(n) as number[] | null) ?? [];
    const text = (n: string) => (nc.read(n) as string[] | null) ?? [];
    const modes = text("DATA_MODE").join("");
    const directions = text("DIRECTION").join("");
    const timeQc = text("JULD_QC").join("");
    const placeQc = text("POSITION_QC").join("");
    const sampling = text("VERTICAL_SAMPLING_SCHEME");
    const owner = words(text("PLATFORM_NUMBER")[0]);
    if (owner && owner !== String(wmo))
      throw new Error(`the file is of float ${owner}, not ${wmo}`);
    const wrote = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)/.exec(text("DATE_UPDATE").join(""));
    if (wrote && !about.updated)
      about.updated = `${wrote.slice(1, 4).join("-")}T${wrote.slice(4).join(":")}Z`;
    about.model = words(text("PLATFORM_TYPE").at(-1)) || about.model;
    about.project = words(text("PROJECT_NAME").at(-1)) || about.project;
    about.lead = words(text("PI_NAME").at(-1)) || about.lead;
    const [cycles, juld, lats, lons] = ["CYCLE_NUMBER", "JULD", "LATITUDE", "LONGITUDE"].map(
      num,
    ) as [number[], number[], number[], number[]];
    const [profiles = 0, levels = 0] = nc.vars.get("PRES")?.shape ?? [];

    // Values are read straight from the file: copying a 25 MB one costs memory.
    const view = new DataView(buf);
    const bytes = new Uint8Array(buf);
    const column = (name: string, i: number) => {
      const value = nc.vars.get(name);
      const flag = nc.vars.get(`${name}_QC`);
      if (!value || value.type !== 5 || !flag) return () => null;
      const v0 = value.begin + i * levels * 4;
      const f0 = flag.begin + i * levels;
      return (k: number) => {
        const q = bytes[f0 + k];
        if (q !== 49 && q !== 50) return null; // "1" good, "2" probably good
        const v = view.getFloat32(v0 + k * 4);
        return Number.isFinite(v) && Math.abs(v) < FILL ? v : null;
      };
    };

    const flagOf = (name: string, i: number) => {
      const flag = nc.vars.get(`${name}_QC`);
      return (k: number) => String.fromCharCode(flag ? bytes[flag.begin + i * levels + k]! : 32);
    };

    const good = (q: string | undefined) => q === "1" || q === "2";
    // The ways up first; a way down only counts for a dive without a good way up.
    const order = Array.from({ length: profiles }, (_, i) => i);
    const up = order.filter((i) => directions[i] !== "D");
    const down = order.filter((i) => directions[i] === "D");
    for (const i of [...up, ...down]) {
      const isDown = directions[i] === "D";
      if (done.has(cycles[i]!) && (isDown || buf !== files[0])) continue;
      // The main profile only. A time Argo doubts isn't on a time axis.
      if (!good(timeQc[i]) || !(juld[i]! < FILL)) continue;
      const time =
        new Date(Date.UTC(1950, 0, 1) + juld[i]! * 86_400_000).toISOString().slice(0, 19) + "Z";
      if (time > lastTime) lastTime = time;
      if (year !== null && Number(time.slice(0, 4)) !== year) continue;
      const scheme = sampling[i]?.trim() ?? "";
      if (scheme && !scheme.startsWith("Primary")) continue;
      const adj = modes[i] === "A" || modes[i] === "D" ? "_ADJUSTED" : "";
      const [p, t, s] = [
        column(`PRES${adj}`, i),
        column(`TEMP${adj}`, i),
        column(`PSAL${adj}`, i),
      ] as const;
      // Density needs the place too (seawater's make-up differs between oceans).
      const placed = good(placeQc[i]) && Math.abs(lats[i]!) <= 90 && Math.abs(lons[i]!) <= 360;
      const density = placed ? densityAt(lons[i]!, lats[i]!) : null;
      const all: (Reading & { k: number })[] = [];
      for (let k = 0; k < levels; k++) {
        const [pk, tk, sk] = [p(k), t(k), s(k)];
        if (pk === null || tk === null || pk < 0) continue;
        const salty = sk !== null && sk >= 0 ? sk : null;
        all.push({
          p: pk,
          t: tk,
          s: salty,
          d: density && salty !== null ? density(salty, tk, pk) : null,
          k,
        });
      }
      if (all.length < 5) continue;
      done.add(cycles[i]!);
      all.sort((a, b) => a.p - b.p);
      for (const r of all) {
        ts.add(milli(r.t));
        if (r.s !== null) ss.add(milli(r.s));
        if (r.d !== null) ds.add(milli(r.d));
      }
      if (!newest || time > newest.time) {
        const flags = [`PRES${adj}`, `TEMP${adj}`, `PSAL${adj}`].map((name) => flagOf(name, i));
        newest = {
          cycle: cycles[i]!,
          time,
          lat: placed ? lats[i]! : null,
          lon: placed ? lons[i]! : null,
          mode: modes[i] ?? "",
          readings: all.map(({ k, ...r }) => ({ ...r, flags: flags.map((f) => f(k)).join("") })),
        };
      }
      const sent = thin(all);
      const mixed = mixedLayer(all);
      dives.push({
        cycle: cycles[i]!,
        time,
        mode: modes[i] ?? "",
        p: sent.map((r) => Math.round(r.p * 10)),
        t: sent.map((r) => milli(r.t)),
        s: sent.map((r) => (r.s === null ? null : milli(r.s))),
        d: sent.map((r) => (r.d === null ? null : milli(r.d))),
        mixed: mixed === null ? null : Math.round(mixed),
        lat: placed ? lats[i]! : null,
        lon: placed ? lons[i]! : null,
        at: DEPTHS.map((depth) => ({
          p: depth,
          t: waterAt(all, depth, "t"),
          s: waterAt(all, depth, "s"),
          d: waterAt(all, depth, "d"),
        })),
        ...(isDown && { down: true as const }),
      });
    }
  }
  dives.sort((a, b) => (a.time < b.time ? -1 : 1));
  const [t, s] = [ts.range(0.01), ss.range(0.01)];
  return {
    wmo,
    file,
    about,
    readings: ts.total,
    dives,
    newest,
    lastTime,
    water: t && s && newest ? waterGrid(s, t, newest) : null,
    t,
    s,
    d: ds.range(0.05),
  };
}

// The first server, and the second one as well if the first fails or hasn't
// finished in a while: some days it is very slow. The first whole file wins.
async function read(file: string, fetchImpl: typeof fetch): Promise<ArrayBuffer> {
  const done = new AbortController();
  const ask = async (base: string) => {
    const signal = AbortSignal.any([done.signal, AbortSignal.timeout(TIMEOUT_MS)]);
    const res = await fetchImpl(base + file, { signal });
    if (!res.ok) throw new Error(`${res.status}`);
    if (Number(res.headers.get("content-length")) > MAX_BYTES) throw new Error("too big");
    const buf = await res.arrayBuffer();
    readNetcdf(buf); // throws if it isn't whole
    return buf;
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const first = ask(SERVERS[0]!);
  const second = new Promise<void>((go) => {
    timer = setTimeout(go, PATIENCE_MS);
    first.catch(() => go());
  }).then(() => ask(SERVERS[1]!));
  try {
    return await Promise.any([first, second]);
  } catch (e) {
    throw (e as AggregateError).errors.at(-1);
  } finally {
    clearTimeout(timer);
    done.abort();
  }
}

export async function readWholeLife(
  wmo: number,
  dac: string,
  year: number | null = null,
  fetchImpl: typeof fetch = fetch,
): Promise<WholeLife> {
  const file = `${dac}/${wmo}/${wmo}_prof.nc`;
  const [all, week] = await Promise.all([
    read(file, fetchImpl),
    getFleetFloats(fetchImpl).catch(() => null), // without it, the one file will do
  ]);
  const life = parseWholeLife([all], wmo, file, year);
  const newer = week?.floats.find((f) => f.wmo === wmo);
  if (!newer || Date.parse(newer.time) < Date.parse(life.lastTime) + 3_600_000) return life;
  const extra = await read(newer.file, fetchImpl).catch(() => null);
  if (!extra) return life;
  const both = parseWholeLife([all, extra], wmo, file, year);
  return both.newest?.time === life.newest?.time ? both : { ...both, newestFile: newer.file };
}

// The last few, for ten minutes: after the graphs someone often wants the file.
const kept = new Map<string, { at: number; life: Promise<WholeLife> }>();
export function wholeLife(wmo: number, dac: string, year: number | null): Promise<WholeLife> {
  const key = `${dac}/${wmo}/${year}`;
  const hit = kept.get(key);
  if (hit && Date.now() - hit.at < 600_000) return hit.life;
  const life = readWholeLife(wmo, dac, year);
  kept.delete(key);
  kept.set(key, { at: Date.now(), life });
  if (kept.size > 4) kept.delete(kept.keys().next().value!);
  life.catch(() => kept.delete(key));
  return life;
}
