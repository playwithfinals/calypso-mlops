// What the server makes from a float's dives: the graphs on the page (finished
// SVG), the PDF report and the CSV file. All three come from the same reading of
// Argo's files, so they can't disagree.
import bundled from "../data/argo_sample.json";
import { lifeCharts, toSvg, trackChart, type Drawing } from "../site/charts.js";
import { toCsv } from "../site/csv.js";
import { toPdf } from "../site/pdf.js";
import { bothTimes, indianTime } from "../site/times.js";
import { DACS, DAC_SITES } from "../site/sources.js";
import { depthTable, median, wholeLife, type WholeLife } from "./wholeLife.server";

const SITE = "https://calypsofall2026.lovable.app";
const GDAC = "https://data-argo.ifremer.fr/dac/";
const MODES: Record<string, string> = {
  R: "automatic checks only (real time)",
  A: "automatic checks, with a correction applied",
  D: "reviewed by an expert (delayed mode)",
};
const CITE =
  "Argo (2000). Argo float data and metadata from Global Data Assembly Centre (Argo GDAC). SEANOE. https://doi.org/10.17882/42182";
// The sentence Argo asks for: https://argo.ucsd.edu/data/acknowledging-argo/
const THANKS =
  "These data were collected and made freely available by the International Argo Program and the national programs that contribute to it (https://argo.ucsd.edu, https://www.ocean-ops.org). The Argo Program is part of the Global Ocean Observing System.";

const LIMITS =
  "Made for learning and exploring, with no guarantee. Don't use it for navigation, safety or any decision where someone could get hurt.";

// Argo's page that lists a file, for people to look around and decide themselves.
const folder = (file: string) => GDAC + file.slice(0, file.lastIndexOf("/") + 1);

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
const count = (n: number) => n.toLocaleString("en-US");
const launchOf = (wmo: number) =>
  (bundled.floats as { wmo: number; launched?: string | null }[]).find((f) => f.wmo === wmo)
    ?.launched ?? null;

// For the page: the graphs, each a finished SVG, and what to say about them.
export async function floatGraphs(
  wmo: number,
  dac: string,
  year: number | null,
  now = new Date().toISOString(),
) {
  const life = await wholeLife(wmo, dac, year);
  if (!life.dives.length) return { dives: 0 as const };
  return {
    dives: life.dives.length,
    from: life.dives[0]!.time,
    to: life.dives.at(-1)!.time,
    down: life.dives.filter((d) => d.down).length,
    readings: life.readings,
    file: life.file,
    newest: { cycle: life.newest!.cycle, time: life.newest!.time },
    mixed: life.dives.at(-1)!.mixed,
    table: depthTable(life.dives),
    graphs: checkDrawings(lifeCharts(life)).map((d) => ({
      title: d.title,
      caption: d.caption,
      // Whole pictures, so one saved on its own still says what it is.
      svg: toSvg(d, {
        title: `Float ${wmo}${year ? `, ${year}` : ""}: ${d.title.toLowerCase()}`,
        credit: `Data: Argo (CC BY 4.0), doi.org/10.17882/42182. Drawn by calypso, ${now.slice(0, 10)}.`,
      }),
    })),
  };
}

// A file to download, or null if the float has no good dives in that year.
export async function floatFile(
  type: "pdf" | "csv",
  wmo: number,
  dac: string,
  year: number | null,
  now = new Date().toISOString(),
): Promise<Uint8Array | null> {
  const life = await wholeLife(wmo, dac, year);
  if (!life.newest) return null;
  checkNumbers(life);
  const file = type === "pdf" ? report(life, year, now) : readings(life, now);
  // The last look before it leaves: nothing that isn't a number where one belongs.
  if (type === "csv" && /NaN|Infinity|undefined/.test(new TextDecoder().decode(file)))
    throw new Error("a number is missing in the table");
  return file;
}

// Stops a file that can't be right. No file is better than a wrong one: the
// page then says it didn't work. Odd but possible readings pass.
function checkNumbers(life: WholeLife) {
  const real = (v: number | null) => v === null || Number.isFinite(v);
  const sound =
    life.dives.length > 0 &&
    life.dives.every((d, i) => !i || d.time >= life.dives[i - 1]!.time) &&
    life.newest!.time === life.dives.at(-1)!.time &&
    life.newest!.readings.every(
      (r, i, all) => [r.p, r.t, r.s, r.d].every(real) && (!i || r.p >= all[i - 1]!.p),
    );
  if (!sound) throw new Error("the dives don't add up");
}

