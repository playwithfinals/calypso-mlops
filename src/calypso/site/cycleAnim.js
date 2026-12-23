import { keep } from './save.js';
import { figureToPng } from './saveFigure.js';
import { valueAt } from './profileFeatures.js';

// Fig. 1, the ten day cycle, as a moving diagram. Drawn for this page in
// the visual language of the Argo cycle diagram by Thomas Haessig (same
// palette, numbered callouts, depth axis and profile panel), with two
// differences: the float moves along the path, and the temperature
// and salinity curves on the right draw in as it rises. Like the original,
// the curves are typical shapes, not any one float's data, so no values
// are printed for them. Cycle facts from argo.ucsd.edu/how-do-floats-work.

const W = 2006;
const H = 1108;

// Colors sampled from the original diagram.
const C = {
  text: '#10647c',
  depthText: '#005860',
  dash: '#448ea6',
  num: '#448098',
  shadow: '#7ca0a8',
  boxEdge: '#a0d0dc',
  path: '#f8c03c',
  temp: '#f08000',
  sal: '#ac5c8c',
  green: '#98c018',
  floatBody: '#2b6f88',
  floatEdge: '#004860',
  whale: '#1482a0',
  fish: '#a9bccd',
  fishBack: '#2c5f78',
  ship: '#263655',
};

const Y0 = 215; // 0 m
const Y2 = 1045; // 2,000 m
const depthY = (p) => Y0 + (p / 2000) * (Y2 - Y0);
const depthOf = (y) => Math.max(0, ((y - Y0) / (Y2 - Y0)) * 2000);

const CHART = { x0: 1543, x1: 1955, left: 1575, right: 1925 };

// The float's route, shaped like the original: deploy, down to 1,000 m,
// drift, down to 2,000 m, up to the surface, and down into the next cycle.
const ROUTE =
  'M470,205 C478,300 492,420 508,470 S540,630 640,630 L1060,630 ' +
  'C1098,630 1100,690 1106,780 S1126,1045 1145,1045 ' +
  'C1172,1045 1200,800 1228,560 S1262,207 1275,207 ' +
  'C1292,207 1318,470 1350,570 S1408,630 1440,630';

const CALLOUTS = [
  { n: 1, x: 290, y: 32, w: 310, h: 54, lines: ['Float deployment'], c: 'tl' },
  { n: 2, x: 178, y: 377, w: 272, h: 96, lines: ['Descent to', 'drifting depth'], c: 'tr' },
  { n: 3, x: 695, y: 432, w: 222, h: 96, lines: ['Drifting', 'about 9 days'], c: 'tl' },
  { n: 4, x: 726, y: 795, w: 302, h: 140, lines: ['Descent to', 'profiling depth', '(2,000 m)'], c: 'tr' },
  { n: 5, x: 832, y: 212, w: 394, h: 140, lines: ['Ascent:', 'measuring temperature', 'and salinity'], c: 'tr' },
  { n: 6, x: 932, y: 78, w: 338, h: 54, lines: ['Data transmission'], c: 'tr' },
  { n: 7, x: 1365, y: 225, w: 155, h: 138, lines: ['Starting', 'next', 'cycle'], c: 'tl' },
];

function callout(o) {
  const lh = 40;
  const top = o.y + o.h / 2 - ((o.lines.length - 1) * lh) / 2 + 11;
  const cx = o.c === 'tl' ? o.x : o.x + o.w;
  return `
    <g class="oa-f1-callout" data-step="${o.n}">
      <rect x="${o.x + 5}" y="${o.y + 5}" width="${o.w}" height="${o.h}" rx="9" fill="${C.shadow}" opacity="0.55" />
      <rect class="oa-f1-box" x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="9" fill="#fff" stroke="${C.boxEdge}" stroke-width="2" />
      ${o.lines.map((t, i) => `<text x="${o.x + o.w / 2}" y="${top + i * lh}" text-anchor="middle" class="oa-f1-label">${t}</text>`).join('')}
      <g class="oa-f1-num" transform="translate(${cx} ${o.y})">
        <circle r="23" fill="${C.num}" stroke="#fff" stroke-width="4" />
        <text y="11" text-anchor="middle">${o.n}</text>
      </g>
    </g>`;
}

