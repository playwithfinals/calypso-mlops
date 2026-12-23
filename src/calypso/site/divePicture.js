import { FLOAT } from './shells.js';
import { PLAY_ICONS } from './playIcons.js';
import { valueAt } from './profileFeatures.js';

// The float's newest dive: its temperature as a line going down into the water.
// In the float's pop-up the float goes down it, once by itself and then with
// one button to play and pause. The data page (download.js) uses the same drawing. 1 dbar is shown as
// 1 metre.

const W = 420;
const H = 340;
const TOP = 46; // the surface
const NARROWEST = 8; // °C across, at least: in cold seas a change of 2 °C must not look like a wild one
const RISE_MS = 1800;
const SINK_MS = 16_000;
const SLOW_START = 2.2; // most happens near the surface, so it begins slowly

const degrees = (v) => `${v.toFixed(1).replace('-', '−')} °C`;
const metres = (p) => `${Math.round(p).toLocaleString('en-US')} m`;
const floatAt = (x, y) => `translate(${x} ${y}) scale(1.8) translate(-12 -12)`;
const WATER = `<defs><linearGradient id="oa-dive-water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe6ea"/><stop offset="0.3" stop-color="#7fb5c0"/><stop offset="1" stop-color="#1f5366"/></linearGradient></defs>
    <path class="oa-dive-sea" fill="url(#oa-dive-water)" d="M-105 ${TOP - 6}q26 -9 52.5 0${'t52.5 0'.repeat(10)}V${H}H-105Z"/>`;

