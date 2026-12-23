// Model answer evaluation for "Ask this float".
//
// Asks a real language model the 144 benchmark questions (8 per float, see
// eval/lib.mjs) under three contexts: none, old (sampled rows) and new
// (sampled rows + key facts). The system prompt is the site's own
// INSTRUCTIONS, read from src/calypso/ask/askFloat.server.ts, and the
// messages have the same shape the server sends.
//
// Scoring, per answer:
//   correct  - the gold value appears among the numbers in the answer
//   strict   - the FIRST number in the answer is the gold value
//   unsupported numbers - numbers with a decimal point that match no
//              reading of that float (temperature, salinity or pressure):
//              precise-looking values the float never measured
//
// Providers (pick with --provider, key from the environment):
//   lovable   LOVABLE_API_KEY    Lovable AI, the same model the site uses
//   dry       no key: answers with a perfect reader, to test the pipeline
// Override the model with --model NAME.
//
// Every answer is saved to eval/model_runs/<provider>-<model>.jsonl as it
// arrives; rerunning skips questions already answered.
//
// Usage:
//   node eval/model_eval.mjs --provider dry
//   node eval/model_eval.mjs --provider lovable
//   node eval/model_eval.mjs --provider lovable --limit 2   (2 floats, a cheap test)
//   options: --conditions none,old,new  --concurrency 4  --limit N  --model NAME

import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { here, data, floats, contextText, QUESTIONS, gold } from './lib.mjs';

// ---- options ---------------------------------------------------------------
const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : def;
};
const provider = arg('provider', 'dry');
const DEFAULT_MODELS = { lovable: 'openai/gpt-6-astra', dry: 'perfect-reader' };
const model = arg('model', DEFAULT_MODELS[provider]);
const conditions = arg('conditions', 'none,old,new').split(',');
const concurrency = Number(arg('concurrency', '4'));
const limit = Number(arg('limit', String(floats.length)));
if (!DEFAULT_MODELS[provider]) throw new Error(`Unknown provider "${provider}"`);
const KEY_NAME = { lovable: 'LOVABLE_API_KEY' }[provider];
if (KEY_NAME && !process.env[KEY_NAME]) {
  console.error(`Set ${KEY_NAME} first (or try --provider dry to test without a key).`);
  process.exit(1);
}

// ---- the site's own system prompt ------------------------------------------
const serverSrc = readFileSync(path.join(here, '../src/calypso/ask/askFloat.server.ts'), 'utf8');
const m = serverSrc.match(/const INSTRUCTIONS = `([\s\S]*?)`;/);
if (!m) throw new Error('Could not find INSTRUCTIONS in askFloat.server.ts');
const INSTRUCTIONS = m[1];

// Same message shape as buildAskMessages(); "none" sends no float data.
function messages(f, version, question) {
  const ctx = contextText(f, version);
  const dataMsg = version === 'none'
    ? `Here is the float data.\n\nFloat WMO ${f.wmo}. (No measurements available.)`
    : `Here is the float data.\n\nFloat WMO ${f.wmo}\n${ctx}`;
  return [
    { role: 'user', content: dataMsg },
    { role: 'assistant', content: 'Got it. Ask me anything about this float.' },
    { role: 'user', content: `Visitor's question: ${question}` },
  ];
}

// ---- calling the model -----------------------------------------------------
async function callModel(msgs) {
  if (provider === 'dry') return perfectReader(msgs);
  const key = process.env.LOVABLE_API_KEY;
  if (!key) throw new Error('Set LOVABLE_API_KEY');
  const r = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model, temperature: 0, max_tokens: 300, messages: [{ role: 'system', content: INSTRUCTIONS }, ...msgs] }),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = await r.json();
  return j.choices?.[0]?.message?.content ?? '';
}

// Dry run: reads the context like the perfect reader in context_eval.mjs
// and answers in a sentence, so the scoring can be checked end to end.
function perfectReader(msgs) {
  const text = msgs[0].content;
  const q = msgs[2].content;
  const facts = text.match(/warmest ([-\d.]+) C at ([\d.]+) dbar; coldest ([-\d.]+) C at ([\d.]+) dbar; saltiest ([\d.]+) PSU at ([\d.]+) dbar; freshest ([\d.]+) PSU at ([\d.]+) dbar/);
  const rows = [...text.matchAll(/^([\d.]+) dbar: ([-\d.]+) C, ([\d.]+) PSU$/gm)].map((x) => ({ p: +x[1], t: +x[2], s: +x[3] }));
  const surface = text.match(/Surface temperature: ([-\d.]+) C/);
  const deepest = text.match(/Deepest pressure: ([\d.]+) dbar/);
  if (!rows.length) return "This float's data isn't available, so I can't say.";
  const best = (k, hi) => rows.reduce((a, b) => (hi ? b[k] > a[k] : b[k] < a[k]) ? b : a);
  const val = {
    'nearest the surface': surface && `${surface[1]} C`,
    'deepest pressure': deepest && `${deepest[1]} dbar`,
    'warmest temperature anywhere': facts ? `${facts[1]} C` : `${best('t', true).t} C`,
    'warmest temperature measured': facts ? `${facts[2]} dbar` : `${best('t', true).p} dbar`,
    'coldest temperature anywhere': facts ? `${facts[3]} C` : `${best('t', false).t} C`,
    'coldest temperature measured': facts ? `${facts[4]} dbar` : `${best('t', false).p} dbar`,
    'highest salinity': facts ? `${facts[5]} PSU` : `${best('s', true).s} PSU`,
    'lowest salinity': facts ? `${facts[7]} PSU` : `${best('s', false).s} PSU`,
  };
  const hit = Object.keys(val).find((k) => q.includes(k.split(' ')[0]) && k.split(' ').every((w) => q.includes(w)));
  return hit ? `It was ${val[hit]}.` : "I can't tell from this data.";
}

