import { readFileSync } from "node:fs";
import { join } from "node:path";
import { strFromU8, unzlibSync } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";

import { isComplete } from "../ask/fleet.server";
import { describeLife } from "../ask/askFloat.server";
import { readWholeLife } from "../ask/wholeLife.server";
import { floatFile, floatGraphs } from "../ask/floatFiles.server";
import { toCsv } from "../site/csv.js";

const bytes = readFileSync(join(__dirname, "fixtures", "R1902111_089.nc"));
const nc = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
// A dive's own file has the same layout as the file of all dives.
const argo = () =>
  vi.stubGlobal("fetch", async (url: string) =>
    /_prof\.nc$/.test(url) ? new Response(nc) : new Response("", { status: 404 }),
  );
afterEach(() => vi.unstubAllGlobals());

// The text on a PDF's pages, after checking that its index points at its objects.
function pdfText(file: Uint8Array) {
  const pdf = strFromU8(file, true);
  const start = Number(/startxref\n(\d+)/.exec(pdf)![1]);
  expect(pdf.slice(start, start + 4)).toBe("xref");
  const offsets = [...pdf.slice(start).matchAll(/^(\d{10}) 00000 n/gm)].map((m) => Number(m[1]));
  offsets.forEach((o, i) => expect(pdf.slice(o).startsWith(`${i + 1} 0 obj`)).toBe(true));
  const { chars } = JSON.parse(
    readFileSync(join(__dirname, "..", "site", "pdfFonts.json"), "utf8"),
  );
  return [...pdf.matchAll(/\/Length (\d+) \/Filter \/FlateDecode >>\nstream\n/g)]
    .map((m) => {
      const from = m.index + m[0].length;
      return strFromU8(unzlibSync(file.slice(from, from + Number(m[1]))), true);
    })
    .flatMap((page) => [...page.matchAll(/<([0-9a-f]*)> Tj/g)])
    .map((m) => m[1]!.replace(/../g, (h) => chars[parseInt(h, 16) - 32]))
    .join(" ");
}

describe("downloads", () => {
  it("writes CSV with its notes on top, quotes where needed and gaps left empty", () => {
    const rows = [[1.5, 'x,"y"'], [-0.001, null]]; // prettier-ignore
    expect(strFromU8(toCsv({ notes: ["4 C"], columns: ["a", "b"], rows }))).toBe(
      '# 4 C\r\na,b\r\n1.5,"x,""y"""\r\n-0.001,\r\n',
    );
  });

  it("gives the newest dive's readings, with where they came from", async () => {
    argo();
    const csv = strFromU8((await floatFile("csv", 1902111, "bodc", null))!);
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toContain("Argo float 1902111, dive 89");
    expect(csv).toContain("# time_utc: 2026-12-11T08:55:58Z");
    expect(csv).toContain("https://doi.org/10.17882/42182");
    const table = lines.filter((l) => !l.startsWith("#"));
    expect(table[0]).toBe(
      "pressure_dbar,temperature_degC,salinity,sigma0_kg_m3,pressure_qc,temperature_qc,salinity_qc",
    );
    expect(table.length).toBeGreaterThan(500);
    expect(table[1]!.split(",")[1]).toBe("4.325");
    for (const l of table.slice(1)) expect(l).toMatch(/,[12],[12],[12]?$/);
  });

  it("makes a report that names its source, license and calypso", async () => {
    argo();
    const text = pdfText((await floatFile("pdf", 1902111, "bodc", 2026))!);
    for (const part of [
      "Argo float 1902111, 2026",
      "Abstract",
      "References",
      "CC BY 4.0",
      "calypso",
      "Figure 7:",
    ])
      expect(text).toContain(part);
    expect(text).not.toMatch(/NaN|undefined/);
  });

  it("links every reference in the report", async () => {
    argo();
    const pdf = strFromU8((await floatFile("pdf", 1902111, "bodc", null))!, true);
    for (const url of ["https://doi.org/10.17882/42182", "https://doi.org/10.1029/2004JC002378"])
      expect(pdf).toContain(`/URI (${url})`);
    // Each [n] in the text leads to a page that exists.
    const inside = [...pdf.matchAll(/\/Dest \[(\d+) 0 R/g)].map((m) => m[1]);
    expect(new Set(inside).size).toBeGreaterThan(0);
    for (const n of inside) expect(pdf).toMatch(new RegExp(`\\n${n} 0 obj\\n<< /Type /Page `));
    expect(inside.length).toBeGreaterThanOrEqual(8);
  });

  it("gives the assistant every dive in numbers, with the same values as the page", async () => {
    argo();
    const one = await readWholeLife(1902111, "bodc");
    const two = {
      ...one,
      dives: [{ ...one.dives[0]!, time: "2025-12-01T00:00:00Z" }, ...one.dives],
    };
    const said = describeLife(two);
    expect(said).toContain("2 with good data from 2025-12-01 to 2026-12-11");
    expect(said).toContain(`1000 dbar: ${one.dives[0]!.at[3]!.t!.toFixed(2)} C`);
    expect(said).not.toMatch(/NaN|undefined|null/);
  });

  it("gives no file rather than a wrong one", async () => {
    // Cut short, and the file of another float.
    vi.stubGlobal("fetch", async () => new Response(nc.slice(0, nc.byteLength / 2)));
    await expect(floatFile("pdf", 1902111, "half", null)).rejects.toThrow("cut short");
    argo();
    await expect(floatFile("csv", 1902112, "bodc", null)).rejects.toThrow("not 1902112");
  });

  it("says so when a year has no dives", async () => {
    argo();
    expect(await floatFile("csv", 1902111, "bodc", 2019)).toBeNull();
    expect(await floatGraphs(1902111, "bodc", 2019)).toEqual({ dives: 0 });
  });

  it("draws the page's graphs as finished SVG", async () => {
    argo();
    const life = await floatGraphs(1902111, "bodc", null);
    expect("graphs" in life && life.graphs.length).toBe(7);
    if ("graphs" in life)
      for (const g of life.graphs) expect(g.svg).toMatch(/^<svg[\s\S]*<\/svg>$/);
  });
});

describe("profiles that aren't shown", () => {
  const profile = (topSalinity: number) => ({
    wmo: 1,
    lat: 0,
    lon: 0,
    time: "",
    surfaceTempC: 15,
    maxDepthDbar: 2000,
    trajectory: [],
    depthProfile: Array.from({ length: 21 }, (_, i) => ({
      pressureDbar: i * 100 || 0.5,
      temperatureC: 15,
      salinityPsu: i ? 34.1 : topSalinity,
    })),
  });
  it("leaves out a top salinity that doesn't fit the water below", () => {
    expect(isComplete(profile(34))).toBe(true);
    expect(isComplete(profile(30.5))).toBe(false); // like float 7902008, flagged good
  });
});
