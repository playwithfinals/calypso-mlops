import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { matches, nameSeas, search, seasAt } from "../site/seas";

const { seas } = JSON.parse(readFileSync("public/data/seas.json", "utf8"));
const f = (wmo: number, lat: number, lon: number) => ({ wmo, lat, lon });
const floats = [f(1900001, 15, 88), f(1900002, -30, 80), f(1900003, 10, -179), f(1900004, 30, -40)];
nameSeas(seas, floats);

describe("finding floats by sea", () => {
  it("knows which sea a place is in, and its ocean", () => {
    const places: [number, number, string][] = [
      [88, 15, "Bay of Bengal"],
      [65, 15, "Arabian Sea"],
      [18, 35, "Mediterranean Sea"],
      [80, -30, "Indian Ocean"],
      [-40, 30, "North Atlantic Ocean"],
      [-179, 10, "North Pacific Ocean"],
      [179, 10, "North Pacific Ocean"],
      [-179, -30, "South Pacific Ocean"],
      [0, 89, "Arctic Ocean"],
    ];
    for (const [lon, lat, sea] of places) expect(seasAt(seas, lon, lat), `${lon}, ${lat}`).toContain(sea);
    expect(seasAt(seas, 88, 15)).toEqual(["Bay of Bengal", "Indian Ocean"]);
    expect(seasAt(seas, 78, 20)).toEqual([]); // India
  });

  it("finds a sea's floats, an ocean's with its seas, and numbers", () => {
    const found = (q: string) => search(seas, floats, q).hits.map((x) => x.wmo);
    expect(found("bengal")).toEqual([1900001]);
    expect(found("the Indian Ocean")).toEqual([1900001, 1900002]);
    expect(found("pacific")).toEqual([1900003]);
    expect(found("1900004")).toEqual([1900004]);
    expect(found("engal")).toEqual([]);
    expect(matches(floats[0]!, "")).toBe(true);
  });

  it("offers the nearest float when a sea has none", () => {
    const { hits, nearest, text } = search(seas, floats, "Andaman Sea");
    expect(hits).toEqual([]);
    expect(nearest?.wmo).toBe(1900001);
    expect(text).toMatch(/^Andaman Sea: none of these 4 floats\. Nearest, \d+ km away:$/);
    expect(search(seas, floats, "narnia").text).toBe("No sea or float by that name.");
  });
});
