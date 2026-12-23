import { pngUrl } from './png.js';

// The seven graphs of a float's whole life: each of temperature, salinity and
// density as a section (depth down, time across) and as every dive on top of
// the others, then temperature against salinity. Same graphs as Euro-Argo's
// fleet monitoring site, from the same files, but in ColorBrewer's scales
// (Brewer & Harrower, colorbrewer2.org) instead of a rainbow, which invents
// edges and can't be read by the colour-blind.
//
// A drawing is { title, caption, w, h, items } in plain shapes, so toSvg()
// here and toPdf() in pdf.js put the same picture on the page and on paper.
// Items: { lines: [[x, y, x, y, …]], fill?, stroke?, width?, box? },
// { text, x, y, size, anchor?, turn? } and { image, at: [x0, y0, x1, y1] }
// (see png.js). `box` cuts the lines off at the axes.

const INK = '#143f42';
const SCALES = {
  // RdYlBu, turned round: blue is cold, red is warm.
  t: ['#313695', '#4575b4', '#74add1', '#abd9e9', '#e0f3f8', '#ffffbf', '#fee090', '#fdae61', '#f46d43', '#d73027', '#a50026'],
  // YlGnBu: the darker, the saltier.
  s: ['#ffffd9', '#edf8b1', '#c7e9b4', '#7fcdbb', '#41b6c4', '#1d91c0', '#225ea8', '#253494'],
  // PuBuGn: the darker, the heavier.
  d: ['#fff7fb', '#ece2f0', '#d0d1e6', '#a6bddb', '#67a9cf', '#3690c0', '#02818a', '#016c59'],
  // Blues, without the palest, which can't be seen on white.
  dive: ['#9ecae1', '#6baed6', '#4292c6', '#2171b5', '#08519c', '#08306b'],
};
const EMPTY = '#eceeed'; // no good readings
const NEWEST = '#e66a54'; // the newest dive, on top of the others
const NAMES = {
  t: { name: 'Temperature', axis: 'temperature (°C)', unit: '°C', edge: 1 },
  s: { name: 'Salinity', axis: 'practical salinity (psu)', unit: 'psu', edge: 1 },
  d: { name: 'Density', axis: 'potential density anomaly (kg/m³)', unit: 'kg/m³', edge: 5 },
};
const COLUMNS = 320; // of a section's grid
const FILL = 4; // dives this many usual waits apart are still joined
const GAP = 1500; // 150 dbar: wider gaps between readings are left blank
const SHADES = 64;
// One frame for all graphs, so they line up across a row.
const frameBox = ({ tall = H }) => [62, 34, W - 78, tall - 42];

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round = (v) => Math.round(v * 10) / 10;

export function colour(scale, f) {
  const stops = SCALES[scale];
  const x = clamp(f, 0, 1) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const part = (hex, k) => parseInt(hex.slice(1 + k * 2, 3 + k * 2), 16);
  return `#${[0, 1, 2].map((k) => Math.round(part(stops[i], k) + (x - i) * (part(stops[i + 1], k) - part(stops[i], k))).toString(16).padStart(2, '0')).join('')}`;
}

const shades = (scale) => Array.from({ length: SHADES }, (_, i) => colour(scale, (i + 0.5) / SHADES));

// Round numbers between a and b, about n of them.
export function ticks(a, b, n) {
  const raw = (b - a) / n;
  if (!(raw > 0)) return [a];
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * p >= raw * 0.999) * p;
  const out = [];
  for (let i = Math.ceil(a / step - 1e-9); i * step <= b + step * 1e-9; i++) out.push(Number((i * step).toFixed(6)));
  return out;
}
const label = (v) => v.toLocaleString('en-US', { maximumFractionDigits: 3 });
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

// Leaves out points that a straight line already passes through, to within
// 0.15 of a unit (Douglas and Peucker), so the drawing stays light.
export function simplify(pts, tol = 0.15) {
  const n = pts.length / 2;
  if (n < 3) return pts;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const todo = [[0, n - 1]];
  while (todo.length) {
    const [a, b] = todo.pop();
    const [ax, ay] = [pts[a * 2], pts[a * 2 + 1]];
    const [dx, dy] = [pts[b * 2] - ax, pts[b * 2 + 1] - ay];
    const len2 = dx * dx + dy * dy;
    let far = tol * tol;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = [pts[i * 2] - ax, pts[i * 2 + 1] - ay];
      const f = len2 ? clamp((px * dx + py * dy) / len2, 0, 1) : 0;
      const d = (px - f * dx) ** 2 + (py - f * dy) ** 2;
      if (d > far) { far = d; at = i; }
    }
    if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i >> 1]);
}