// ---- scoring ---------------------------------------------------------------
const numbersIn = (s) => [...s.replace(/(\d),(\d{3})/g, '$1$2').matchAll(/[-−]?\d+(?:\.\d+)?/g)].map((x) => ({ v: Number(x[0].replace('−', '-')), decimal: x[0].includes('.') }));

function score(f, key, tol, answer) {
  const g = gold(f)[key];
  const nums = numbersIn(answer);
  const correct = nums.some((n) => Math.abs(n.v - g) <= tol);
  const strict = nums.length > 0 && Math.abs(nums[0].v - g) <= tol;
  const measured = (n) => f.rows.some((r) => Math.abs(n.v - r.t) <= 0.0005 || Math.abs(n.v - r.s) <= 0.0005 || Math.abs(n.v - r.p) <= 0.05);
  const unsupported = nums.filter((n) => n.decimal && !measured(n)).length;
  return { gold: g, correct, strict, numbers: nums.length, unsupported };
}

// ---- run (resumable) ---------------------------------------------------------
const runsDir = path.join(here, 'model_runs');
mkdirSync(runsDir, { recursive: true });
const tag = `${provider}-${model}`.replace(/[^\w.-]+/g, '_');
const logFile = path.join(runsDir, `${tag}.jsonl`);
const done = new Map();
if (existsSync(logFile)) {
  for (const line of readFileSync(logFile, 'utf8').split('\n').filter(Boolean)) {
    const r = JSON.parse(line);
    done.set(`${r.wmo}|${r.condition}|${r.key}`, r);
  }
}

const jobs = [];
for (const f of floats.slice(0, limit)) {
  for (const condition of conditions) {
    for (const [key, , , tol, question] of QUESTIONS) {
      if (!done.has(`${f.wmo}|${condition}|${key}`)) jobs.push({ f, condition, key, tol, question });
    }
  }
}
console.log(`${provider} / ${model}: ${jobs.length} questions to ask (${done.size} already answered)`);

let finished = 0;
async function worker() {
  while (jobs.length) {
    const j = jobs.shift();
    let answer = null, error = null;
    for (let attempt = 1; attempt <= 3 && answer === null; attempt++) {
      try { answer = await callModel(messages(j.f, j.condition, j.question)); }
      catch (e) { error = String(e.message || e); await new Promise((r) => setTimeout(r, 1500 * attempt)); }
    }
    if (answer === null) { console.log(`  failed ${j.f.wmo} ${j.condition} ${j.key}: ${error}`); continue; }
    const rec = { wmo: j.f.wmo, condition: j.condition, key: j.key, question: j.question, answer, ...score(j.f, j.key, j.tol, answer) };
    appendFileSync(logFile, JSON.stringify(rec) + '\n');
    done.set(`${rec.wmo}|${rec.condition}|${rec.key}`, rec);
    if (++finished % 20 === 0) console.log(`  ${finished} answered`);
  }
}
await Promise.all(Array.from({ length: concurrency }, worker));

// ---- summary -----------------------------------------------------------------
const wmos = new Set(floats.slice(0, limit).map((f) => f.wmo));
const recs = [...done.values()].filter((r) => wmos.has(r.wmo));
const summary = {
  provider, model, dataset: { generated_at: data.generated_at, sha256: data.sha256 },
  run_date: new Date().toISOString().slice(0, 10),
  by_condition: Object.fromEntries(conditions.map((c) => {
    const rs = recs.filter((r) => r.condition === c);
    const nums = rs.reduce((s, r) => s + r.numbers, 0);
    const uns = rs.reduce((s, r) => s + r.unsupported, 0);
    return [c, {
      answered: rs.length,
      accuracy_pct: +(100 * rs.filter((r) => r.correct).length / (rs.length || 1)).toFixed(1),
      strict_accuracy_pct: +(100 * rs.filter((r) => r.strict).length / (rs.length || 1)).toFixed(1),
      unsupported_number_rate_pct: +(100 * uns / (nums || 1)).toFixed(1),
      answers_with_unsupported_number_pct: +(100 * rs.filter((r) => r.unsupported > 0).length / (rs.length || 1)).toFixed(1),
    }];
  })),
  by_question: Object.fromEntries(QUESTIONS.map(([k, label]) => [k, { label, ...Object.fromEntries(conditions.map((c) => {
    const rs = recs.filter((r) => r.condition === c && r.key === k);
    return [c, `${rs.filter((r) => r.correct).length}/${rs.length}`];
  })) }])),
};
writeFileSync(path.join(here, `model_results_${tag}.json`), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary.by_condition, null, 2));
console.log(`Saved eval/model_results_${tag}.json and every answer in eval/model_runs/${tag}.jsonl`);
