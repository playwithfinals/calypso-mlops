import { afterEach, describe, expect, it } from "vitest";

import { explain, wireProvenance } from "../site/provenance.js";
import { getDatasetMeta, loadArgoFloats } from "../data/index.js";
import { selectedFloatId } from "../state/store.js";
import { loadBundled } from "../data/bundled.js";

loadBundled();

type Float = {
  wmo: number;
  time: string;
  surfaceTempC: number;
  maxDepthDbar: number;
  depthProfile: { pressureDbar: number }[];
  trajectory: unknown[];
};

const floats = loadArgoFloats() as Float[];
const meta = getDatasetMeta();
const all = (key: string, float?: Float, now?: Date) =>
  explain(key, { floats, meta, float, now })!.lines.join(" ");

describe("how do we know? notes", () => {
  it("names the float behind the deepest dive and converts dbar to metres", () => {
    const deepest = floats.reduce((a, b) => (b.maxDepthDbar > a.maxDepthDbar ? b : a));
    const text = all("deepest");
    expect(text).toContain(`float ${deepest.wmo}`);
    expect(text).toContain(`roughly ${Math.round(deepest.maxDepthDbar).toLocaleString("en-US")} m down`);
  });

  it("names the coldest and warmest floats and how deep 'surface' really was", () => {
    const cold = floats.reduce((a, b) => (b.surfaceTempC < a.surfaceTempC ? b : a));
    const warm = floats.reduce((a, b) => (b.surfaceTempC > a.surfaceTempC ? b : a));
    const text = all("surface");
    expect(text).toContain(`from float ${cold.wmo}`);
    expect(text).toContain(`from float ${warm.wmo}`);
    const tops = floats.map((f) => f.depthProfile[0]!.pressureDbar);
    expect(text).toContain(`between ${Math.min(...tops)} and ${Math.max(...tops)} dbar`);
  });

  it("adds up readings and positions exactly as the stats strip does", () => {
    const readings = floats.reduce((n, f) => n + f.depthProfile.length, 0);
    const fixes = floats.reduce((n, f) => n + f.trajectory.length, 0);
    expect(all("readings")).toContain(`${readings.toLocaleString("en-US")} in all`);
    expect(all("fixes")).toContain(`${fixes.toLocaleString("en-US")} positions across ${floats.length} floats`);
  });

  it("explains a single float's numbers from its own profile", () => {
    const f = floats[0]!;
    expect(all("temp", f)).toContain(`${f.depthProfile[0]!.pressureDbar} dbar down`);
    expect(all("depth", f)).toContain(`${f.depthProfile.length.toLocaleString("en-US")} readings`);
    expect(all("time", f)).toContain(`${f.time.slice(11, 16)} UTC`);
    const now = new Date(Date.parse(f.time) + 3 * 86400000);
    expect(all("age", f, now)).toMatch(/^3 whole days passed between this profile/);
    expect(all("age", f, new Date(Date.parse(f.time) + 3600000))).toMatch(/^Less than a day passed/);
  });

  it("returns nothing for an unknown key", () => {
    expect(explain("nope", { floats, meta })).toBeNull();
  });
});

describe("the popover", () => {
  let dispose: (() => void) | null = null;
  afterEach(() => {
    dispose?.();
    dispose = null;
    selectedFloatId.value = null;
    document.body.replaceChildren();
  });

  it("opens on click, closes on a second click, Escape, or a new float", () => {
    document.body.innerHTML =
      '<button type="button" class="oa-how" data-how="deepest" aria-expanded="false">2,000</button>' +
      '<button type="button" class="oa-how" data-how="temp" aria-expanded="false">6.1°C</button>';
    dispose = wireProvenance(floats);
    const [stat, temp] = document.querySelectorAll<HTMLButtonElement>(".oa-how");
    const pop = () => document.getElementById("oa-how-pop") as HTMLElement;

    stat!.click();
    expect(pop().hidden).toBe(false);
    expect(stat!.getAttribute("aria-expanded")).toBe("true");
    expect(pop().textContent).toContain("How do we know?");
    stat!.click();
    expect(pop().hidden).toBe(true);

    stat!.click();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(pop().hidden).toBe(true);

    // A float's own number needs a selected float.
    temp!.click();
    expect(pop().hidden).toBe(true);
    selectedFloatId.value = floats[0]!.wmo;
    temp!.click();
    expect(pop().hidden).toBe(false);
    selectedFloatId.value = floats[1]!.wmo;
    expect(pop().hidden).toBe(true);
  });
});