const W = 460;
const H = 340;
const rect = (x0, y0, x1, y1) => [x0, y0, x1, y0, x1, y1, x0, y1];
const text = (t, x, y, more) => ({ text: t, x, y, size: 11, ...more });

// The frame, its ticks and its axis names. `x` and `y` are { to: value → unit, at: [[value, text]], name }.
function frame(box, x, y) {
  const [x0, y0, x1, y1] = box;
  return [
    { lines: [rect(...box)], stroke: INK, width: 0.8, close: true },
    { lines: [...x.at.map(([v]) => [x.to(v), y1, x.to(v), y1 + 4]), ...y.at.map(([v]) => [x0 - 4, y.to(v), x0, y.to(v)])], stroke: INK, width: 0.8 },
    ...x.at.map(([v, t]) => text(t, x.to(v), y1 + 16, { anchor: 'middle' })),
    ...y.at.map(([v, t]) => text(t, x0 - 7, y.to(v) + 4, { anchor: 'end' })),
    text(x.name, (x0 + x1) / 2, y1 + 33, { anchor: 'middle' }),
    text(y.name, 13, (y0 + y1) / 2, { anchor: 'middle', turn: true }),
  ];
}

// The colour bar on the right. With `open`, its ends are points: values
// beyond them take the end colour.
function bar(box, scale, lo, hi, name, open, marks = []) {
  const x = box[2] + 14;
  const [top, end] = open ? [box[1] + 12, box[3] - 12] : [box[1], box[3]];
  const y = (v) => end - ((v - lo) / (hi - lo || 1)) * (end - top);
  const pixels = Uint8Array.from({ length: SHADES }, (_, i) => SHADES - 1 - i);
  const items = [{ image: { w: 1, h: SHADES, pixels, colours: shades(scale) }, at: [x, top, x + 11, end] }];
  const edge = open ? [x, top, x + 5.5, top - 10, x + 11, top, x + 11, end, x + 5.5, end + 10, x, end] : rect(x, top, x + 11, end);
  if (open) {
    items.push({ lines: [[x, top, x + 5.5, top - 10, x + 11, top]], fill: colour(scale, 1) });
    items.push({ lines: [[x, end, x + 5.5, end + 10, x + 11, end]], fill: colour(scale, 0) });
  }
  items.push({ lines: [edge], stroke: INK, width: 0.6, close: true });
  if (marks.length) items.push({ lines: marks.map((v) => [x, y(v), x + 11, y(v)]), stroke: '#000000', width: 0.6 });
  for (const v of ticks(lo, hi, 6)) items.push(text(label(v), x + 15, y(v) + 4));
  items.push(text(name, W - 4, (box[1] + box[3]) / 2, { anchor: 'middle', turn: true }));
  return items;
}

// Down to the depth that half of the dives reached: a few always stop short or
// go a little deeper.
const pressureAxis = (box, dives) => {
  const ends = dives.map((d) => d.p.at(-1)).sort((a, b) => a - b);
  const max = Math.floor(ends[ends.length >> 1] / 100) * 100 || ends.at(-1); // whole 10 dbar, in tenths
  return {
    max,
    to: (p) => box[1] + (p / max) * (box[3] - box[1]),
    at: ticks(0, max / 10, 5).map((v) => [v * 10, label(v)]),
    name: 'pressure (dbar)',
  };
};
const valueAxis = (box, r, name) => {
  const pad = (r.to - r.from) * 0.03 || 10;
  const [a, b] = [r.from - pad, r.to + pad];
  return {
    to: (v) => box[0] + ((v - a) / (b - a)) * (box[2] - box[0]),
    at: ticks(a / 1000, b / 1000, 5).map((v) => [v * 1000, label(v)]),
    name,
  };
};

