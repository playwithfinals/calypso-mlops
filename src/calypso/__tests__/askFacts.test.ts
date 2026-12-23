import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { answerByRules, buildAskMessages, keyFacts } from "../ask/askFloat.server";
import { loadArgoFloats } from "../data/index.js";
import { loadBundled } from "../data/bundled.js";

loadBundled();

type Reading = { pressureDbar: number; temperatureC: number; salinityPsu: number };
type Float = { wmo: number; depthProfile: Reading[] };
const floats = loadArgoFloats() as Float[];

describe("the model gets the true extremes, not just a sample", () => {
  it("reports the warmest, coldest, saltiest and freshest of every reading", () => {
    for (const f of floats) {
      const p = f.depthProfile;
      const facts = keyFacts(p);
      expect(facts).toContain(`warmest ${Math.max(...p.map((r) => r.temperatureC))} C`);
      expect(facts).toContain(`coldest ${Math.min(...p.map((r) => r.temperatureC))} C`);
      expect(facts).toContain(`saltiest ${Math.max(...p.map((r) => r.salinityPsu))} PSU`);
      expect(facts).toContain(`freshest ${Math.min(...p.map((r) => r.salinityPsu))} PSU`);
    }
  });

  it("puts them in the prompt, and an extreme the sample misses is still there", () => {
    // A float whose warmest reading is NOT one of the sampled rows. Built
    // from a real one, so this test doesn't depend on which floats the
    // weekly data happens to hold.
    const base = floats.find((f) => f.depthProfile.length > 80)!;
    expect(base).toBeDefined();
    const profile = base.depthProfile.map((r) => ({ ...r }));
    const hottest = Math.max(...profile.map((r) => r.temperatureC));
    profile[1] = { ...profile[1]!, temperatureC: Math.round((hottest + 1.234) * 1000) / 1000 };
    const missed = { ...base, depthProfile: profile };
    const prompt = buildAskMessages(missed as Parameters<typeof buildAskMessages>[0], { wmo: missed!.wmo, question: "warmest?", note: "", history: [] })
      .map((m) => m.content)
      .join("\n");
    const warm = Math.max(...missed!.depthProfile.map((r) => r.temperatureC));
    expect(prompt).toContain(`Key facts from all ${missed!.depthProfile.length} readings`);
    expect(prompt).toContain(`warmest ${warm} C`);
  });

  it("asks for plain text, so no stray markdown asterisks", () => {
    const server = readFileSync("src/calypso/ask/askFloat.server.ts", "utf8");
    expect(server).toMatch(/Plain text only: no markdown/);
  });
});

describe("when the AI can't answer", () => {
  it("gives the float's own extremes, says no AI wrote them, and marks them so they aren't saved", () => {
    for (const f of floats) {
      const res = answerByRules(f as unknown as Parameters<typeof answerByRules>[0]);
      if (!("answer" in res)) throw new Error("no answer");
      const t = f.depthProfile.map((r) => r.temperatureC);
      const s = f.depthProfile.map((r) => r.salinityPsu);
      expect(res.answer).toContain(`warmest water was ${Math.max(...t).toFixed(1)} °C`);
      expect(res.answer).toContain(`coldest ${Math.min(...t).toFixed(1)} °C`);
      expect(res.answer).toContain(`saltiest was ${Math.max(...s).toFixed(2)}`);
      expect(res.answer).toContain(`least salty ${Math.min(...s).toFixed(2)}`);
      expect(res.basis).toContain("not by an AI");
      expect(res.byRules).toBe(true);
    }
  });
});
