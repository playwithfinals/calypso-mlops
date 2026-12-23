// Shared pieces for the evaluation scripts: the dataset, the three
// contexts (mirroring describeFloat() and keyFacts() in
// src/calypso/ask/askFloat.server.ts), the questions and their gold answers.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const here = path.dirname(fileURLToPath(import.meta.url));
export const data = JSON.parse(readFileSync(path.join(here, '../src/calypso/data/argo_sample.json'), 'utf8'));

export const floats = data.floats.map((f) => ({
  wmo: f.wmo,
  rows: f.pressure_dbar.map((p, i) => ({ p, t: f.temperature_c[i], s: f.salinity_psu[i] })),
}));

export function sampled(rows) {
  const step = Math.max(1, Math.ceil(rows.length / 40));
  return rows.filter((_, i) => i % step === 0 || i === rows.length - 1);
}

export function extremes(rows) {
  const pick = (better) => rows.reduce((a, b) => (better(b, a) ? b : a));
  return {
    warm: pick((a, b) => a.t > b.t), cold: pick((a, b) => a.t < b.t),
    salty: pick((a, b) => a.s > b.s), fresh: pick((a, b) => a.s < b.s),
  };
}

// version: 'none' | 'old' | 'new'
export function contextText(f, version) {
  if (version === 'none') return '';
  const rows = sampled(f.rows).map((r) => `${r.p} dbar: ${r.t} C, ${r.s} PSU`).join('\n');
  const head = `Surface temperature: ${f.rows[0].t} C\nDeepest pressure: ${Math.max(...f.rows.map((r) => r.p))} dbar\n`;
  if (version === 'old') return head + rows;
  const e = extremes(f.rows);
  const facts = `Key facts from all ${f.rows.length} readings: warmest ${e.warm.t} C at ${e.warm.p} dbar; coldest ${e.cold.t} C at ${e.cold.p} dbar; saltiest ${e.salty.s} PSU at ${e.salty.p} dbar; freshest ${e.fresh.s} PSU at ${e.fresh.p} dbar.`;
  return head + facts + '\n' + rows;
}

// [key, short label, unit, tolerance, question asked to the model]
export const QUESTIONS = [
  ['surfaceT', 'Temperature nearest the surface', 'C', 0.0005, 'What was the water temperature nearest the surface, in °C?'],
  ['deepestP', 'Deepest reading (pressure)', 'dbar', 0.05, 'What was the deepest pressure this float measured, in dbar?'],
  ['warmT', 'Warmest temperature', 'C', 0.0005, 'What was the warmest temperature anywhere in this profile, in °C?'],
  ['warmP', 'Depth of the warmest reading', 'dbar', 0.05, 'At what pressure, in dbar, was the warmest temperature measured?'],
  ['coldT', 'Coldest temperature', 'C', 0.0005, 'What was the coldest temperature anywhere in this profile, in °C?'],
  ['coldP', 'Depth of the coldest reading', 'dbar', 0.05, 'At what pressure, in dbar, was the coldest temperature measured?'],
  ['saltyS', 'Highest salinity', 'PSU', 0.0005, 'What was the highest salinity in this profile, in PSU?'],
  ['freshS', 'Lowest salinity', 'PSU', 0.0005, 'What was the lowest salinity in this profile, in PSU?'],
];

export function gold(f) {
  const e = extremes(f.rows);
  return {
    surfaceT: f.rows[0].t, deepestP: Math.max(...f.rows.map((r) => r.p)),
    warmT: e.warm.t, warmP: e.warm.p, coldT: e.cold.t, coldP: e.cold.p, saltyS: e.salty.s, freshS: e.fresh.s,
  };
}
