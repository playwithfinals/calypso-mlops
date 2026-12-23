import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { fetchLatest, latestProfileFile, parseArgoProfile } from "../ask/argoServers.server";
import { readNetcdf } from "../ask/netcdf.server";

// A real Argo profile file: float 1902111, cycle 89, from the GDAC.
const file = readFileSync(join(__dirname, "fixtures", "R1902111_089.nc"));
const buf = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;

describe("NetCDF reader", () => {
  it("reads a real Argo profile file's header and variables", () => {
    const nc = readNetcdf(buf);
    expect(nc.vars.get("PRES")!.shape).toEqual([1, 545]);
    expect(nc.read("CYCLE_NUMBER")).toEqual([89]);
    expect((nc.read("DATA_MODE") as string[])[0]).toBe("A");
  });
  it("rejects files that aren't NetCDF", () => {
    expect(() => readNetcdf(new TextEncoder().encode("<html>").buffer as ArrayBuffer)).toThrow();
  });
});

describe("Argo profile file", () => {
  const p = parseArgoProfile(buf)!;
  it("gives the profile's time and position", () => {
    expect(p.time).toBe("2026-12-11T08:55:58Z"); // same as ERDDAP reports for this cycle
    expect(p.lat).toBeCloseTo(49.9204, 4);
    expect(p.lon).toBeCloseTo(-48.6964, 4);
  });
  it("uses adjusted values with good QC, sorted by pressure", () => {
    expect(p.readings.length).toBeGreaterThan(500);
    const ps = p.readings.map((r) => r.pressureDbar);
    expect([...ps].sort((a, b) => a - b)).toEqual(ps);
    expect(p.readings[0]).toEqual({
      pressureDbar: 4.41,
      temperatureC: 4.325,
      salinityPsu: 34.3407,
    });
    expect(
      p.readings.every((r) => r.pressureDbar < 2100 && r.temperatureC > -3 && r.salinityPsu > 30),
    ).toBe(true);
  });
});

describe("GDAC file listing", () => {
  it("picks the newest ascending core file", () => {
    const names = [
      "R1902111_088.nc",
      "D1902111_087.nc",
      "R1902111_089D.nc",
      "BR1902111_090.nc",
      "R1902111_089.nc",
    ];
    expect(latestProfileFile(names, 1902111)).toBe("R1902111_089.nc");
    expect(latestProfileFile(["R999_001.nc"], 1902111)).toBeNull();
  });
  it("lists then downloads from the GDAC, and refuses odd data-centre names", async () => {
    const fake = vi.fn(async (url: string) =>
      url.endsWith("/profiles/")
        ? new Response('<a href="R1902111_088.nc">x</a><a href="R1902111_089.nc">x</a>')
        : new Response(buf),
    );
    const p = await fetchLatest("gdac", 1902111, "bodc", fake as unknown as typeof fetch);
    expect(fake.mock.calls.map((c) => c[0])).toEqual([
      "https://data-argo.ifremer.fr/dac/bodc/1902111/profiles/",
      "https://data-argo.ifremer.fr/dac/bodc/1902111/profiles/R1902111_089.nc",
    ]);
    expect(p!.time).toBe("2026-12-11T08:55:58Z");
    expect(await fetchLatest("s3", 1902111, "../x", fake as unknown as typeof fetch)).toBeNull();
  });
});
