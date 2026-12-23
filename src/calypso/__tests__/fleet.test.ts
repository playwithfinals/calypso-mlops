import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { isComplete, loadFleetFloat, parseFleetIndex, parseTracks, newerProfiles, shuffled, type Row } from "../ask/fleet.server";

// Real lines from the Argo GDAC's index of this week's profiles, and a
// real profile file (float 1902111, cycle 89).
const fixtures = join(__dirname, "fixtures");
const index = readFileSync(join(fixtures, "ar_index_this_week_prof_sample.txt"), "utf8");
const file = readFileSync(join(fixtures, "R1902111_089.nc"));
const nc = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;

describe("the fleet index", () => {
  const fleet = parseFleetIndex(index);

  it("keeps one entry per float: its newest core profile", () => {
    const f = fleet.find((x) => x.wmo === 1902111)!;
    expect(f).toEqual({
      wmo: 1902111,
      lat: 49.92,
      lon: -48.696,
      time: "2026-12-11T08:55:58Z",
      dac: "bodc",
      file: "bodc/1902111/profiles/R1902111_089.nc",
      cycle: 89,
    });
    expect(new Set(fleet.map((x) => x.wmo)).size).toBe(fleet.length);
  });

  it("skips other sensors' files, descending profiles and the header", () => {
    expect(fleet.every((f) => /^[a-z]+\/\d+\/profiles\/[RD]\d+_\d+\.nc$/.test(f.file))).toBe(true);
    expect(parseFleetIndex("# header\nfile,date,latitude,longitude\n")).toEqual([]);
    expect(parseFleetIndex("aoml/1/profiles/BR1_001.nc,20261201000000,1,1\naoml/1/profiles/R1_001D.nc,20261201000000,1,1")).toEqual([]);
  });

  it("leaves out floats whose newest profile is older than `since`", () => {
    // Float 3902557's April profiles were re-checked this week, so they are
    // in the weekly index, but the float didn't surface this week.
    const old = "aoml/3902557/profiles/D3902557_081.nc,20260509050345,-58.378,136.823,I,846,AO,20261209100926";
    expect(parseFleetIndex(old)).toHaveLength(1);
    expect(parseFleetIndex(old, Date.parse("2026-12-05T00:00:00Z"))).toEqual([]);
    expect(parseFleetIndex(index, Date.parse("2026-12-05T00:00:00Z")).some((f) => f.wmo === 1902111)).toBe(true);
  });

  it("drops rows without a usable position", () => {
    expect(parseFleetIndex("aoml/1901514/profiles/R1901514_549.nc,20261207192320,,44.6,I,846,AO,x")).toEqual([]);
    expect(parseFleetIndex("aoml/1901514/profiles/R1901514_549.nc,20261207192320,99999,44.6,I,846,AO,x")).toEqual([]);
  });
});

describe("opening a fleet float", () => {
  it("reads its newest file from the GDAC, and uses the S3 copy if the GDAC fails", async () => {
    const calls: string[] = [];
    const fake = vi.fn(async (url: string) => {
      calls.push(url);
      if (url.endsWith(".txt")) return new Response(index + "\n" + Array.from({ length: 120 }, (_, i) => `aoml/${4900000 + i}/profiles/R${4900000 + i}_001.nc,20261210000000,1,1,A,846,AO,x`).join("\n"));
      if (url.startsWith("https://data-argo.ifremer.fr/dac/")) return new Response("", { status: 503 });
      return new Response(nc);
    });
    const now = Date.parse("2026-12-12T00:00:00Z");
    const f = await loadFleetFloat(1902111, fake as unknown as typeof fetch, now);
    expect(calls.slice(1)).toEqual([
      "https://data-argo.ifremer.fr/dac/bodc/1902111/profiles/R1902111_089.nc",
      "https://argo-gdac-sandbox.s3.amazonaws.com/pub/dac/bodc/1902111/profiles/R1902111_089.nc",
    ]);
    expect(f).toMatchObject({ wmo: 1902111, time: "2026-12-11T08:55:58Z", dac: "bodc", surfaceTempC: 4.325 });
    expect(f!.depthProfile.length).toBeGreaterThan(500);
    // a float that isn't in this week's index
    expect(await loadFleetFloat(1234567, fake as unknown as typeof fetch, now)).toBeNull();
  });
});