function checkDrawings(drawings: Drawing[]) {
  for (const { title, items } of drawings)
    for (const i of items as {
      lines?: number[][];
      at?: number[];
      x?: number;
      y?: number;
      text?: string;
    }[])
      if (
        ![...(i.lines ?? []).flat(), ...(i.at ?? []), i.x ?? 0, i.y ?? 0].every(Number.isFinite) ||
        /NaN|undefined|Infinity/.test(i.text ?? "")
      )
        throw new Error(`a number is missing in "${title}"`);
  return drawings;
}

// Every reading of the newest dive with Argo's own flags. On top, one "name:
// value" a line, what it is, so people and programs can both read it.
function readings(life: WholeLife, now: string) {
  const n = life.newest!;
  const { model, project, lead } = life.about;
  return toCsv({
    notes: [
      `title: Argo float ${life.wmo}, dive ${n.cycle}: temperature, salinity and density against pressure`,
      `float_wmo_number: ${life.wmo}`,
      `dive: ${n.cycle}`,
      `time_utc: ${n.time}`,
      `time_ist: ${indianTime(n.time)}`,
      ...(n.lat === null || n.lon === null
        ? ["position: not measured"]
        : [
            `latitude_degrees_north: ${n.lat.toFixed(4)}`,
            `longitude_degrees_east: ${n.lon.toFixed(4)}`,
          ]),
      ...(model ? [`float_model: ${model}`] : []),
      ...(project ? [`project: ${project}`] : []),
      ...(lead ? [`principal_investigator: ${lead}`] : []),
      `data_mode: ${n.mode} (${MODES[n.mode] ?? "not stated"})`,
      "pressure_dbar: sea pressure in dbar; 1 dbar is about 1 m of depth",
      "temperature_degC: in-situ temperature in degrees Celsius, ITS-90",
      "salinity: practical salinity, PSS-78, no unit",
      "sigma0_kg_m3: potential density anomaly referenced to 0 dbar in kg/m3, TEOS-10; worked out by calypso, not measured",
      "pressure_qc, temperature_qc, salinity_qc: Argo quality flags; 1 good, 2 probably good. Other readings are left out, and an empty cell has no good value",
      `source_file: ${life.newestFile ?? life.file}`,
      `source_page: ${folder(life.newestFile ?? life.file)}`,
      `official_record: https://fleetmonitoring.euro-argo.eu/float/${life.wmo}`,
      ...(life.about.updated && !life.newestFile
        ? [`source_file_updated_by_argo: ${life.about.updated}`]
        : []),
      "flags_and_modes_explained: https://doi.org/10.13155/29825",
      `cite: ${CITE}`,
      "license: CC BY 4.0, https://creativecommons.org/licenses/by/4.0/",
      `acknowledgement: ${THANKS}`,
      `limits: ${LIMITS} For research use the source file above.`,
      `prepared: ${bothTimes(now)} by calypso, ${SITE}`,
      "how_it_was_made: by a computer program, from the source file above; no AI model was used and no person checked this copy",
    ],
    columns: [
      "pressure_dbar",
      "temperature_degC",
      "salinity",
      "sigma0_kg_m3",
      "pressure_qc",
      "temperature_qc",
      "salinity_qc",
    ],
    rows: n.readings.map((r) => [
      fixed(r.p, 1),
      fixed(r.t, 3),
      fixed(r.s, 3),
      fixed(r.d, 3),
      r.flags?.[0],
      r.flags?.[1],
      r.s === null ? null : r.flags?.[2],
    ]),
  });
}
const fixed = (v: number | null, digits: number) => (v === null ? null : Number(v.toFixed(digits)));

function place({ lat, lon }: { lat: number | null; lon: number | null }, digits: number) {
  if (lat === null || lon === null) return "";
  const east = lon > 180 ? lon - 360 : lon;
  return `${Math.abs(lat).toFixed(digits)}° ${lat < 0 ? "S" : "N"} ${Math.abs(east).toFixed(digits)}° ${east < 0 ? "W" : "E"}`;
}

const month = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const num = (v: number | null) => (v === null ? "–" : v.toFixed(2).replace("-", "−"));

