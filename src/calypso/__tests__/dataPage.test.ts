import { describe, expect, it } from "vitest";
import { listed } from "../site/dataPage";

const floats = [
  { wmo: 5900001, time: "2026-12-10T00:00:00Z" },
  { wmo: 1900002, time: "2026-12-12T00:00:00Z" },
  { wmo: 1900001, time: "2026-12-12T00:00:00Z" },
];
const ids = (query?: string) => listed(floats, query).map((f: { wmo: number }) => f.wmo);

describe("the list on the data page", () => {
  it("has the newest dive first, equal ones by float number", () => {
    expect(ids()).toEqual([1900001, 1900002, 5900001]);
  });

  it("filters by float number and leaves the floats themselves alone", () => {
    expect(ids("19000")).toEqual([1900001, 1900002]);
    expect(ids("nothing")).toEqual([]);
    expect(floats[0]!.wmo).toBe(5900001);
  });
});
