import { describe, expect, it, vi } from "vitest";

import {
  getLatestFloat,
  mergeLatest,
  parseLatestProfile,
  type FloatData,
} from "../ask/liveFloat.server";
import { erddapStart } from "../ask/argoServers.server";

import { utcTime } from "../data/index.js";

// columns: cycle,time,lat,lon,mode, raw p,t,s + qc, adjusted p,t,s + qc
const csv = `cycle_number,time,latitude,longitude,data_mode,pres,temp,psal,pres_qc,temp_qc,psal_qc,pres_adjusted,temp_adjusted,psal_adjusted,pres_adjusted_qc,temp_adjusted_qc,psal_adjusted_qc
,UTC,degrees_north,degrees_east,,decibar,degree_Celsius,PSU,,,,decibar,degree_Celsius,PSU,,,
87,2026-11-22T10:34:28Z,50.9,-49.2,R,4.2,4.18,34.08,1,1,1,,,,,,
88,2026-12-01T09:00:00Z,50.5,-49.0,R,5.0,4.0,34.1,1,1,1,,,,,,
88,2026-12-01T09:00:00Z,50.5,-49.0,R,NaN,4.0,34.1,1,1,1,,,,,,
89,2026-12-11T08:55:58Z,49.9,-48.7,A,1997.6,3.0,34.0,1,1,1,1997.6,3.12,34.91,1,1,1
89,2026-12-11T08:55:58Z,49.9,-48.7,A,4.1,4.0,34.0,1,1,1,4.1,4.25,34.05,1,1,2
89,2026-12-11T08:55:58Z,49.9,-48.7,A,500,9.0,35.0,1,1,1,500,9.9,35.5,1,4,1`;

const bundled = (wmo: number): FloatData => ({
  wmo,
  lat: 51,
  lon: -50,
  time: "2026-11-12T22:52:26Z",
  surfaceTempC: 5,
  maxDepthDbar: 2000,
  depthProfile: [{ pressureDbar: 5, temperatureC: 5, salinityPsu: 34 }],
  trajectory: [{ lat: 51, lon: -50, time: "2026-11-12T22:52:26Z" }],
});

describe("live float lookup", () => {
  it("uses adjusted values for corrected profiles and drops bad QC", () => {
    const p = parseLatestProfile(csv)!;
    expect(p.readings).toEqual([
      { pressureDbar: 4.1, temperatureC: 4.25, salinityPsu: 34.05 },
      { pressureDbar: 1997.6, temperatureC: 3.12, salinityPsu: 34.91 },
    ]);
  });

  it("keeps the newest cycle, sorted by depth, and skips bad rows", () => {
    const p = parseLatestProfile(csv)!;
    expect(p.time).toBe("2026-12-11T08:55:58Z");
    expect(p.readings.map((r) => r.pressureDbar)).toEqual([4.1, 1997.6]);
    expect(p.fixes).toHaveLength(3);
  });

  it("updates the float only when the live profile is newer", () => {
    const merged = mergeLatest(bundled(1), parseLatestProfile(csv))!;
    expect(merged.time).toBe("2026-12-11T08:55:58Z");
    expect(merged.surfaceTempC).toBe(4.25);
    expect(merged.maxDepthDbar).toBe(1997.6);
    expect(merged.trajectory).toHaveLength(4);
    expect(
      mergeLatest({ ...bundled(1), time: "2026-12-20T00:00:00Z" }, parseLatestProfile(csv)),
    ).toBeNull();
  });

  it("falls back to the bundled float when the server fails, and caches the result", async () => {
    const down = vi.fn(async () => {
      throw new Error("timeout");
    });
    const res = await getLatestFloat(bundled(2), "auto", down as unknown as typeof fetch);
    expect(res.live).toBe(false);
    expect(res.answered).toBe(false);
    expect(res.float.time).toBe("2026-11-12T22:52:26Z");
    await getLatestFloat(bundled(2), "auto", down as unknown as typeof fetch);
    expect(down).toHaveBeenCalledTimes(1);
  });

  it("asks ERDDAP for just this float", async () => {
    const ok = vi.fn(async (_url: string) => new Response(csv));
    const res = await getLatestFloat(bundled(3), "erddap", ok as unknown as typeof fetch);
    expect(res.live).toBe(true);
    expect(decodeURI(ok.mock.calls[0]![0])).toContain('platform_number="3"');
  });
});