// What the report leans on, in the order it is mentioned: [1] is the first.
// Checked against the DOI records on 2026-12-14.
const REFERENCES = [
  `${CITE}.`,
  "Roemmich, D., et al. (2009). The Argo Program: Observing the Global Oceans with Profiling Floats. *Oceanography*, 22(2), 34–43. https://doi.org/10.5670/oceanog.2009.36.",
  "Argo Data Management Team. *Argo user’s manual*. Ifremer. https://doi.org/10.13155/29825.",
  "Wong, A., Keeley, R., Carval, T., and the Argo Data Management Team. *Argo Quality Control Manual for CTD and Trajectory Data*. Ifremer. https://doi.org/10.13155/33951.",
  "IOC, SCOR and IAPSO (2010). *The international thermodynamic equation of seawater – 2010: Calculation and use of thermodynamic properties.* Manuals and Guides No. 56, UNESCO. https://www.teos-10.org.",
  "de Boyer Montégut, C., Madec, G., Fischer, A. S., Lazar, A., and Iudicone, D. (2004). Mixed layer depth over the global ocean: An examination of profile data and a profile-based climatology. *Journal of Geophysical Research: Oceans*, 109, C12003. https://doi.org/10.1029/2004JC002378.",
  "Harrower, M., and Brewer, C. A. (2003). ColorBrewer.org: An Online Tool for Selecting Colour Schemes for Maps. *The Cartographic Journal*, 40(1), 27–37. https://doi.org/10.1179/000870403235002042.",
  "Wong, A. P. S., et al. (2020). Argo Data 1999–2019: Two Million Temperature-Salinity Profiles and Subsurface Velocity Observations From a Global Array of Profiling Floats. *Frontiers in Marine Science*, 7, 700. https://doi.org/10.3389/fmars.2020.00700.",
];

const many = (n: number, one: string) => `${count(n)} ${one}${n === 1 ? "" : "s"}`;
const span = (low: number | null, high: number | null) =>
  low === null || high === null ? "–" : low === high ? num(low) : `${num(low)} to ${num(high)}`;