// Warm to the right, deep at the bottom, every reading a screen can show.
export function draw(f) {
  const all = f.depthProfile;
  const deepest = all.at(-1);
  const end = deepest.pressureDbar;
  const temps = all.map((r) => r.temperatureC);
  const [cold, warm] = [Math.min(...temps), Math.max(...temps)];
  const wide = Math.max(warm - cold, NARROWEST);
  const x = (t) => W / 2 + 2 + ((t - (cold + warm) / 2) / wide) * (W - 180);
  const y = (p) => TOP + (p / end) * (H - TOP - 30);
  const step = Math.max(1, Math.floor(all.length / 250));
  const points = all.filter((_, i) => i % step === 0 || i === all.length - 1).map((r) => `${x(r.temperatureC).toFixed(1)} ${y(r.pressureDbar).toFixed(1)}`);
  const below = all.find((r) => r.pressureDbar > end * 0.08) ?? deepest;
  const marks = [500, 1000, 1500, 2000, 3000, 4000, 5000].filter((p) => p < end * 0.95 && (end < 2500 || p % 1000 === 0));
  // Beside its reading, on the side the line doesn't go.
  const label = (r, right, name) => `<text class="${name}" x="${(x(r.temperatureC) + (right ? 18 : -18)).toFixed(1)}" y="${(y(r.pressureDbar) + 6).toFixed(1)}" text-anchor="${right ? 'start' : 'end'}">${degrees(r.temperatureC)}</text>`;
  return {
    at: (p) => [x(valueAt(all, 'temperatureC', p)), y(p)],
    svg: `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Temperature from ${degrees(all[0].temperatureC)} near the surface to ${degrees(deepest.temperatureC)} at ${Math.round(end).toLocaleString('en-US')} dbar">
    ${WATER}
    ${marks.map((p) => `<g class="oa-dive-mark"><path d="M0 ${y(p).toFixed(1)}h10"/><text x="16" y="${(y(p) + 4).toFixed(1)}">${p.toLocaleString('en-US')} m</text></g>`).join('')}
    <path class="oa-dive-line" d="M${points.join('L')}"/>
    ${label(all[0], below.temperatureC <= all[0].temperatureC, 'oa-dive-top')}${label(deepest, x(deepest.temperatureC) < W / 2, 'oa-dive-deep')}
    <circle class="oa-dive-end" cx="${x(deepest.temperatureC).toFixed(1)}" cy="${y(end).toFixed(1)}" r="5"/>
    <g class="oa-dive-float" transform="${floatAt(...points[0].split(' '))}"><g class="oa-dive-bob">${FLOAT}</g></g>
  </svg>`,
  };
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// The float comes up once, drawing its line as it measures. Returns a function
// that skips to the end.
export function rise(svg) {
  if (calm()) return () => {};
  const line = svg.querySelector('.oa-dive-line');
  const float = svg.querySelector('.oa-dive-float');
  const top = svg.querySelector('.oa-dive-top');
  const long = line.getTotalLength();
  const at = (left) => { // how much of the line is still to come, 0 to 1
    const { x, y } = line.getPointAtLength(long * left);
    float.setAttribute('transform', floatAt(x, y));
    line.style.strokeDashoffset = -long * left;
  };
  line.style.strokeDasharray = `${long} ${long}`;
  top.style.opacity = 0;
  at(1);
  let frame = 0;
  let began = 0;
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(frame);
    at(0);
    line.style.strokeDasharray = line.style.strokeDashoffset = top.style.opacity = '';
  };
  const step = (now) => {
    began ||= now + 250; // the pop-up is still opening
    const t = Math.max(0, (now - began) / RISE_MS);
    if (t >= 1) { end(); return; }
    at(1 - (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2));
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return end;
}

// The picture in the pop-up. `show(f)` draws a float's newest dive, or nothing
// when f is null.
export function divePicture() {
  const el = document.createElement('figure');
  el.className = 'oa-dive';
  el.innerHTML = `
    <div class="oa-dive-water"></div>
    <figcaption>
      <p>The line is the temperature on its newest dive, from the surface down: left is colder, right is warmer. The float rides down it.</p>
      <button type="button" class="oa-drift-play"></button><span></span>
    </figcaption>`;
  const water = el.querySelector('.oa-dive-water');
  const button = el.querySelector('button');
  const says = el.querySelector('span');

  let shown = null;
  let float = null;
  let picture = null;
  let end = 0;
  let p = 0;
  let frame = 0;
  let soon = 0; // starts the first ride once the pop-up is open

  const set = (state) => {
    const name = { play: 'Ride it down', pause: 'Pause', replay: 'Ride it down again' }[state];
    button.innerHTML = PLAY_ICONS[state];
    button.setAttribute('aria-label', name);
    button.title = name;
  };
  function go(depth) {
    p = Math.max(float.depthProfile[0].pressureDbar, Math.min(end, depth));
    water.querySelector('.oa-dive-float').setAttribute('transform', floatAt(...picture.at(p).map((v) => v.toFixed(1))));
    says.textContent = `${metres(p)}, ${degrees(valueAt(float.depthProfile, 'temperatureC', p))}`;
  }
  const stop = () => { clearTimeout(soon); cancelAnimationFrame(frame); frame = 0; };

  function flip() {
    if (frame) { stop(); set('play'); return; }
    clearTimeout(soon);
    if (p >= end) go(0);
    if (calm()) { go(end); set('replay'); return; }
    set('pause');
    const from = performance.now() - SINK_MS * (p / end) ** (1 / SLOW_START);
    const step = (time) => {
      const t = Math.min(1, Math.max(0, time - from) / SINK_MS);
      go(end * t ** SLOW_START);
      if (t < 1) frame = requestAnimationFrame(step);
      else { stop(); set('replay'); }
    };
    frame = requestAnimationFrame(step);
  }
  button.addEventListener('click', flip);
  water.addEventListener('click', flip);

  return {
    el,
    show(f) {
      const dived = f ? `${f.wmo} ${f.time}` : '';
      if (dived === shown) return;
      shown = dived;
      stop();
      float = f;
      if (!f) { water.replaceChildren(); return; }
      picture = draw(f);
      end = f.depthProfile.at(-1).pressureDbar;
      p = f.depthProfile[0].pressureDbar;
      water.innerHTML = picture.svg;
      says.textContent = 'Ride it down';
      set('play');
      if (!calm()) soon = setTimeout(flip, 900);
    },
    dispose: stop,
  };
}