// Says how many readings the axis leaves out, and how far out they are.
function offAxis(r) {
  if (!r.off) return '';
  const ends = [r.min < r.from && `lowest ${label(r.min / 1000)}`, r.max > r.to && `highest ${label(r.max / 1000)}`].filter(Boolean);
  return ` ${r.off} of ${r.n.toLocaleString('en-US')} readings ${r.off === 1 ? 'is' : 'are'} off this scale (${ends.join(', ')}); Argo flagged ${r.off === 1 ? 'it' : 'them'} good.`;
}

// Every dive as one line, coloured from the first to the last. `xy(dive, i)`
// gives a point, or null where the line has to break.
function everyDive(dives, xy, box) {
  const [first, last] = [0, dives.length - 1];
  return dives.map((d, n) => {
    const lines = [];
    let line = [];
    let before = null;
    for (let i = 0; i < d.p.length; i++) {
      const at = xy(d, i);
      if (!at) continue;
      if (before !== null && d.p[i] - before > GAP) { lines.push(line); line = []; }
      line.push(...at);
      before = d.p[i];
    }
    lines.push(line);
    const newest = n === last;
    return { lines: lines.filter((l) => l.length > 3).map((l) => simplify(l).map(round)), stroke: newest ? NEWEST : colour('dive', (n - first) / (last - first || 1)), width: newest ? 1.6 : 0.7, box };
  }).filter((x) => x.lines.length);
}

// Along one dive, the value at each step of depth: a straight line between
// the readings above and below, or null outside them and across a gap.
export function atDepths(dive, key, step, rows) {
  const v = dive[key];
  const idx = v.map((x, i) => (x === null ? -1 : i)).filter((i) => i >= 0);
  const out = new Array(rows).fill(null);
  let k = 0;
  for (let r = 0; r < rows; r++) {
    const p = (r + 0.5) * step;
    while (k < idx.length && dive.p[idx[k]] < p) k++;
    if (k === idx.length) break;
    const b = idx[k];
    if (k === 0) { if (dive.p[b] - p <= step / 2) out[r] = v[b]; continue; }
    const a = idx[k - 1];
    const gap = dive.p[b] - dive.p[a];
    if (gap <= GAP) out[r] = v[a] + ((p - dive.p[a]) / gap) * (v[b] - v[a]);
  }
  return out;
}

// Lines of equal value through a grid (marching squares): cols[i][r] at xs[i], ys[r].
export function contour(cols, xs, ys, level, joined = () => true) {
  const out = [];
  for (let i = 0; i + 1 < cols.length; i++) {
    if (!joined(i)) continue;
    for (let r = 0; r + 1 < ys.length; r++) {
      const c = [cols[i][r], cols[i + 1][r], cols[i + 1][r + 1], cols[i][r + 1]];
      if (c.some((v) => v === null)) continue;
      const P = [[xs[i], ys[r]], [xs[i + 1], ys[r]], [xs[i + 1], ys[r + 1]], [xs[i], ys[r + 1]]];
      const cut = [];
      for (let e = 0; e < 4; e++) {
        const [a, b] = [c[e], c[(e + 1) % 4]];
        if (a < level === b < level) continue;
        const f = (level - a) / (b - a);
        const [p, q] = [P[e], P[(e + 1) % 4]];
        cut.push([p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1])]);
      }
      // Four cuts is a saddle: the middle value says which corners belong together.
      if (cut.length === 4 && (c[0] + c[1] + c[2] + c[3]) / 4 < level === c[0] < level) cut.push(cut.shift());
      for (let k = 0; k + 1 < cut.length; k += 2) out.push([...cut[k], ...cut[k + 1]].map(round));
    }
  }
  return out;
}

const monthOf = (t) => `${t.slice(5, 7)}-${t.slice(0, 4)}`;