const fish = (x, y, s, cls) => `
  <g class="oa-f1-fish ${cls}" transform="translate(${x} ${y}) scale(${s})">
    <path d="M-38,0 C-20,-16 18,-16 34,-2 C18,10 -20,14 -38,0 Z" fill="${C.fish}" />
    <path d="M-34,-3 C-18,-15 16,-15 32,-4 C14,-7 -16,-7 -34,-3 Z" fill="${C.fishBack}" />
    <path d="M-36,0 L-58,-14 L-52,0 L-58,14 Z" fill="${C.fishBack}" />
    <path d="M-6,-12 L2,-22 L8,-11 Z M-4,10 L4,18 L8,9 Z" fill="${C.fishBack}" />
    <circle cx="24" cy="-3" r="2.4" fill="#fff" />
  </g>`;

// A sperm whale rising to the right: square head, long body, flukes.
const WHALE =
  'M196,914 C194,884 212,864 252,860 L332,848 C384,840 424,824 452,806 ' +
  'C460,800 466,792 468,782 C472,774 482,774 486,782 C482,790 482,798 486,804 ' +
  'C496,806 508,802 516,794 C516,808 502,820 484,826 C466,838 444,854 414,872 ' +
  'C372,900 322,922 264,934 C222,942 198,936 196,914 Z ' +
  'M302,928 C312,948 334,956 350,950 C338,942 328,932 322,922 Z';

