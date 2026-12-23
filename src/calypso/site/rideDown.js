import { FLOAT } from './shells.js';
import { dayText } from './times.js';
import {
  valueAt, mixedLayerDepth, thermocline, firstBelow, salinityMinimum, lightZone,
} from './profileFeatures.js';

// "Ride it down": a small window that sinks through the selected float's
// real profile, surface to its deepest reading. Every number shown is
// that float's own reading, or a straight line between its two nearest
// readings. The landmarks under the chart are found in the same profile
// (see profileFeatures.js for the rules and where they come from).
//
// Pressure in dbar is shown as metres: 1 dbar is about 1 m of seawater.

const r0 = (n) => Math.round(n).toLocaleString('en-US');
const r1 = (n) => n.toFixed(1).replace('-', '−');

export function landmarks(f) {
  const prof = f.depthProfile;
  const maxP = f.maxDepthDbar;
  const sst = prof[0].temperatureC;
  const out = [{ p: 0, name: 'Surface', value: `${r1(sst)} °C`, note: 'The only layer a satellite can see. Everything below this, only the float measured.' }];

  const mld = mixedLayerDepth(prof);
  if (mld != null && mld < maxP - 20) {
    out.push({ p: mld, name: 'Mixed layer ends', value: `${r0(mld)} m`, note: 'Wind and waves stir everything above it to about the same temperature.' });
  }
  const tc = thermocline(prof);
  if (tc) {
    out.push({ p: tc.p, name: 'Thermocline', value: `${r0(tc.p)} m`, note: `The temperature drops fastest at this depth, about ${r1(tc.perHundred)} °C every 100 m.` });
  }
  const twist = prof.find((r) => r.temperatureC > sst + 0.5);
  if (twist && twist.pressureDbar < maxP - 50) {
    out.push({ p: twist.pressureDbar, name: 'Getting warmer', value: `${r0(twist.pressureDbar)} m`, note: 'Warmer than the surface, and staying underneath anyway, because it’s saltier and so heavier.' });
  }
  const fridge = firstBelow(prof, 'temperatureC', 4);
  if (typeof fridge === 'number') {
    out.push({ p: fridge, name: 'Colder than a fridge', value: `${r0(fridge)} m`, note: 'The water drops below 4 °C at this depth.' });
  }
  const smin = salinityMinimum(prof);
  if (smin && smin.p > 60 && smin.p < maxP - 60) {
    out.push({ p: smin.p, name: 'Least salty water', value: `${r0(smin.p)} m`, note: `${smin.s.toFixed(2)} on the practical salinity scale, the freshest reading in this profile.` });
  }
  out.push({ p: maxP, name: 'Deepest reading', value: `${r0(maxP)} m`, note: `${r1(prof[prof.length - 1].temperatureC)} °C. It recorded everything above on its way back up.` });
  return out.sort((a, b) => a.p - b.p);
}

let dialog = null;

function ensureDialog() {
  if (dialog) return dialog;
  dialog = document.createElement('dialog');
  dialog.className = 'oa-ride';
  dialog.setAttribute('aria-label', 'Ride a float down');
  document.body.appendChild(dialog);
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  return dialog;
}

export const closeRideDown = () => dialog?.close();