function section(life, key) {
  const { dives } = life;
  const r = life[key];
  const { name, axis, unit, edge } = NAMES[key];
  const box = frameBox(life);
  const y = pressureAxis(box, dives);
  const times = dives.map((d) => Date.parse(d.time));
  const waits = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
  const usual = waits[waits.length >> 1] || 864e6;
  const [t0, t1] = [times[0] - usual / 2, times.at(-1) + usual / 2];
  const x = (t) => box[0] + ((t - t0) / (t1 - t0)) * (box[2] - box[0]);

  // A grid of equal steps in time and depth. Between readings, and between
  // dives up to FILL usual waits apart, the value goes in a straight line;
  // longer silences stay empty.
  const rows = 240;
  const step = y.max / rows; // tenths of a dbar per row
  const known = dives.map((d) => atDepths(d, key, step, rows));
  const grid = Array.from({ length: COLUMNS }, () => new Array(rows).fill(null));
  for (let k = 0; k < rows; k++) {
    const at = times.map((_, i) => i).filter((i) => known[i][k] !== null);
    let n = 0;
    for (let c = 0; c < COLUMNS; c++) {
      const t = t0 + ((c + 0.5) / COLUMNS) * (t1 - t0);
      while (n < at.length && times[at[n]] < t) n++;
      const [a, b] = [at[n - 1], at[n]];
      if (a !== undefined && b !== undefined && times[b] - times[a] <= usual * FILL) {
        const f = (t - times[a]) / (times[b] - times[a] || 1);
        grid[c][k] = known[a][k] + f * (known[b][k] - known[a][k]);
      } else if (a !== undefined && t - times[a] <= usual / 2) grid[c][k] = known[a][k];
      else if (b !== undefined && times[b] - t <= usual / 2) grid[c][k] = known[b][k];
    }
  }
  const pixels = new Uint8Array(COLUMNS * rows);
  let empty = false;
  grid.forEach((col, c) => col.forEach((v, k) => {
    if (v === null) empty = true;
    pixels[k * COLUMNS + c] = v === null ? SHADES : clamp(Math.floor(((v - r.low) / (r.high - r.low || 1)) * SHADES), 0, SHADES - 1);
  }));
  const items = [{ image: { w: COLUMNS, h: rows, pixels, colours: [...shades(key), EMPTY] }, at: box }];

  const levels = ticks(r.low / 1000, r.high / 1000, 4).filter((v) => v * 1000 > r.low && v * 1000 < r.high);
  const xs = times.map(x);
  // Every fourth step is enough for smooth lines.
  const some = (list) => list.filter((_, i) => i % 4 === 2);
  const lines = levels.flatMap((v) => contour(
    some(grid).map(some),
    some(grid.map((_, c) => box[0] + ((c + 0.5) / COLUMNS) * (box[2] - box[0]))),
    some(Array.from({ length: rows }, (_, k) => y.to((k + 0.5) * step))),
    v * 1000,
  ));
  items.push({ lines, stroke: '#000000', width: 0.6, box });
  const joined = (i) => times[i + 1] - times[i] <= usual * FILL;

  let mixed = empty ? ' Grey: no good readings.' : '';
  if (key === 'd') {
    const lost = dives.filter((d) => d.s.some((v) => v !== null) && d.d.every((v) => v === null)).length;
    if (lost && empty) mixed = ` Grey: no good readings, or no density, for ${lost} ${lost === 1 ? 'dive' : 'dives'} with no measured position, often under sea ice: density depends on the place too.`;
    const lines = [];
    let line = [];
    dives.forEach((d, i) => {
      if (d.mixed === null || (i && !joined(i - 1))) { lines.push(line); line = []; }
      if (d.mixed !== null) line.push(round(xs[i]), round(y.to(d.mixed * 10)));
    });
    lines.push(line);
    const drawn = lines.filter((l) => l.length > 3);
    const depths = dives.map((d) => d.mixed).filter((v) => v !== null);
    if (drawn.length) {
      items.push({ lines: drawn, stroke: '#d6336c', width: 1.4, box });
      mixed += ` Pink line: the bottom of the mixed layer, the water that wind and cold keep stirred (from ${label(Math.min(...depths))} to ${label(Math.max(...depths))} dbar deep here).`;
    }
  }

  // Up to six dives, spread evenly in time: number on top, month below.
  const at = [...new Set([0, 1, 2, 3, 4, 5].map((k) => {
    const t = times[0] + (k / 5) * (times.at(-1) - times[0]);
    return times.reduce((best, v, i) => (Math.abs(v - t) < Math.abs(times[best] - t) ? i : best), 0);
  }))].filter((i, k, all) => !k || xs[i] - xs[all[k - 1]] > 48);
  items.push(...frame(box, { to: x, at: at.map((i) => [times[i], monthOf(dives[i].time)]), name: 'month' }, y));
  items.push({ lines: at.map((i) => [xs[i], box[1] - 4, xs[i], box[1]]), stroke: INK, width: 0.8 });
  for (const i of at) items.push(text(String(dives[i].cycle), xs[i], box[1] - 8, { anchor: 'middle' }));
  items.push(text('dive', box[0] - 7, box[1] - 8, { anchor: 'end' }));
  items.push(...bar(box, key, r.low / 1000, r.high / 1000, axis, true, levels));
  return {
    title: `${name} through time`,
    caption: `Black lines: ${list(levels.map(label))} ${unit}. Colours run from the ${edge === 1 ? '1st to the 99th' : '5th to the 95th'} percentile; all readings lie between ${label(r.min / 1000)} and ${label(r.max / 1000)}.${mixed}`,
    w: W, h: life.tall ?? H, items,
  };
}

