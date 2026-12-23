import { describe, expect, it } from "vitest";

import { BOB, bobFor } from "../site/floatLife.js";

const now = new Date("2026-11-19T12:00:00Z");
const daysAgo = (d: number) => ({ wmo: 1902111, time: new Date(now.getTime() - d * 86400000).toISOString() });

describe("how lively a float bobs", () => {
  it("follows the float log's own status", () => {
    expect(bobFor(daysAgo(3), true, now)).toMatchObject({ ...BOB["reporting on schedule"], status: "reporting on schedule" });
    expect(bobFor(daysAgo(20), true, now)).toMatchObject({ ...BOB.overdue, status: "overdue" });
    expect(bobFor(daysAgo(60), true, now)).toMatchObject({ ...BOB["gone quiet"], status: "gone quiet" });
  });

  it("slows down and settles as a float goes quiet", () => {
    const [a, b, c] = ["reporting on schedule", "overdue", "gone quiet"].map((s) => BOB[s as keyof typeof BOB]);
    expect(a!.dur).toBeLessThan(b!.dur);
    expect(b!.dur).toBeLessThan(c!.dur);
    expect(a!.amp).toBeGreaterThan(b!.amp);
    expect(b!.amp).toBeGreaterThan(c!.amp);
  });

  it("bobs every float the same for the historical sample", () => {
    const old = bobFor(daysAgo(3000), false, now);
    expect(old.status).toBeNull();
    expect(old.dur).toBe(bobFor(daysAgo(1), false, now).dur);
  });

  it("keeps neighbours out of step, and each float's own rhythm steady", () => {
    const one = bobFor({ wmo: 1902111, time: now.toISOString() }, true, now);
    const two = bobFor({ wmo: 1902112, time: now.toISOString() }, true, now);
    expect(one.delay).not.toBe(two.delay);
    expect(one.delay).toBe(bobFor({ wmo: 1902111, time: now.toISOString() }, true, now).delay);
    expect(one.delay).toBeLessThanOrEqual(0);
    expect(one.delay).toBeGreaterThan(-one.dur);
  });
});
