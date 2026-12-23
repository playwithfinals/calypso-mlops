import { expect, it } from "vitest";
import { bothTimes, indianTime } from "../site/times";

it("gives a time in UTC and in India, with the day when it's another one there", () => {
  expect(bothTimes("2026-12-13T03:22:10Z")).toBe("2026-12-13 03:22 UTC (08:52 IST)");
  expect(bothTimes("2026-12-31T20:22:10Z")).toBe("2026-12-31 20:22 UTC (01:52 IST, 1 Jan)");
  expect(indianTime("2026-12-31T20:22:10Z")).toBe("2027-01-01T01:52:10+05:30");
});
