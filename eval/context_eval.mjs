// Context evaluation for "Ask this float" (no language model needed).
//
// For every float in the bundled dataset we rebuild the profile context the
// server sends to the model (mirroring describeFloat() and keyFacts() in
// src/calypso/ask/askFloat.server.ts) in two versions:
//   OLD: the ~40 sampled profile rows only
//   NEW: the same rows plus a "key facts" line computed from every reading
// and a third condition with no float data at all.
//
// Experiment 1 (coverage): is each true extreme (warmest, coldest, saltiest,
// freshest reading) present in the context, and if not, how far off is the
// best value the context does contain?
//
// Experiment 2 (oracle benchmark): 8 factual questions per float with gold
// answers from the full profile. A perfect reader answers using ONLY the
// context text. Its score is an upper bound on what any model can get right
// from that context.
//
// Usage:  node eval/context_eval.mjs            (prints a summary)
//         node eval/context_eval.mjs --json     (writes eval/results.json)

import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { here, data, floats, sampled, extremes, contextText, QUESTIONS, gold } from './lib.mjs';

// --- a perfect reader that uses only the context text ---------------------
function read(text) {
  const facts = text.match(/warmest ([-\d.]+) C at ([\d.]+) dbar; coldest ([-\d.]+) C at ([\d.]+) dbar; saltiest ([\d.]+) PSU at ([\d.]+) dbar; freshest ([\d.]+) PSU at ([\d.]+) dbar/);
  const rows = [...text.matchAll(/^([\d.]+) dbar: ([-\d.]+) C, ([\d.]+) PSU$/gm)].map((m) => ({ p: +m[1], t: +m[2], s: +m[3] }));
  const surface = text.match(/Surface temperature: ([-\d.]+) C/);
  const deepest = text.match(/Deepest pressure: ([\d.]+) dbar/);
  const ans = {};
  if (surface) ans.surfaceT = +surface[1];
  if (deepest) ans.deepestP = +deepest[1];
  if (facts) {
    Object.assign(ans, { warmT: +facts[1], warmP: +facts[2], coldT: +facts[3], coldP: +facts[4], saltyS: +facts[5], freshS: +facts[7] });
  } else if (rows.length) {
    const e = extremes(rows);
    Object.assign(ans, { warmT: e.warm.t, warmP: e.warm.p, coldT: e.cold.t, coldP: e.cold.p, saltyS: e.salty.s, freshS: e.fresh.s });
  }
  return ans;
}

// --- run --------------------------------------------------------------------
const versions = ['none', 'old', 'new'];
const perQ = Object.fromEntries(QUESTIONS.map(([k]) => [k, Object.fromEntries(versions.map((v) => [v, 0]))]));
const errors = { warmT: [], coldT: [], saltyS: [], freshS: [] }; // OLD context, absolute error of best available value
const coverage = { warm: 0, cold: 0, salty: 0, fresh: 0 };
const chars = { old: 0, new: 0 };
let missedAny = 0;

for (const f of floats) {
  const g = gold(f);
  const e = extremes(f.rows);
  const rowsOld = sampled(f.rows);
  let missed = false;
  for (const [k, row] of [['warm', e.warm], ['cold', e.cold], ['salty', e.salty], ['fresh', e.fresh]]) {
    if (rowsOld.includes(row)) coverage[k]++; else missed = true;
  }
  if (missed) missedAny++;
  for (const v of versions) {
    const text = contextText(f, v);
    if (v !== 'none') chars[v] += text.length;
    const a = read(text);
    for (const [k, , , tol] of QUESTIONS) if (a[k] !== undefined && Math.abs(a[k] - g[k]) <= tol) perQ[k][v]++;
    if (v === 'old') for (const k of Object.keys(errors)) errors[k].push(Math.abs((a[k] ?? NaN) - g[k]));
  }
}

const N = floats.length;
const pct = (x, d = N) => (100 * x / d).toFixed(1);
const total = (v) => QUESTIONS.reduce((s, [k]) => s + perQ[k][v], 0);
const nQ = N * QUESTIONS.length;
const stat = (a) => ({ mean: a.reduce((s, x) => s + x, 0) / a.length, max: Math.max(...a), missed: a.filter((x) => x > 1e-9).length });

const results = {
  dataset: { source: data.source, generated_at: data.generated_at, sha256: data.sha256, floats: N, readings: floats.reduce((s, f) => s + f.rows.length, 0) },
  experiment1_coverage_old_context: Object.fromEntries(Object.entries(coverage).map(([k, c]) => [k, { present: c, of: N, pct: +pct(c) }])),
  floats_missing_at_least_one_extreme_old: { count: missedAny, of: N, pct: +pct(missedAny) },
  old_context_error_when_using_best_available_value: Object.fromEntries(Object.entries(errors).map(([k, a]) => [k, stat(a)])),
  experiment2_oracle_accuracy: Object.fromEntries(versions.map((v) => [v, { correct: total(v), of: nQ, pct: +pct(total(v), nQ) }])),
  experiment2_per_question: Object.fromEntries(QUESTIONS.map(([k, label]) => [k, { label, ...Object.fromEntries(versions.map((v) => [v, perQ[k][v]])) }])),
  context_size_chars: { old_mean: Math.round(chars.old / N), new_mean: Math.round(chars.new / N), overhead_pct: +(100 * (chars.new - chars.old) / chars.old).toFixed(1) },
};

if (process.argv.includes('--json')) writeFileSync(path.join(here, 'results.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