export function openRideDown(f) {
  if (!f || f.depthProfile.length < 3) return;
  const d = ensureDialog();
  const prof = f.depthProfile;
  const maxP = f.maxDepthDbar;
  const marks = landmarks(f);

  const CW = 260, CH = 380, L = 36, R = 10, T = 10, B = 22;
  const temps = prof.map((r) => r.temperatureC);
  let tMin = Math.floor(Math.min(...temps));
  let tMax = Math.ceil(Math.max(...temps));
  while (tMax - tMin < 8) { tMax++; if (tMax - tMin < 8) tMin--; } // as wide as the dive picture's
  const x = (t) => L + ((t - tMin) / (tMax - tMin || 1)) * (CW - L - R);
  const y = (p) => T + (p / maxP) * (CH - T - B);
  const pts = prof.map((r) => `${x(r.temperatureC).toFixed(1)},${y(r.pressureDbar).toFixed(1)}`).join(' ');

  d.innerHTML = `
    <div class="oa-ride-head">
      <span class="oa-ride-title">Riding float ${f.wmo} down</span>
      <button type="button" class="oa-panel-close oa-ride-close" aria-label="Close">×</button>
    </div>
    <div class="oa-ride-body">
      <div class="oa-ride-read">
        <p class="oa-ride-zone"></p>
        <p class="oa-ride-depth"><span data-k="p">0</span> <small>m</small></p>
        <dl class="oa-ride-vals">
          <div><dt>Temperature</dt><dd><span data-k="t"></span> °C</dd></div>
          <div><dt>Salinity</dt><dd><span data-k="s"></span></dd></div>
        </dl>
        <p class="oa-ride-note" aria-live="polite"></p>
      </div>
      <svg class="oa-ride-chart" viewBox="0 0 ${CW} ${CH}" role="img" aria-label="Temperature against depth for float ${f.wmo}">
        <defs>
          <linearGradient id="oa-ride-sea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#cfe6ea" />
            <stop offset="0.3" stop-color="#7fb5c0" />
            <stop offset="1" stop-color="#1f5366" />
          </linearGradient>
          <clipPath id="oa-ride-clip"><rect x="0" y="0" width="${CW}" height="0" /></clipPath>
        </defs>
        <rect x="${L}" y="${T}" width="${CW - L - R}" height="${CH - T - B}" rx="3" fill="url(#oa-ride-sea)" />
        ${marks.filter((m) => m.p > 0 && m.p < maxP).map((m) => `<line class="oa-ride-mark" x1="${L}" x2="${CW - R}" y1="${y(m.p).toFixed(1)}" y2="${y(m.p).toFixed(1)}" />`).join('')}
        <polyline class="oa-ride-ghost" points="${pts}" />
        <polyline class="oa-ride-line" points="${pts}" clip-path="url(#oa-ride-clip)" />
        <line class="oa-ride-now" x1="${L}" x2="${CW - R}" />
        <g class="oa-ride-float">${FLOAT}</g>
        <text class="oa-ride-axis" x="${L - 5}" y="${T + 8}" text-anchor="end">0</text>
        <text class="oa-ride-axis" x="${L - 5}" y="${CH - B}" text-anchor="end">${r0(maxP)}</text>
        <text class="oa-ride-axis" x="${L}" y="${CH - 6}">${r0(tMin).replace('-', '−')} °C</text>
        <text class="oa-ride-axis" x="${CW - R}" y="${CH - 6}" text-anchor="end">${r0(tMax).replace('-', '−')} °C</text>
      </svg>
    </div>
    <div class="oa-ride-controls">
      <button type="button" class="oa-pill oa-ride-play">Pause</button>
      <input type="range" class="oa-ride-range oa-drift-range" min="0" max="${Math.round(maxP)}" step="1" value="0" aria-label="Depth in metres" />
    </div>
    <ol class="oa-ride-marks">
      ${marks.map((m) => `<li><button type="button" data-p="${m.p}"><span>${m.name}</span><b>${m.value}</b></button></li>`).join('')}
    </ol>
    <p class="oa-ride-foot">Every number here is one of float ${f.wmo}’s ${prof.length} readings from ${dayText(f.time)}, or a straight line between two of them. Depth is pressure in decibars, about a metre each. Mixed layer: first depth 0.2 °C off the 10 m value (de Boyer Montégut et al., 2004).</p>`;

  const out = (k) => d.querySelector(`[data-k="${k}"]`);
  const zone = d.querySelector('.oa-ride-zone');
  const note = d.querySelector('.oa-ride-note');
  const clip = d.querySelector('#oa-ride-clip rect');
  const now = d.querySelector('.oa-ride-now');
  const float = d.querySelector('.oa-ride-float');
  const range = d.querySelector('.oa-ride-range');
  const playBtn = d.querySelector('.oa-ride-play');
  const markBtns = [...d.querySelectorAll('.oa-ride-marks button')];

  let p = 0;
  let lastMark = null;
  function show(depth) {
    p = Math.max(0, Math.min(maxP, depth));
    const t = valueAt(prof, 'temperatureC', p);
    const s = valueAt(prof, 'salinityPsu', p);
    out('p').textContent = r0(p);
    out('t').textContent = r1(t);
    out('s').textContent = s.toFixed(2);
    zone.textContent = lightZone(p);
    const yy = y(p).toFixed(1);
    clip.setAttribute('height', yy);
    now.setAttribute('y1', yy);
    now.setAttribute('y2', yy);
    float.setAttribute('transform', `translate(${x(t).toFixed(1)} ${yy}) scale(1.3) translate(-12 -12)`);
    range.value = String(Math.round(p));
    const mark = [...marks].reverse().find((m) => m.p <= p + 0.5) || marks[0];
    markBtns.forEach((b) => b.classList.toggle('is-passed', Number(b.dataset.p) <= p + 0.5));
    if (mark !== lastMark) {
      lastMark = mark;
      // It stays until the next one, so it says which depth it means.
      note.textContent = mark.p > 0 ? `${mark.name}, ${r0(mark.p)} m. ${mark.note}` : mark.note;
      note.classList.remove('is-in');
      void note.offsetWidth;
      note.classList.add('is-in');
    }
  }

  // Sinks on its own, about 14 seconds to the bottom; any touch takes over.
  let raf = 0;
  let last = 0;
  const SPEED = maxP / 14;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const step = (ts) => {
    if (last) show(p + ((ts - last) / 1000) * SPEED);
    last = ts;
    if (p >= maxP) { stop(); playBtn.textContent = 'Again'; return; }
    raf = requestAnimationFrame(step);
  };
  function start() { cancelAnimationFrame(raf); last = 0; playBtn.textContent = 'Pause'; raf = requestAnimationFrame(step); }
  function stop() { cancelAnimationFrame(raf); raf = 0; playBtn.textContent = 'Ride'; }

  playBtn.addEventListener('click', () => {
    if (raf) { stop(); return; }
    if (p >= maxP) show(0);
    start();
  });
  range.addEventListener('input', () => { stop(); show(Number(range.value)); });
  markBtns.forEach((b) => b.addEventListener('click', () => { stop(); show(Number(b.dataset.p)); }));
  d.querySelector('.oa-ride-close').addEventListener('click', () => d.close());
  d.addEventListener('close', stop, { once: true });

  show(0);
  if (d.open) d.close();
  d.showModal();
  if (reduce) stop(); else start();
}