describe("a visit", () => {
  it("reads only the floats that have surfaced since", async () => {
    const opened: string[] = [];
    const fake = (async (url: string) => {
      opened.push(url);
      return new Response(nc);
    }) as unknown as typeof fetch;
    const now = Date.parse("2026-12-12T00:05:00Z"); // index cached by the test above
    expect(await newerProfiles([[1902111, "2026-12-11T08:55:58Z"]], fake, now)).toEqual({ at: Date.parse("2026-12-12T00:00:00Z"), rows: [] });
    expect(opened).toEqual([]);
    await newerProfiles([[4900001, "2026-12-01T00:00:00Z"]], fake, now);
    expect(opened).toEqual(["https://data-argo.ifremer.fr/dac/aoml/4900001/profiles/R4900001_001.nc"]);
  });
});

describe("the daily data job", () => {
  const now = Date.parse("2026-12-12T00:00:00Z");
  const week = [
    "bodc/1902111/profiles/R1902111_089.nc,20261211085558,49.92,-48.696,A,846,BO,x",
    ...Array.from({ length: 120 }, (_, i) => `aoml/${4900000 + i}/profiles/R${4900000 + i}_001.nc,20261210000000,1,1,A,846,AO,x`),
  ];
  const track = Array.from({ length: 6 }, (_, i) => ({ lat: i, lon: i, time: `2026-10-0${i + 1}T00:00:00Z` }));
  const depths = Array.from({ length: 21 }, (_, i) => i * 100);
  const row = (wmo: number, time: string): Row => ({
    wmo, launched: "2020-02-17", dac: "aoml", mode: "R", file: "f", lat: 1, lon: 1, time,
    pressure_dbar: depths, temperature_c: depths.map(() => 5), salinity_psu: depths.map(() => 35), trajectory: track,
  });
  // Argo's servers; `down` are the ones that don't answer.
  const argo = (down: string[]) => {
    const asked: string[] = [];
    const fake = (async (url: string) => {
      asked.push(url);
      if (down.some((d) => url.includes(d))) throw new Error("down");
      if (url.endsWith(".txt")) return new Response(week.join("\n"));
      if (url.includes("erddap")) {
        const wmo = /platform_number=~%22(\d+)/.exec(url)![1];
        return new Response(["h", "u", ...track.map((p, i) => `${wmo},${i},${p.time},${p.lat},${p.lon}`)].join("\n"));
      }
      return new Response(nc);
    }) as unknown as typeof fetch;
    return { fake, asked };
  };
  const run = async (before: Row[], down: string[] = []) => {
    vi.resetModules();
    const { nextFloats } = await import("../ask/fleet.server");
    const { fake, asked } = argo(down);
    return { floats: await nextFloats(before, fake, now), asked };
  };
  // 99 floats that surfaced ten days ago and aren't in this week's list.
  const quiet = Array.from({ length: 99 }, (_, i) => row(5900000 + i, "2026-12-02T00:00:00Z"));

  it("keeps the same floats and takes the newest dive of those that surfaced", async () => {
    const { floats } = await run([row(1902111, "2026-12-01T00:00:00Z"), ...quiet]);
    expect(floats.map((f) => f.wmo)).toEqual([1902111, ...quiet.map((f) => f.wmo)]);
    expect(floats[0]!.time).toBe("2026-12-11T08:55:58Z");
    expect(floats[0]!.launched).toBe("2020-02-17");
    expect(floats[0]!.trajectory.at(-1)!.time).toBe("2026-12-11T08:55:58Z");
    expect(floats[1]).toEqual(quiet[0]);
  });

  it("replaces a float that has been silent for 30 days", async () => {
    const { floats } = await run([row(5800000, "2026-11-01T00:00:00Z"), ...quiet]);
    expect(floats).toHaveLength(100);
    expect(floats.some((f) => f.wmo === 5800000)).toBe(false);
    expect(floats.at(-1)!.trajectory.length).toBeGreaterThanOrEqual(5);
  });

  it("works from the backup server when the main one is down", async () => {
    const { floats, asked } = await run([row(1902111, "2026-12-01T00:00:00Z"), ...quiet], ["data-argo.ifremer.fr", "erddap"]);
    expect(floats[0]!.time).toBe("2026-12-11T08:55:58Z");
    expect(floats[0]!.trajectory).toHaveLength(7); // the old track and the new dive
    expect(asked.some((u) => u.includes("pub/idx/"))).toBe(true);
  });

  it("keeps a silent float a little longer when no other can be read", async () => {
    const { floats } = await run([row(5800000, "2026-11-01T00:00:00Z"), ...quiet], ["erddap"]);
    expect(floats.map((f) => f.wmo)).toContain(5800000);
    expect(floats).toHaveLength(100);
  });

  it("writes nothing when Argo is down", async () => {
    await expect(run(quiet, ["ifremer.fr", "amazonaws"])).rejects.toThrow("down");
    const surfaced = Array.from({ length: 100 }, (_, i) => row(4900000 + i, "2026-12-01T00:00:00Z"));
    await expect(run(surfaced, ["/dac/", "erddap"])).rejects.toThrow("didn't load");
  });
});

