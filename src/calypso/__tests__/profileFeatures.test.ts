import { describe, expect, it } from "vitest";

import {
  firstBelow,
  lightZone,
  mixedLayerDepth,
  salinityMinimum,
  thermocline,
  valueAt,
} from "../site/profileFeatures.js";
import { loadArgoFloats } from "../data/index.js";
import { loadBundled } from "../data/bundled.js";

loadBundled();

type Reading = { pressureDbar: number; temperatureC: number; salinityPsu: number };
type Float = { maxDepthDbar: number; depthProfile: Reading[] };

// A made-up profile with known answers: 25 C to 50 dbar, then a sharp
// drop to 10 C by 150 dbar, then slow cooling to 4 C at 1000.
const synthetic = [
  { pressureDbar: 5, temperatureC: 25, salinityPsu: 35.5 },
  { pressureDbar: 10, temperatureC: 25, salinityPsu: 35.5 },
  { pressureDbar: 50, temperatureC: 25, salinityPsu: 35.4 },
  { pressureDbar: 100, temperatureC: 17.5, salinityPsu: 35.0 },
  { pressureDbar: 150, temperatureC: 10, salinityPsu: 34.6 },
  { pressureDbar: 600, temperatureC: 6, salinityPsu: 34.3 },
  { pressureDbar: 1000, temperatureC: 4, salinityPsu: 34.5 },
];

describe("profile landmarks", () => {
  it("interpolates between readings and clamps at the ends", () => {
    expect(valueAt(synthetic, "temperatureC", 75)).toBeCloseTo(21.25);
    expect(valueAt(synthetic, "temperatureC", 0)).toBe(25);
    expect(valueAt(synthetic, "temperatureC", 5000)).toBe(4);
  });

  it("finds the mixed layer with the 0.2 C criterion", () => {
    const mld = mixedLayerDepth(synthetic)!;
    // 0.2 C below 25 is crossed just past 50 dbar on the 50 -> 100 leg.
    expect(mld).toBeGreaterThan(50);
    expect(mld).toBeLessThan(52);
  });

  it("returns null when the profile never leaves the reference band", () => {
    const flat = synthetic.map((r) => ({ ...r, temperatureC: 3 }));
    expect(mixedLayerDepth(flat)).toBeNull();
    expect(thermocline(flat)).toBeNull();
  });

  it("puts the thermocline in the steep part", () => {
    const tc = thermocline(synthetic)!;
    expect(tc.p).toBeGreaterThanOrEqual(50);
    expect(tc.p).toBeLessThanOrEqual(150);
    expect(tc.perHundred).toBeCloseTo(15, 0);
  });

  it("finds the first crossing below a value", () => {
    expect(firstBelow(synthetic, "temperatureC", 5)).toBeCloseTo(800);
    expect(firstBelow(synthetic, "temperatureC", 30)).toBe("above");
    expect(firstBelow(synthetic, "temperatureC", -5)).toBeNull();
  });

  it("finds the salinity minimum", () => {
    expect(salinityMinimum(synthetic)).toEqual({ p: 600, s: 34.3 });
  });

  it("names light zones", () => {
    expect(lightZone(50)).toBe("sunlight zone");
    expect(lightZone(500)).toBe("twilight zone");
    expect(lightZone(1500)).toBe("midnight zone");
  });

  it("works on every float in the bundled dataset without throwing", () => {
    for (const f of loadArgoFloats() as Float[]) {
      const mld = mixedLayerDepth(f.depthProfile);
      if (mld != null) {
        expect(mld).toBeGreaterThan(0);
        expect(mld).toBeLessThanOrEqual(f.maxDepthDbar);
      }
      const tc = thermocline(f.depthProfile);
      if (tc) expect(tc.p).toBeLessThanOrEqual(1000);
    }
  });
});