// A short paper about one float: what was measured, how it was worked out, what
// came out, what it can't say, and every source with a link. Every number is
// worked out here from the dives; no sentence says why the water is as it is.
function report(life: WholeLife, year: number | null, now: string) {
  const n = life.newest!;
  const { dives, about } = life;
  const [first, last] = [dives[0]!, dives.at(-1)!];
  const [top, deepest] = [n.readings[0]!, n.readings.at(-1)!.p];
  const dac = life.file.split("/")[0]!;
  const launched = launchOf(life.wmo);
  const table = depthTable(dives).filter((r) => r.t.dives);
  const newest = year ? `The last dive of ${year}` : "The newest dive";
  const period =
    month(first.time) === month(last.time)
      ? `in ${month(first.time)}`
      : `from ${month(first.time)} to ${month(last.time)}`;
  const depths = dives.map((d) => d.mixed).filter((v) => v !== null);
  const modes = Object.entries(MODES)
    .map(([key, said]) => ({ said, n: dives.filter((d) => d.mode === key).length }))
    .filter((m) => m.n);
  const down = dives.filter((d) => d.down).length;
  const unplaced = dives.filter((d) => d.lat === null).length;
  const centre = DACS[dac] ?? dac.toUpperCase();
  const site = DAC_SITES[dac];
  // A little flatter than on the page, so all of them fit on one sheet.
  const flat = { ...life, tall: 262 };
  const track = trackChart(flat);
  const drawings = checkDrawings([...lifeCharts(flat), ...(track ? [track] : [])]);
  const [upper, lower] = [table[0], table.at(-1)];
  const spread = (r: (typeof table)[number]) =>
    `${num(r.t.high! - r.t.low!)} °C at ${count(r.p)} dbar`;

  return toPdf({
    title: `Argo float ${life.wmo}${year ? `, ${year}` : ""}`,
    blocks: [
      {
        title: `Argo float ${life.wmo}${year ? `, ${year}` : ""}`,
        lines: ["*Temperature, salinity and density of the water it met*", `calypso, ${day(now)}`],
      },
      {
        abstract: `Argo float ${life.wmo} made ${many(dives.length, "dive")} with good data ${period}. This report describes them with ${many(life.readings, "reading")} of temperature, and of salinity where it is good, taken from Argo’s own file. ${newest} came up on ${day(n.time)}${place(n, 1) ? ` at ${place(n, 1)}` : ""} and measured ${num(top.t)} °C${top.s === null ? "" : ` and a salinity of ${num(top.s)}`} at ${top.p.toFixed(1)} dbar. It reached ${count(Math.round(deepest))} dbar, a depth of about the same number of metres.${depths.length ? ` The mixed layer, the stirred water at the top, usually ended near ${median(depths)!.toFixed(0)} dbar (the median: half the dives were shallower, half deeper).` : ""}`,
      },
      { heading: "Data" },
      {
        text: `The readings come from the Argo data set [1], from floats that sink, drift and measure the water on their way up, usually every ten days [2]. Argo flags the quality of every reading [3] [4]; only good (1) and probably good (2) ones are used here, with Argo’s corrections where it gives them.${down ? ` ${many(down, "dive")} had nothing good on the way up and ${down === 1 ? "is" : "are"} taken from the way down.` : ""}`,
      },
      {
        table: {
          caption: "The float and the data used.",
          left: true,
          rows: [
            ["WMO number", `[${life.wmo}](https://fleetmonitoring.euro-argo.eu/float/${life.wmo})`],
            ...(about.model || about.project
              ? [["Model, project", [about.model, about.project].filter(Boolean).join(", ")]]
              : []),
            ...(about.lead ? [["Principal investigator", about.lead]] : []),
            ["Data centre", site ? `[${centre}](${site})` : centre],
            [
              "Dives used",
              `${count(dives.length)}, the first on ${day(first.time)}${launched && !year ? ` (deployed ${day(launched)})` : ""}`,
            ],
            [
              year ? "Last dive" : "Newest dive",
              `${bothTimes(n.time)}${place(n, 3) ? `, ${place(n, 3)}` : ", no measured position"}`,
            ],
            ...modes.map((m, k) => [k ? "" : "Checks by Argo", `${many(m.n, "dive")}: ${m.said}`]),
            [
              "File",
              `[${life.file}](${folder(life.file)})`,
            ],
            ...(about.updated ? [["Updated by Argo", bothTimes(about.updated)]] : []),
            ...(life.newestFile
              ? [["", `[${life.newestFile}](${folder(life.newestFile)}) for the newest dive`]]
              : []),
          ],
        },
      },
      { heading: "Methods" },
      {
        text: `Practical salinity has no unit; 35 means about 35 grams of salt in a kilogram of seawater. Density is the potential density anomaly at the surface, from the TEOS-10 equations [5]. The mixed layer, the water that wind and cooling keep stirred, ends where density is 0.03 kg/m³ above its value at 10 dbar [6]. Values between two readings lie on a straight line, never across more than 150 dbar; in the graphs through time also between dives up to four usual waits apart. Longer gaps stay grey. Lines are drawn from a part of the real readings, never from averages; ranges and percentiles use all of them. Colour scales are ColorBrewer’s [7].`,
      },
      { heading: "Results" },
      {
        text: `${dives.length === 1 ? `Table 2 gives the water at fixed depths in dive ${n.cycle}.` : `Table 2 sets ${newest.toLowerCase()} (number ${n.cycle}) beside all ${count(dives.length)}.`}${upper && lower && upper !== lower && upper.t.dives > 1 ? ` Between its lowest and highest value, temperature spans ${spread(upper)} and ${spread(lower)}.` : ""}${depths.length ? ` The mixed layer ends at ${last.mixed === null ? "no clear depth" : `${last.mixed} dbar`} in this dive; the median of ${many(depths.length, "dive")} is ${median(depths)!.toFixed(0)} dbar, and the range ${Math.min(...depths)} to ${Math.max(...depths)} dbar.` : ""} Figures 1 to ${drawings.length} show every dive.`,
      },
      {
        table: {
          caption: `The water at fixed depths in ${newest.toLowerCase()}, and the median and range of all dives.`,
          groups: [
            ["Temperature (°C)", 1, 3],
            ["Practical salinity", 4, 6],
          ],
          head: [
            "Pressure",
            year ? "Last" : "Newest",
            "Median",
            "Range",
            year ? "Last" : "Newest",
            "Median",
            "Range",
          ],
          rows: table.map((r) => [
            `${count(r.p)} dbar`,
            ...[r.t, r.s].flatMap((v) => [num(v.newest), num(v.middle), span(v.low, v.high)]),
          ]),
        },
      },
      { drawings },
      { heading: "Limits" },
      {
        text: `After expert review, Argo’s accuracy is about 0.002 °C for temperature, 2.4 dbar for pressure and 0.01 for salinity [8]. ${modes.length === 1 && dives[0]!.mode === "D" ? "All dives here have had that review." : "Dives without that review can be further off, mostly in salinity."} The float drifts, so a difference between two dives can come from the place or the season as much as from a change over time, and one float cannot show a climate trend.${unplaced ? ` ${many(unplaced, "dive")} ${unplaced === 1 ? "has" : "have"} no measured position and so no density.` : ""} ${LIMITS}`,
      },
      { heading: "Data and thanks" },
      {
        text: `All data are open under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). For research, use and cite Argo’s own file [1], linked in Table 1. ${THANKS}`,
      },
      { heading: "How this report was made" },
      {
        text: `A computer program made this report on ${bothTimes(now)}, when someone asked for it on [calypso](${SITE}), a student project named after the sea nymph in the *Odyssey*. The program read Argo’s file, worked out the numbers and drew the graphs. The sentences are always the same; only the numbers and names change. No AI model is used for this, and no person has checked this copy. If something here differs from Argo’s own file, trust Argo’s file.`,
      },
      { heading: "References", plain: true },
      { references: REFERENCES },
    ],
  });
}