describe("picking the floats on the map", () => {
  const float = (depths: number[]) =>
    ({ depthProfile: depths.map((pressureDbar) => ({ pressureDbar, temperatureC: 5, salinityPsu: 35 })) }) as Parameters<typeof isComplete>[0];
  const every100 = Array.from({ length: 20 }, (_, i) => 5 + i * 100);

  it("keeps only profiles that run from the surface to the bottom without a hole", () => {
    expect(isComplete(float(every100))).toBe(true);
    expect(isComplete(float([]))).toBe(false);
    expect(isComplete(float(every100.slice(5)))).toBe(false); // starts 505 dbar down
    expect(isComplete(float(every100.slice(0, 10)))).toBe(false); // stops at 905
    expect(isComplete(float(every100.filter((p) => p !== 905)))).toBe(false); // 200 dbar hole
  });

  it("picks by chance, the same way every day", () => {
    const floats = Array.from({ length: 50 }, (_, i) => ({ wmo: 1900000 + i }));
    const order = shuffled(floats).map((f) => f.wmo);
    expect(shuffled([...floats].reverse()).map((f) => f.wmo)).toEqual(order);
    expect(order).not.toEqual(floats.map((f) => f.wmo));
  });

  it("makes one track per float, one position per dive, oldest first", () => {
    const csv = [
      "platform_number,cycle_number,time,latitude,longitude",
      ",,UTC,degrees_north,degrees_east",
      "7,2,2026-12-11T00:00:00Z,1.5,2.5",
      "7,1,2026-12-01T00:00:00Z,1,2",
      "7,1,2026-12-01T05:00:00Z,1.1,2.1",
      "8,1,2026-12-01T00:00:00Z,NaN,2",
    ].join("\n");
    const tracks = parseTracks(csv);
    expect(tracks.get(7)!.map((p) => p.lat)).toEqual([1.1, 1.5]);
    expect(tracks.has(8)).toBe(false);
  });
});

describe("the data file on the page", () => {
  it("has 100 different floats, each complete and with a drift track", async () => {
    const { loadBundled } = await import("../data/bundled.js");
    const { loadArgoFloats } = await import("../data/index.js");
    loadBundled();
    const floats = loadArgoFloats() as Parameters<typeof isComplete>[0][];
    expect(new Set(floats.map((f) => f.wmo)).size).toBe(100);
    expect(floats.filter((f) => !isComplete(f))).toEqual([]);
    expect(floats.every((f) => f.trajectory.length >= 5)).toBe(true);
  });
});