const diveBar = (box, dives) => (dives.length > 1 ? bar(box, 'dive', dives[0].cycle, dives.at(-1).cycle, 'dive number', false) : []);

function overlaid(life, key) {
  const { dives } = life;
  const { name, axis } = NAMES[key];
  const box = frameBox(life);
  const x = valueAxis(box, life[key], axis);
  const y = pressureAxis(box, dives);
  return {
    title: `${name}, every dive`,
    caption: `One line per dive, from light (first) to dark (latest). Coral: the last one.${offAxis(life[key])}`,
    w: W, h: life.tall ?? H,
    items: [...everyDive(dives, (d, i) => (d[key][i] === null ? null : [x.to(d[key][i]), y.to(d.p[i])]), box), ...frame(box, x, y), ...diveBar(box, dives)],
  };
}

function temperatureSalinity(life) {
  const { dives, s, t } = life;
  const box = frameBox(life);
  const x = valueAxis(box, s, NAMES.s.axis);
  const up = valueAxis([box[3], 0, box[1], 0], t, NAMES.t.axis); // warm at the top
  // Water of equal density, as on every oceanographer's version of this graph.
  const items = [];
  let equal = '';
  if (life.water) {
    const { salt, warmth, density } = life.water;
    const all = density.flat();
    const levels = ticks(Math.min(...all), Math.max(...all), 7);
    items.push({ lines: levels.flatMap((v) => contour(density, salt.map((v2) => x.to(v2 * 1000)), warmth.map((v2) => up.to(v2 * 1000)), v)), stroke: '#b4bfbd', width: 0.7, box });
    equal = ` Grey lines: equal density at the surface, one for every ${label(levels[1] - levels[0])} kg/m³, heavier towards the lower right.`;
  }
  return {
    title: 'Temperature and salinity',
    caption: `Each kind of seawater has its own place on this graph. One line per dive, from light (first) to dark (latest). Coral: the last one.${equal}${offAxis(s)}`,
    w: W, h: life.tall ?? H,
    items: [...items, ...everyDive(dives, (d, i) => (d.s[i] === null ? null : [x.to(d.s[i]), up.to(d.t[i])]), box), ...frame(box, x, up), ...diveBar(box, dives)],
  };
}