describe("cache and a newer data file", () => {
  it("never reports a cached profile as newer than the bundled data", async () => {
    const ok = vi.fn(async () => new Response(csv));
    const first = await getLatestFloat(bundled(41), "erddap", ok as unknown as typeof fetch);
    expect(first.live).toBe(true);
    // The weekly data file now already has that profile.
    const updatedBundle = { ...bundled(41), time: "2026-12-11T08:55:58Z" };
    const second = await getLatestFloat(updatedBundle, "erddap", ok as unknown as typeof fetch);
    expect(ok).toHaveBeenCalledTimes(1); // served from the cache
    expect(second.live).toBe(false);
    expect(second.answered).toBe(true);
  });
});

describe("data file times", () => {
  it("reads zone-less Argo times as UTC", () => {
    expect(utcTime("2026-12-01T21:58:03.000000000")).toBe("2026-12-01T21:58:03.000Z");
    expect(utcTime("2026-12-01T21:58:03")).toBe("2026-12-01T21:58:03.000Z");
    expect(utcTime("2026-12-11T08:55:58Z")).toBe("2026-12-11T08:55:58Z");
    expect(Date.parse(utcTime("2026-12-01T21:58:03.000000000"))).toBe(
      Date.UTC(2026, 11, 1, 21, 58, 3),
    );
  });
});

describe("fail-safe and light on the servers", () => {
  it("asks ERDDAP only for rows after the profile we have, within 60 days", () => {
    const now = Date.UTC(2026, 11, 11);
    expect(erddapStart("2026-12-08T10:29:03.000Z", now)).toBe("2026-12-08T10:29:03Z");
    expect(erddapStart("2025-01-01T00:00:00Z", now)).toBe("2026-10-12T00:00:00Z");
    expect(erddapStart(null, now)).toBe("2026-11-29T00:00:00Z");
  });

  it("in auto mode, stops at the first server that answers", async () => {
    const none = vi.fn(async () => new Response("", { status: 404 }));
    const res = await getLatestFloat(
      { ...bundled(51), dac: "bodc" },
      "auto",
      none as unknown as typeof fetch,
    );
    expect(none).toHaveBeenCalledTimes(1);
    expect(res).toMatchObject({ live: false, answered: true });
  });

  it("moves to the next server when one is down", async () => {
    const calls: string[] = [];
    const f = vi.fn(async (url: string) => {
      calls.push(url);
      if (url.includes("erddap")) throw new Error("down");
      return url.endsWith("/profiles/")
        ? new Response('<a href="R52_001.nc">')
        : new Response("", { status: 500 });
    });
    const res = await getLatestFloat(
      { ...bundled(52), dac: "bodc" },
      "auto",
      f as unknown as typeof fetch,
    );
    expect(calls[0]).toContain("erddap");
    expect(calls.some((u) => u.includes("data-argo.ifremer.fr"))).toBe(true);
    expect(res.live).toBe(false);
  });

});


describe("data from GitHub", () => {
  it("uses a newer, well-formed data file and ignores anything else", async () => {
    const { useDataFile, getDatasetMeta } = await import("../data/index.js");
    const now = getDatasetMeta().generatedAt!;
    const float = { wmo: 1, lat: 0, lon: 0, time: "2026-12-12T00:00:00", pressure_dbar: [5], temperature_c: [20], salinity_psu: [35] };
    const floats = Array.from({ length: 12 }, (_, i) => ({ ...float, wmo: i + 1 }));
    expect(useDataFile(null)).toBe(false);
    expect(useDataFile({ generated_at: "2000-01-01", floats })).toBe(false); // older
    expect(useDataFile({ generated_at: "2999-01-01", floats: floats.slice(0, 3) })).toBe(false); // too few
    expect(useDataFile({ generated_at: "2999-01-01", floats: [{ wmo: "x" }, ...floats] })).toBe(false); // malformed
    expect(getDatasetMeta().generatedAt).toBe(now);
  });
});
