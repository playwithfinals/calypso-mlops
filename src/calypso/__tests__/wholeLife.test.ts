import { describe, expect, it } from "vitest";

import reference from "./fixtures/teos10.json";
import { densityAt } from "../ask/teos10.server";
import { mixedLayer, median, thin, waterAt } from "../ask/wholeLife.server";
import { spoken } from "../site/listen.js";
import { validateFloat } from "../ask/wholeLife.functions";
import { atDepths, contour, lifeCharts, simplify, ticks, toSvg } from "../site/charts.js";

describe("density", () => {
  // [longitude, latitude, salinity, temperature, pressure, density], the last
  // from the official GSW library; the first two are near Panama.
  it("equals the official TEOS-10 library", () => {
    for (const [lon, lat, s, t, p, d] of reference as number[][])
      expect(Math.abs(densityAt(lon!, lat!)(s!, t!, p!) - d!)).toBeLessThan(1e-4);
  });
});

describe("mixed layer", () => {
  const water = (ds: [number, number][]) => ds.map(([p, d]) => ({ p, d, t: 0, s: 35 }));
  it("ends where the water is 0.03 denser than at 10 dbar", () => {
    expect(
      mixedLayer(
        water([
          [5, 25],
          [15, 25],
          [50, 25],
          [60, 25.06],
        ]),
      ),
    ).toBeCloseTo(55);
  });
  it("isn't guessed without readings near 10 dbar, or when nothing is denser", () => {
    expect(mixedLayer(water([[40, 25], [60, 26]]))).toBeNull(); // prettier-ignore
    expect(mixedLayer(water([[5, 25], [900, 25.01]]))).toBeNull(); // prettier-ignore
  });
});

describe("thinning", () => {
  it("keeps real readings only, with the ends and the extremes", () => {
    const all = Array.from({ length: 2000 }, (_, i) => ({ p: i + 0.5, t: 10, s: 35, d: 27 }));
    all[33]!.t = 12;
    all[1501]!.s = 30;
    const some = thin(all);
    expect(some.length).toBeLessThan(200);
    expect(some.every((r) => (all as typeof some).includes(r))).toBe(true);
    for (const i of [0, 33, 1501, 1999]) expect(some).toContain(all[i]);
  });
});

describe("statistics", () => {
  const at = (p: number, t: number) => ({ p, t, s: null, d: null });
  it("takes the water at a depth from the readings on both sides, never across a gap", () => {
    const dive = [at(8, 20), at(12, 18), at(100, 10), at(400, 5)];
    expect(waterAt(dive, 10, "t")).toBe(19);
    expect(waterAt(dive, 100, "t")).toBe(10);
    expect(waterAt(dive, 200, "t")).toBeNull();
    expect(waterAt(dive, 500, "t")).toBeNull();
    expect(waterAt(dive, 10, "s")).toBeNull();
  });
  it("finds the middle value", () => {
    expect(median([9, 1, 5])).toBe(5);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe("reading aloud", () => {
  it("says words for signs, one sentence at a time", () => {
    expect(spoken("It is −1.5°C at 1,976 dbar. Salinity is 35.02 PSU.")).toEqual([
      "It is minus 1.5 degrees at 1976 decibars.",
      "Salinity is 35.02.",
    ]);
  });
});

describe("graphs", () => {
  it("fills in between readings, but not across a wide gap or past the ends", () => {
    const dive = { p: [0, 1000, 3000], t: [10000, 8000, 4000] };
    expect(atDepths(dive, "t", 500, 7)).toEqual([9500, 8500, null, null, null, null, null]);
  });
  it("draws a contour where the value is", () => {
    const lines = contour([[0, 10], [0, 10]], [0, 1], [0, 1], 5); // prettier-ignore
    expect(lines).toEqual([[1, 0.5, 0, 0.5]]);
  });
  it("uses round numbers on the axes and drops only points on a straight line", () => {
    expect(ticks(0, 2000, 8)).toEqual([0, 250, 500, 750, 1000, 1250, 1500, 1750, 2000]);
    expect(simplify([0, 0, 5, 0.1, 10, 0, 10, 10])).toEqual([0, 0, 10, 0, 10, 10]);
  });
  it("says how many readings are off the scale", () => {
    const r = { n: 9, min: 1000, max: 9000, low: 1000, high: 9000, from: 1000, to: 9000, off: 0 };
    const dive = (cycle: number, time: string) => ({
      cycle,
      time,
      p: [0, 1000],
      t: [9000, 1000],
      s: [35000, 34000],
      d: [25000, 27000],
      mixed: 20, // prettier-ignore
    });
    const life = {
      dives: [dive(1, "2026-01-01T00:00:00Z"), dive(2, "2026-01-11T00:00:00Z")],
      readings: 9,
      t: r,
      s: { ...r, min: 30000, max: 35000, from: 33000, to: 35000, low: 34000, high: 35000, off: 1 },
      d: { ...r, min: 25000, max: 27000, from: 25000, to: 27000, low: 25000, high: 27000 },
    };
    const all = lifeCharts(life);
    expect(all).toHaveLength(7);
    expect(all.at(-1)!.caption).toContain("1 of 9 readings is off this scale (lowest 30)");
    expect(all.map((d) => toSvg(d)).join("")).not.toMatch(/NaN|undefined|Infinity/);
  });
});

describe("asking for a float", () => {
  it("takes only a float number, a data centre and a year", () => {
    expect(validateFloat({ wmo: 5907108, dac: "coriolis", x: 1 })).toEqual({ wmo: 5907108, dac: "coriolis", year: null }); // prettier-ignore
    for (const bad of [
      null,
      { wmo: 1.5, dac: "aoml" },
      { wmo: 1, dac: "../x" },
      { wmo: 1, dac: "aoml", year: 20 },
    ])
      // prettier-ignore
      expect(() => validateFloat(bad)).toThrow();
  });
});
