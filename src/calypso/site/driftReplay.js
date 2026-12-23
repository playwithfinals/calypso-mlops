import { PLAY_ICONS } from './playIcons.js';
import { dayText } from './times.js';
import { effect } from '@preact/signals-core';
import { selectedFloatId } from '../state/store.js';

// "Drift replay": where the selected float surfaced over its last cycles
// (about ten days apart), drawn still on a small chart with coordinates,
// the coastline if one is near, and a scale bar. A slider or a click on a
// dot picks a position, or play runs the track at a steady, time-true
// pace; a logbook table shows the numbers.
// Reads the selection signal, never writes it.

const W = 480;
const H = 300;
const P = { l: 46, r: 12, t: 12, b: 28 };

function haversineKm(a, b) {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// Compass direction from a to b, in words.
function heading(a, b) {
  const rad = Math.PI / 180;
  const y = Math.sin((b.lon - a.lon) * rad) * Math.cos(b.lat * rad);
  const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lon - a.lon) * rad);
  const deg = (Math.atan2(y, x) / rad + 360) % 360;
  return ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(deg / 45) % 8];
}

// Unwraps longitudes so a track crossing the date line stays continuous.
function unwrap(points) {
  const out = [];
  let prev = null;
  for (const p of points) {
    let lon = p.lon;
    if (prev != null) {
      while (lon - prev > 180) lon -= 360;
      while (lon - prev < -180) lon += 360;
    }
    out.push({ ...p, lon });
    prev = lon;
  }
  return out;
}

const fmtDay = (t) => dayText(t, false);
const fmtLat = (v) => `${Math.abs(v).toFixed(Math.abs(v) % 1 ? 1 : 0)}°${v >= 0 ? 'N' : 'S'}`;
const normLon = (v) => ((v + 540) % 360) - 180;
const fmtLon = (v) => { const n = normLon(v); return `${Math.abs(n).toFixed(Math.abs(n) % 1 ? 1 : 0)}°${n >= 0 ? 'E' : 'W'}`; };


// Coastlines, fetched once (the map already loaded the same file, so
// this normally comes straight from the browser cache).
let landPromise = null;
const loadLand = () => (landPromise ??= fetch('/data/world-land-110m.geojson').then((r) => r.json()).catch(() => null));

const MS_PER_DAY = 80; // playback runs at a fixed 80 ms per real day
const STEP_MS = 700; // reduced motion: one jump per position instead

function niceStep(span) {
  return [0.25, 0.5, 1, 2, 5, 10, 20].find((s) => span / s <= 4) || 20;
}