// Where the float came up: for the report (the page has the drift replay). The
// same number of km across and down. Null without two good positions.
export function trackChart(life) {
  const { dives } = life;
  const at = dives.filter((d) => d.lat !== null && d.lon !== null);
  if (at.length < 2) return null;
  // Longitudes run on past 180°, so a track across it stays in one piece.
  let turn = 0;
  const lons = at.map((d, i) => {
    const step = i ? d.lon - at[i - 1].lon : 0;
    if (step > 180) turn -= 360;
    if (step < -180) turn += 360;
    return d.lon + turn;
  });
  const lats = at.map((d) => d.lat);
  const mid = (v) => (Math.min(...v) + Math.max(...v)) / 2;
  const wide = (v) => Math.max(...v) - Math.min(...v);
  const box = frameBox(life);
  const [w, h] = [box[2] - box[0], box[3] - box[1]];
  const squeeze = Math.max(0.05, Math.cos((mid(lats) * Math.PI) / 180));
  const perDegree = Math.min(h / Math.max(wide(lats) * 1.15, 0.2), w / (Math.max(wide(lons) * 1.15, 0.2) * squeeze));
  const x = (v) => (box[0] + box[2]) / 2 + (v - mid(lons)) * squeeze * perDegree;
  const y = (v) => (box[1] + box[3]) / 2 - (v - mid(lats)) * perDegree;
  const [halfX, halfY] = [w / 2 / squeeze / perDegree, h / 2 / perDegree];
  const side = (v, plus, minus) => `${label(Math.abs(v))}°${v ? ` ${v < 0 ? minus : plus}` : ''}`;
  const turned = (v) => ((((v + 180) % 360) + 360) % 360) - 180;
  const dot = (i, r) => Array.from({ length: 12 }, (_, k) => [x(lons[i]) + r * Math.cos((k * Math.PI) / 6), y(lats[i]) + r * Math.sin((k * Math.PI) / 6)]).flat().map(round);
  const last = at.length - 1;
  return {
    title: 'Where it came up',
    caption: 'One dot per dive, from light (first) to dark (latest). Coral: the last one. The lines between them are straight; the path below the surface is not measured.',
    w: W, h: life.tall ?? H,
    items: [
      { lines: [at.flatMap((_, i) => [round(x(lons[i])), round(y(lats[i]))])], stroke: '#b4bfbd', width: 0.7, box },
      ...at.map((_, i) => ({ lines: [dot(i, i === last ? 4 : 2.4)], fill: i === last ? NEWEST : colour('dive', i / last), box })),
      ...frame(
        box,
        { to: x, at: ticks(mid(lons) - halfX, mid(lons) + halfX, 4).map((v) => [v, side(turned(v), 'E', 'W')]), name: 'longitude' },
        { to: y, at: ticks(Math.max(-90, mid(lats) - halfY), Math.min(90, mid(lats) + halfY), 5).map((v) => [v, side(v, 'N', 'S')]), name: 'latitude' },
      ),
      ...diveBar(box, dives),
    ],
  };
}

// All the graphs this float has the readings for, in pairs: through time, and
// every dive. Temperature against salinity comes last.
export function lifeCharts(life) {
  const has = ['t', 's', 'd'].filter((k) => life[k]);
  return [...has.flatMap((k) => [section(life, k), overlaid(life, k)]), ...(life.s ? [temperatureSalinity(life)] : [])];
}

const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
let clips = 0;

// With `whole`, a picture that stands on its own: white ground, a title on top
// and the credit below.
export function toSvg({ title, caption, w, h, items }, whole) {
  const id = `oa-cut-${++clips}`;
  const box = items.find((i) => i.box)?.box;
  const path = (i) => i.lines.map((l) => {
    let d = `M${l[0]} ${l[1]}`;
    for (let k = 2; k < l.length; k += 2) d += `L${l[k]} ${l[k + 1]}`;
    return i.fill || i.close ? `${d}Z` : d;
  }).join('');
  const body = items.map((i) => (i.image
    ? `<image href="${pngUrl(i.image)}" x="${i.at[0]}" y="${i.at[1]}" width="${i.at[2] - i.at[0]}" height="${i.at[3] - i.at[1]}" preserveAspectRatio="none"/>`
    : i.lines
    ? `<path d="${path(i)}" fill="${i.fill ?? 'none'}"${i.stroke ? ` stroke="${i.stroke}" stroke-width="${i.width}" stroke-linejoin="round"` : ''}${i.box ? ` clip-path="url(#${id})"` : ''}/>`
    : `<text ${i.turn ? `transform="translate(${round(i.x)} ${round(i.y)}) rotate(-90)"` : `x="${round(i.x)}" y="${round(i.y)}"`} font-size="${i.size}"${i.anchor ? ` text-anchor="${i.anchor}"` : ''}>${esc(i.text)}</text>`)).join('');
  const [over, under] = whole ? [30, 20] : [0, 0];
  const [height, width] = [h + over + under, w + (whole ? 12 : 0)];
  const size = whole ? ` width="${width * 2}" height="${height * 2}" font-family="Commissioner, 'Segoe UI', Helvetica, Arial, sans-serif"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${-over} ${width} ${height}"${size} role="img" aria-label="${esc(`${title}. ${caption}`)}" fill="${INK}">${whole ? `<rect y="${-over}" width="${width}" height="${height}" fill="#fff"/><text x="13" y="-11" font-size="14" font-weight="600">${esc(whole.title)}</text><text x="13" y="${h + 11}" font-size="9" opacity="0.7">${esc(whole.credit)}</text>` : ''}${box ? `<clipPath id="${id}"><path d="M${box[0]} ${box[1]}H${box[2]}V${box[3]}H${box[0]}Z"/></clipPath>` : ''}${body}</svg>`;
}
