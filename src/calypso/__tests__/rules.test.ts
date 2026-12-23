import { describe, expect, it } from "vitest";

// @ts-expect-error -- plain JS module from the original project
import { getFleetStatus } from "../notes/fleetHealth.js";
import { generateFieldNote } from "../notes/fieldNotes.js";

const now = new Date("2026-01-31T00:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86400000).toISOString();

describe("fleet health (10-day Argo cycle)", () => {
  it("is on schedule up to 15 days", () => {
    expect(getFleetStatus({ time: daysAgo(15) }, now).status).toBe("reporting on schedule");
  });
  it("is overdue from 16 to 30 days", () => {
    expect(getFleetStatus({ time: daysAgo(16) }, now).status).toBe("overdue");
    expect(getFleetStatus({ time: daysAgo(30) }, now).status).toBe("overdue");
  });
  it("has gone quiet after 30 days", () => {
    expect(getFleetStatus({ time: daysAgo(31) }, now).status).toBe("gone quiet");
  });
});

describe("local field note rules", () => {
  it("uses the float's own numbers and bands", () => {
    const note = generateFieldNote({ wmo: 42, time: "2019-05-01", surfaceTempC: 27, maxDepthDbar: 1800, seas: ["Coral Sea", "South Pacific Ocean"] });
    expect(note).toContain("Float 42 last came up in the Coral Sea.");
    expect(note).toContain("tropically warm");
    expect(note).toContain("about as deep as a standard float is built to go");
    // Never claims how long a float has been drifting: that isn't in the data.
    expect(note).not.toContain("drifting since");
  });
});

describe("temperature words", () => {
  const note = (t: number) =>
    generateFieldNote({ wmo: 1, time: "2026-12-08T10:29:03Z", surfaceTempC: t, maxDepthDbar: 1000 });
  it("calls water near-freezing only below 0 C (seawater freezes near -1.9 C)", () => {
    expect(note(-1.2)).toContain("near-freezing");
    expect(note(4.9)).not.toContain("near-freezing");
    expect(note(4.9)).toContain("very cold");
  });
});