export function wireDriftReplay(host, floats) {
  if (!host) return () => {};
  const box = document.createElement('section');
  box.className = 'oa-drift';
  box.hidden = true;
  host.appendChild(box);

  let timer = null; // animation frame (or interval, for reduced motion) while playing
  let onStop = null; // tidies a half-drawn leg if playback is interrupted
  const stopPlay = () => {
    cancelAnimationFrame(timer);
    clearInterval(timer);
    timer = null;
    onStop?.();
    onStop = null;
  };
  let token = 0;

  const stop = effect(() => {
    stopPlay();
    const myToken = ++token;
    const float = floats.find((f) => f.wmo === selectedFloatId.value);
    const raw = float?.trajectory || [];
    if (raw.length < 2) { box.hidden = true; box.replaceChildren(); return; }
    box.hidden = false;

    const pts = unwrap(raw);
    const last = pts.length - 1;

    // Fit the track into the plot with some sea around it, never zoomed
    // in tighter than ~2 degrees so a short drift still has context.
    const lats = pts.map((p) => p.lat);
    const lons = pts.map((p) => p.lon);
    const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
    const k = Math.cos((midLat * Math.PI) / 180) || 1;
    const cLon = (Math.min(...lons) + Math.max(...lons)) / 2;
    const cLat = midLat;
    const pw = W - P.l - P.r;
    const ph = H - P.t - P.b;
    const spanX = Math.max((Math.max(...lons) - Math.min(...lons)) * k, 2) * 1.35;
    const spanY = Math.max(Math.max(...lats) - Math.min(...lats), 2) * 1.35;
    const scale = Math.min(pw / spanX, ph / spanY); // px per degree of latitude
    const X = (lon) => P.l + pw / 2 + (lon - cLon) * k * scale;
    const Y = (lat) => P.t + ph / 2 - (lat - cLat) * scale;
    const lonAt = (x) => cLon + (x - P.l - pw / 2) / (k * scale);
    const latAt = (y) => cLat - (y - P.t - ph / 2) / scale;
    const xy = pts.map((p) => ({ x: X(p.lon), y: Y(p.lat) }));

    // Graticule with labeled coordinates.
    const lonLo = lonAt(P.l), lonHi = lonAt(W - P.r);
    const latLo = latAt(H - P.b), latHi = latAt(P.t);
    const gsLon = niceStep(lonHi - lonLo);
    const gsLat = niceStep(latHi - latLo);
    let grid = '';
    for (let v = Math.ceil(lonLo / gsLon) * gsLon; v <= lonHi; v += gsLon) {
      grid += `<line class="oa-dr-grid" x1="${X(v).toFixed(1)}" x2="${X(v).toFixed(1)}" y1="${P.t}" y2="${H - P.b}" />
        <text class="oa-dr-coord" x="${X(v).toFixed(1)}" y="${H - P.b + 15}" text-anchor="middle">${fmtLon(v)}</text>`;
    }
    for (let v = Math.ceil(latLo / gsLat) * gsLat; v <= latHi; v += gsLat) {
      grid += `<line class="oa-dr-grid" x1="${P.l}" x2="${W - P.r}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" />
        <text class="oa-dr-coord" x="${P.l - 6}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end">${fmtLat(v)}</text>`;
    }

    // Scale bar: a round number of km close to a quarter of the width.
    const kmPerPx = 111.32 / scale;
    const kmBar = [10, 20, 25, 50, 100, 200, 250, 500, 1000].find((v) => v / kmPerPx >= pw / 5) || 1000;
    const barPx = kmBar / kmPerPx;

    // Track: one plain ink line per pair of positions, and a small dot at
    // each position.
    const segs = xy.slice(1).map((p, i) => {
      const a = xy[i];
      return `<g class="oa-dr-seg" data-i="${i + 1}">
          <line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${p.x.toFixed(1)}" y2="${p.y.toFixed(1)}" />
        </g>`;
    }).join('');
    const dots = xy.map((p, i) => `<circle class="oa-dr-fix" data-i="${i}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.6"><title>${fmtDay(raw[i].time)}</title></circle>`).join('');

    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversineKm(pts[i - 1], pts[i]));
    const t0 = Date.parse(raw[0].time);

    box.innerHTML = `
      <div class="oa-drift-head">
        <h3 class="oa-drift-title">Drift replay</h3>
        <span class="oa-drift-hint">${pts.length} surface positions · ${fmtDay(raw[0].time)} to ${fmtDay(raw[last].time)}</span>
      </div>
      <div class="oa-drift-body">
        <svg class="oa-drift-chart oa-dr" viewBox="0 0 ${W} ${H}" role="img" aria-label="Drift track of float ${float.wmo} on a map with coordinates">
          <defs><clipPath id="oa-dr-clip"><rect x="${P.l}" y="${P.t}" width="${pw}" height="${ph}" /></clipPath></defs>
          <rect class="oa-dr-sea" x="${P.l}" y="${P.t}" width="${pw}" height="${ph}" />
          <g clip-path="url(#oa-dr-clip)">
            <path class="oa-dr-land" d="" />
            ${grid.replace(/<text[\s\S]*?<\/text>/g, '')}
            <polyline class="oa-dr-ghost" points="${xy.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}" />
            ${segs}
            ${dots}
            <circle class="oa-dr-start" cx="${xy[0].x.toFixed(1)}" cy="${xy[0].y.toFixed(1)}" r="6" />
            <circle class="oa-dr-now" r="6.5" />
          </g>
          ${(grid.match(/<text[\s\S]*?<\/text>/g) || []).join('')}
          <rect class="oa-dr-frame" x="${P.l}" y="${P.t}" width="${pw}" height="${ph}" />
          <text class="oa-dr-label" x="${(xy[0].x > W - P.r - 100 ? xy[0].x - 9 : xy[0].x + 9).toFixed(1)}" y="${(xy[0].y < P.t + 20 ? xy[0].y + 18 : xy[0].y - 9).toFixed(1)}" text-anchor="${xy[0].x > W - P.r - 100 ? 'end' : 'start'}">Start · ${fmtDay(raw[0].time)}</text>
          <g class="oa-dr-north" transform="translate(${W - P.r - 16} ${P.t + 20})">
            <path d="M0,-12 L5,4 L0,1 L-5,4 Z" /><text y="17" text-anchor="middle">N</text>
          </g>
          <g class="oa-dr-scale" transform="translate(${W - P.r - 12 - barPx} ${H - P.b - 12})">
            <path d="M0,0 H${barPx.toFixed(1)} M0,-4 V0 M${barPx.toFixed(1)},-4 V0" /><text x="${(barPx / 2).toFixed(1)}" y="-7" text-anchor="middle">${kmBar} km</text>
          </g>
        </svg>
        <dl class="oa-drift-log">
          <div><dt>Date</dt><dd data-k="date"></dd></div>
          <div><dt>Position</dt><dd data-k="pos"></dd></div>
          <div><dt>Day</dt><dd data-k="days"></dd></div>
          <div><dt>Travelled</dt><dd data-k="km"></dd></div>
          <div><dt>Net drift</dt><dd data-k="net"></dd></div>
          <div><dt>Pace</dt><dd data-k="pace"></dd></div>
        </dl>
      </div>
      <div class="oa-drift-controls">
        <button type="button" class="oa-drift-play"></button>
        <input type="range" class="oa-drift-range" min="0" max="${last}" step="1" value="${last}" aria-label="Surface position" />
        <span class="oa-drift-count" data-k="count"></span>
      </div>
      <p class="oa-dr-key">Tap the map to play or pause. Dots are surface positions about ten days apart; tap one to go there. Lines between them are straight: the real path wasn’t measured.</p>`;

    const svg = box.querySelector('svg');
    const now = box.querySelector('.oa-dr-now');
    const range = box.querySelector('.oa-drift-range');
    const play = box.querySelector('.oa-drift-play');
    // The same small square button as the cycle figure: play, pause, play again.
    const LABELS = { play: 'Play the drift replay', pause: 'Pause', replay: 'Play the drift replay again' };
    const setPlay = (state) => { play.innerHTML = PLAY_ICONS[state]; play.setAttribute('aria-label', LABELS[state]); play.title = LABELS[state]; };
    setPlay('play');
    const segEls = [...box.querySelectorAll('.oa-dr-seg')];
    const fixEls = [...box.querySelectorAll('.oa-dr-fix')];
    const out = (key) => box.querySelector(`[data-k="${key}"]`);

    function show(i) {
      const p = xy[i];
      const r = raw[i];
      now.setAttribute('cx', p.x.toFixed(1)); now.setAttribute('cy', p.y.toFixed(1));
      segEls.forEach((g) => g.classList.toggle('is-later', Number(g.dataset.i) > i));
      fixEls.forEach((c) => c.classList.toggle('is-later', Number(c.dataset.i) > i));
      const days = Math.round((Date.parse(r.time) - t0) / 86400000);
      const net = haversineKm(pts[0], pts[i]);
      out('date').textContent = dayText(r.time);
      out('pos').textContent = `${fmtLat(r.lat)}, ${fmtLon(r.lon)}`;
      out('km').textContent = `${Math.round(cum[i]).toLocaleString('en-US')} km`;
      out('net').textContent = i ? `${Math.round(net).toLocaleString('en-US')} km ${heading(pts[0], pts[i])}` : '0 km';
      out('pace').textContent = days ? `${(cum[i] / days).toFixed(1)} km/day` : 'none yet';
      out('days').textContent = String(days);
      out('count').textContent = `${i + 1} / ${pts.length}`;
      range.value = String(i);
    }

    // Step with the slider or by clicking a dot, or press play.
    range.addEventListener('input', () => { stopPlay(); setPlay('play'); show(Number(range.value)); });
    svg.addEventListener('click', (e) => {
      // A tap or click on the map plays or pauses; on a dot, while paused, it
      // goes to that dot.
      const c = e.target.closest('.oa-dr-fix');
      if (timer || !c) { flip(); return; }
      setPlay('play');
      show(Number(c.dataset.i));
    });
    play.addEventListener('click', () => flip());
    function flip() {
      if (timer) { stopPlay(); setPlay('play'); return; }
      let i = Number(range.value) >= last ? 0 : Number(range.value);
      setPlay('pause');
      show(i);
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        timer = setInterval(() => {
          i++;
          if (i > last) { stopPlay(); setPlay('replay'); return; }
          show(i);
        }, STEP_MS);
        return;
      }
      // Constant speed, true to time: each leg takes as long as the real
      // days between its two positions. The marker moves in a straight
      // line and the track draws in behind it.
      const legMs = (n) => Math.max(1, (Date.parse(raw[n + 1].time) - Date.parse(raw[n].time)) / 86400000) * MS_PER_DAY;
      const leg = (n) => segEls.find((g) => Number(g.dataset.i) === n);
      const restore = (n) => {
        const ln = leg(n)?.querySelector('line');
        if (ln) { ln.setAttribute('x2', xy[n].x.toFixed(1)); ln.setAttribute('y2', xy[n].y.toFixed(1)); }
      };
      let legStart = performance.now();
      onStop = () => { if (i < last) restore(i + 1); show(i); };
      const frame = (t) => {
        if (i >= last) { stopPlay(); setPlay('replay'); return; }
        const g = leg(i + 1);
        const ln = g?.querySelector('line');
        const k = Math.min(1, Math.max(0, (t - legStart) / legMs(i)));
        const x = xy[i].x + (xy[i + 1].x - xy[i].x) * k;
        const y = xy[i].y + (xy[i + 1].y - xy[i].y) * k;
        g?.classList.remove('is-later');
        ln?.setAttribute('x2', x.toFixed(1));
        ln?.setAttribute('y2', y.toFixed(1));
        now.setAttribute('cx', x.toFixed(1));
        now.setAttribute('cy', y.toFixed(1));
        if (k >= 1) { restore(i + 1); i++; show(i); legStart = t; }
        timer = requestAnimationFrame(frame);
      };
      timer = requestAnimationFrame(frame);
    }

    show(last);

    // Coastline, if any land is in view.
    loadLand().then((geo) => {
      if (!geo || myToken !== token) return;
      const shift = (lon) => lon + 360 * Math.round((cLon - lon) / 360);
      let d = '';
      for (const f of geo.features || []) {
        const g = f.geometry;
        if (!g) continue;
        const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
        for (const poly of polys) {
          for (const ring of poly) {
            let inView = false;
            let prev = null;
            const seg = ring.map(([lon, lat], j) => {
              // Shift the first point next to the track, then keep each
              // following point within 180 degrees of the one before.
              let sl = prev == null ? shift(lon) : lon;
              if (prev != null) { while (sl - prev > 180) sl -= 360; while (sl - prev < -180) sl += 360; }
              prev = sl;
              if (sl >= lonLo - 5 && sl <= lonHi + 5 && lat >= latLo - 5 && lat <= latHi + 5) inView = true;
              return `${j ? 'L' : 'M'}${X(sl).toFixed(1)},${Y(lat).toFixed(1)}`;
            }).join('');
            if (inView) d += seg + 'Z';
          }
        }
      }
      box.querySelector('.oa-dr-land')?.setAttribute('d', d);
    });
  });

  return () => { stopPlay(); stop(); box.remove(); };
}