export function wireCycleAnim(host) {
  if (!host) return () => {};
  // Typical shapes, as in the original diagram: temperature warm in a
  // mixed surface layer and falling off with depth; salinity dipping to a
  // minimum around 800 m and recovering below. No units.
  const prof = Array.from({ length: 81 }, (_, i) => {
    const p = i * 25;
    return {
      pressureDbar: p,
      temperatureC: 0.08 + 0.92 * Math.exp(-Math.max(0, p - 60) / 380),
      salinityPsu: 0.22 + 0.5 * Math.exp(-p / 280) + 0.18 / (1 + Math.exp(-(p - 1100) / 220)),
    };
  });

  // Real profile, mapped into the panel. Temperature and salinity each
  // get their own scale across the panel, as in the original.
  let tempPts = '';
  let salPts = '';
  let tx = () => CHART.left;
  let sx = () => CHART.left;
  if (prof.length > 2) {
    const ts = prof.map((r) => r.temperatureC);
    const ss = prof.map((r) => r.salinityPsu);
    const span = (lo, hi) => (v) => CHART.left + ((v - lo) / (hi - lo || 1)) * (CHART.right - CHART.left);
    tx = span(Math.min(...ts), Math.max(...ts));
    sx = span(Math.min(...ss), Math.max(...ss));
    tempPts = prof.map((r) => `${tx(r.temperatureC).toFixed(1)},${depthY(r.pressureDbar).toFixed(1)}`).join(' ');
    salPts = prof.map((r) => `${sx(r.salinityPsu).toFixed(1)},${depthY(r.pressureDbar).toFixed(1)}`).join(' ');
  }

  // Put the legend where both curves stay furthest left, so it never
  // covers the data.
  let legendY = 517;
  if (prof.length > 2) {
    let best = Infinity;
    for (let y = 300; y <= 820; y += 20) {
      const pTop = depthOf(y);
      const pBot = depthOf(y + 200);
      let maxX = 0;
      for (const r of prof) {
        if (r.pressureDbar >= pTop && r.pressureDbar <= pBot) maxX = Math.max(maxX, tx(r.temperatureC), sx(r.salinityPsu));
      }
      if (maxX < best) { best = maxX; legendY = y; }
    }
  }

  const grid = [500, 1000, 1500, 2000]
    .map((p) => `
      <line x1="1550" x2="1958" y1="${depthY(p)}" y2="${depthY(p)}" stroke="${C.dash}" stroke-width="2" stroke-dasharray="14 12" opacity="0.7" />
      <text x="1528" y="${depthY(p) + 11}" text-anchor="end" class="oa-f1-tick">${p}</text>`)
    .join('');

  host.innerHTML = `
    <svg class="oa-f1" viewBox="0 0 ${W} ${H}" role="img"
      aria-label="The Argo float cycle: deployment, descent to 1,000 metres, drifting about nine days, descent to 2,000 metres, ascent while measuring temperature and salinity, data transmission by satellite, and the start of the next cycle. The profile panel shows typical temperature and salinity curves drawing in as the float rises.">
      <defs>
        <linearGradient id="oa-f1-sea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#e3f1f5" />
          <stop offset="0.22" stop-color="#b9dde6" />
          <stop offset="0.5" stop-color="#8fcad6" />
          <stop offset="0.78" stop-color="#55b7c8" />
          <stop offset="1" stop-color="#1aaabd" />
        </linearGradient>
        <clipPath id="oa-f1-reveal"><rect x="1500" y="${Y2 + 20}" width="500" height="0" /></clipPath>
        <marker id="oa-f1-head" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0,0 L10,5 L0,10 Z" fill="${C.text}" />
        </marker>
        <marker id="oa-f1-head-green" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto">
          <path d="M0,0 L10,5 L0,10 Z" fill="${C.green}" />
        </marker>
      </defs>

      <!-- No sky: above the water the page shows through. The sea has its
           own wavy top edge instead of white waves painted over it. -->
      <path class="oa-f1-sea" fill="url(#oa-f1-sea)"
        d="M0,${H} V200 ${Array.from({ length: 21 }, (_, i) => `Q${i * 100 + 50},${i % 2 ? 190 : 210} ${(i + 1) * 100},200`).join(' ')} V${H} Z" />

      <line x1="126" x2="126" y1="${Y0}" y2="${Y2}" stroke="${C.text}" stroke-width="2.5" />
      ${[[0, '0m'], [1000, '1000m'], [2000, '2000m']].map(([p, t]) => `
        <line x1="112" x2="126" y1="${depthY(p)}" y2="${depthY(p)}" stroke="${C.text}" stroke-width="2.5" />
        <text x="100" y="${depthY(p) + 11}" text-anchor="end" class="oa-f1-tick">${t}</text>`).join('')}
      <line x1="140" x2="1500" y1="${depthY(1000)}" y2="${depthY(1000)}" stroke="${C.dash}" stroke-width="2" stroke-dasharray="14 12" opacity="0.7" />
      <line x1="140" x2="1500" y1="${depthY(2000)}" y2="${depthY(2000)}" stroke="${C.dash}" stroke-width="2" stroke-dasharray="14 12" opacity="0.7" />
      <text x="168" y="${depthY(1000) - 22}" class="oa-f1-depthname">Drifting depth</text>
      <text x="162" y="${depthY(2000) - 22}" class="oa-f1-depthname">Profiling depth</text>

      <path class="oa-f1-whale" d="${WHALE}" fill="${C.whale}" opacity="0.85" />
      ${fish(640, 340, 1.5, 'oa-f1-fish-a')}${fish(580, 287, 0.9, 'oa-f1-fish-b')}${fish(745, 315, 0.9, 'oa-f1-fish-c')}

      <g class="oa-f1-ship">
        <path d="M148,176 L362,168 L338,206 L172,206 Z" fill="${C.ship}" />
        <path d="M168,192 L350,186" stroke="${C.path}" stroke-width="5" />
        <rect x="200" y="128" width="112" height="44" rx="4" fill="#fff" stroke="${C.ship}" stroke-width="3" />
        <rect x="228" y="100" width="60" height="30" rx="3" fill="#fff" stroke="${C.ship}" stroke-width="3" />
        <path d="M212,142 H300" stroke="${C.ship}" stroke-width="3" stroke-dasharray="10 8" />
        <path d="M258,100 V66 M246,76 H270" stroke="${C.ship}" stroke-width="3" />
      </g>
      <path d="M312,132 Q372,112 418,142" fill="none" stroke="${C.fishBack}" stroke-width="7" marker-end="url(#oa-f1-head)" />

      <g class="oa-f1-sat" transform="translate(1520 45) rotate(-6)">
        <rect x="-102" y="-16" width="82" height="32" fill="#3d6c8c" stroke="#d7e3ea" stroke-width="2" />
        <rect x="20" y="-16" width="82" height="32" fill="#3d6c8c" stroke="#d7e3ea" stroke-width="2" />
        <path d="M-82,-16 V16 M-61,-16 V16 M-40,-16 V16 M40,-16 V16 M61,-16 V16 M82,-16 V16" stroke="#d7e3ea" stroke-width="2" />
        <rect x="-20" y="-22" width="40" height="44" rx="8" fill="#c9d3da" stroke="#8a9aa6" stroke-width="2" />
        <path d="M0,-22 L-14,-56" stroke="#8a9aa6" stroke-width="3" />
      </g>
      <g class="oa-f1-signal" fill="none" stroke="${C.green}" stroke-width="6" stroke-linecap="round">
        <path d="M1332,104 Q1340,92 1352,92" /><path d="M1328,92 Q1340,66 1368,66" /><path d="M1326,78 Q1346,40 1384,40" />
      </g>
      <path class="oa-f1-data" d="M1652,52 Q1742,70 1742,182" fill="none" stroke="${C.green}" stroke-width="8" marker-end="url(#oa-f1-head-green)" />
      <text x="1756" y="98" class="oa-f1-argo">Argo</text>
      <text x="1756" y="138" class="oa-f1-argo">data</text>

      <rect x="1546" y="${Y0 - 6}" width="412" height="${Y2 - Y0 + 6}" fill="#fff" opacity="0.18" />
      ${grid}
      <text x="1522" y="${Y0 + 10}" text-anchor="end" class="oa-f1-tick">0</text>
      <path d="M1543,${Y0 - 8} V${Y2 + 10}" stroke="${C.text}" stroke-width="5" marker-end="url(#oa-f1-head)" />
      <path d="M1543,${Y0 - 8} H1962" stroke="${C.text}" stroke-width="5" marker-end="url(#oa-f1-head)" />
      <text transform="translate(1575 ${Y2 - 40}) rotate(-90)" class="oa-f1-tick">Depth (in m)</text>

      <polyline class="oa-f1-curve-ghost" points="${tempPts}" stroke="${C.temp}" />
      <polyline class="oa-f1-curve-ghost" points="${salPts}" stroke="${C.sal}" />
      <g clip-path="url(#oa-f1-reveal)">
        <polyline class="oa-f1-curve" points="${tempPts}" stroke="${C.temp}" />
        <polyline class="oa-f1-curve" points="${salPts}" stroke="${C.sal}" />
      </g>

      <g class="oa-f1-legend" transform="translate(1690 ${legendY})">
        <rect width="248" height="200" rx="12" fill="#fff" opacity="0.94" />
        <circle cx="38" cy="44" r="16" fill="${C.temp}" />
        <text x="66" y="50" class="oa-f1-legendtext">Temperature</text>
        <text x="66" y="86" class="oa-f1-legendtext">(in °C)</text>
        <circle cx="38" cy="126" r="16" fill="${C.sal}" />
        <text x="66" y="132" class="oa-f1-legendtext">Salinity</text>
        <text x="66" y="168" class="oa-f1-legendtext">(in psu)</text>
      </g>

      <path class="oa-f1-route-ghost" d="${ROUTE}" />
      <path class="oa-f1-route" d="${ROUTE}" />

      <g class="oa-f1-measure">
        <line class="oa-f1-measure-line" x1="0" x2="0" y1="0" y2="0" />
        <circle class="oa-f1-mdot oa-f1-mdot-route" r="9" />
        <circle class="oa-f1-mdot oa-f1-mdot-t" r="9" />
        <circle class="oa-f1-mdot oa-f1-mdot-s" r="9" />
        <text class="oa-f1-mtext" x="1528" y="1090" text-anchor="end"></text>
      </g>
      <text class="oa-f1-mtext oa-f1-day" x="140" y="1090"></text>

      ${CALLOUTS.map(callout).join('')}


      <g class="oa-f1-float">
        <line x1="0" y1="-78" x2="0" y2="-124" stroke="${C.floatEdge}" stroke-width="4" />
        <circle cx="0" cy="-126" r="6" fill="${C.path}" />
        <rect x="-10" y="-80" width="20" height="160" rx="9" fill="${C.floatBody}" stroke="${C.floatEdge}" stroke-width="2.5" />
        <rect x="-17" y="-64" width="34" height="22" rx="4" fill="#d7e3e8" stroke="${C.floatEdge}" stroke-width="2.5" />
      </g>
    </svg>`;

  const svg = host.querySelector('svg');
  const route = svg.querySelector('.oa-f1-route');
  const fl = svg.querySelector('.oa-f1-float');
  const clip = svg.querySelector('#oa-f1-reveal rect');
  const callouts = [...svg.querySelectorAll('.oa-f1-callout')];
  const measure = svg.querySelector('.oa-f1-measure');
  const mLine = svg.querySelector('.oa-f1-measure-line');
  const mRoute = svg.querySelector('.oa-f1-mdot-route');
  const mT = svg.querySelector('.oa-f1-mdot-t');
  const mS = svg.querySelector('.oa-f1-mdot-s');
  const mText = svg.querySelector('.oa-f1-measure .oa-f1-mtext');
  const dayText = svg.querySelector('.oa-f1-day');

  // Where along the route each phase ends.
  const L = route.getTotalLength ? route.getTotalLength() : 0;
  const at = (l) => route.getPointAtLength(Math.max(0, Math.min(L, l)));
  let lDrift = L * 0.16;
  let lDriftEnd = L * 0.45;
  let lBottom = L * 0.62;
  let lSurface = L * 0.8;
  if (L) {
    const N = 800;
    let maxY = -1;
    let stage = 0;
    for (let i = 0; i <= N; i++) {
      const l = (L * i) / N;
      const pt = at(l);
      if (stage === 0 && pt.y >= depthY(1000) - 1) { lDrift = l; stage = 1; }
      else if (stage === 1 && pt.x >= 1060) { lDriftEnd = l; stage = 2; }
      if (stage >= 2 && pt.y > maxY && pt.x < 1200) { maxY = pt.y; lBottom = l; }
      if (stage >= 2 && pt.x > 1200 && pt.y <= 208.5 && lSurface === L * 0.8) { lSurface = l; stage = 3; }
    }
  }

  const PH = [
    { step: 1, from: 0.0, to: 0.06, l: [0, 0] },
    { step: 2, from: 0.06, to: 0.16, l: [0, lDrift] },
    { step: 3, from: 0.16, to: 0.46, l: [lDrift, lDriftEnd] },
    { step: 4, from: 0.46, to: 0.56, l: [lDriftEnd, lBottom] },
    { step: 5, from: 0.56, to: 0.79, l: [lBottom, lSurface] },
    { step: 6, from: 0.79, to: 0.91, l: [lSurface, lSurface] },
    { step: 7, from: 0.91, to: 1.0, l: [lSurface, L] },
  ];
  const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
  if (L) route.style.strokeDasharray = `${L}`;

  let lastStep = 0;
  function draw(t) {
    t = Math.max(0, Math.min(0.9999, t));
    const ph = PH.find((q) => t >= q.from && t < q.to) || PH[PH.length - 1];
    const k = (t - ph.from) / (ph.to - ph.from);
    const l = ph.l[0] + (ph.l[1] - ph.l[0]) * (ph.step === 3 ? k : ease(k));
    const pt = L ? at(l) : { x: 470, y: 205 };
    const tilt = ph.step === 3 ? Math.sin(k * Math.PI * 6) * 5 : 0;
    fl.setAttribute('transform', `translate(${pt.x.toFixed(1)} ${(pt.y + 62).toFixed(1)}) rotate(${tilt.toFixed(1)})`);
    fl.style.opacity = t < 0.02 ? String(t / 0.02) : t > 0.975 ? String((1 - t) / 0.025) : '1';
    if (L) route.style.strokeDashoffset = `${L - l}`;

    // The real curves fill in from the bottom while the float rises,
    // then stay until the cycle starts over.
    const p = depthOf(pt.y);
    let revealTop = Y2 + 20;
    if (ph.step === 5) revealTop = depthY(p);
    else if (ph.step > 5) revealTop = Y0 - 10;
    clip.setAttribute('y', revealTop.toFixed(1));
    clip.setAttribute('height', Math.max(0, Y2 + 20 - revealTop).toFixed(1));

    // While rising: a dotted line from the float to what it's measuring.
    const measuring = ph.step === 5 && prof.length > 2 && p > 15;
    measure.classList.toggle('is-on', measuring);
    if (measuring) {
      const temp = valueAt(prof, 'temperatureC', p);
      const sal = valueAt(prof, 'salinityPsu', p);
      const y = pt.y.toFixed(1);
      const xT = tx(temp);
      const xS = sx(sal);
      mLine.setAttribute('x1', (pt.x + 2).toFixed(1));
      mLine.setAttribute('x2', Math.max(xT, xS).toFixed(1));
      mLine.setAttribute('y1', y);
      mLine.setAttribute('y2', y);
      mRoute.setAttribute('cx', pt.x.toFixed(1)); mRoute.setAttribute('cy', y);
      mT.setAttribute('cx', xT.toFixed(1)); mT.setAttribute('cy', y);
      mS.setAttribute('cx', xS.toFixed(1)); mS.setAttribute('cy', y);
      mText.textContent = `measuring at ${Math.round(p).toLocaleString('en-US')} m`;
    }

    // A day counter, because the parts take very different times: the
    // drift is about nine of the ten days, the dives and the climb only
    // hours. After transmitting, the next cycle starts again at day 1.
    const day = ph.step <= 2 ? 1 : ph.step === 3 ? 1 + Math.min(8, Math.floor(k * 9)) : ph.step <= 6 ? 10 : 1;
    const dayLabel = `Day ${day} of 10`;
    if (dayText.textContent !== dayLabel) dayText.textContent = dayLabel;

    if (ph.step !== lastStep) {
      callouts.forEach((g) => g.classList.toggle('is-active', Number(g.dataset.step) === ph.step));
      svg.classList.toggle('is-sending', ph.step === 6);
      lastStep = ph.step;
    }
  }

  const SECONDS = 30; // long enough to read each step
  // It runs only while on screen and not paused by the reader. Reduced
  // motion starts paused on a still frame with the curves drawn, like
  // the printed diagram; the button can still play it.
  let userPaused = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let visible = !('IntersectionObserver' in window);
  let pos = userPaused ? 0.85 : 0; // how far through the loop, 0 to 1
  let raf = 0;
  let last = 0;
  let running = false;
  const tick = (now) => {
    pos = (pos + (now - last) / 1000 / SECONDS) % 1;
    last = now;
    draw(pos);
    raf = requestAnimationFrame(tick);
  };
  const start = () => {
    if (running) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  };
  const stop = () => {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
  };
  const sync = () => (visible && !userPaused ? start() : stop());

  const PAUSE_ICON = '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2.5" y="2" width="2.4" height="8" rx="0.6" /><rect x="7.1" y="2" width="2.4" height="8" rx="0.6" /></svg>';
  const PLAY_ICON = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5,2 L10,6 L3.5,10 Z" /></svg>';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'oa-f1-toggle';
  const label = () => {
    toggle.innerHTML = userPaused ? PLAY_ICON : PAUSE_ICON;
    toggle.setAttribute('aria-label', userPaused ? 'Play the animation' : 'Pause the animation');
    toggle.title = userPaused ? 'Play' : 'Pause';
  };
  const flip = () => { userPaused = !userPaused; label(); sync(); };
  toggle.addEventListener('click', flip);
  svg.addEventListener('click', flip); // a tap or click anywhere on the figure does the same
  label();
  // Sits at the start of the figure's caption, like a player control,
  // rather than on top of the drawing.
  const caption = host.closest('figure')?.querySelector('figcaption');
  if (caption) caption.prepend(toggle); else host.appendChild(toggle);

  // The whole figure as a picture: the still frame with the curves drawn.
  const save = document.createElement('button');
  save.type = 'button';
  save.className = 'oa-f1-save';
  save.textContent = 'Save this figure';
  save.addEventListener('click', async () => {
    const png = await figureToPng(svg, () => { draw(0.85); return () => draw(pos); }).catch(() => null);
    if (png) keep(png, 'calypso-argo-cycle.png');
    else save.textContent = 'Couldn’t save the figure. Try again';
  });
  caption?.append(' ', save);

  const io = visible ? null : new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); });
  io?.observe(svg);
  draw(pos);
  sync();

  return () => { stop(); io?.disconnect(); toggle.remove(); save.remove(); host.replaceChildren(); };
}
