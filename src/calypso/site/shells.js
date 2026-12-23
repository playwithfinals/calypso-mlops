// Small seashells on the waves at the top and bottom of the home page. They
// drift and bob with the water; when the pointer comes near they tumble away
// and settle back. Among them bobs one tiny Argo float, which sinks
// now and then and comes back up. Only drawn while the waves are on screen.

// Outline and ribs, on a 24 by 24 square.
export const SCALLOP = ['M9.6 19.2C5 17.4 2 13.6 2 9.8 2 7.6 4 6.3 5.8 7.1 6 4.7 8.4 3.5 10 4.8c.9-1.7 3.1-1.7 4 0 1.6-1.3 4-.1 4.2 2.3C20 6.3 22 7.6 22 9.8c0 3.8-3 7.6-7.6 9.4l.8 1.9q-3.2 1.1-6.4 0Z', 'M12 17.5V8.5M9.6 17 7 10.5M14.4 17 17 10.5'];
const SNAIL = ['M21.5 12.2c0 5-4 8.3-9 8.3H4.2c-1.7 0-2.2-1.7-1.2-2.9A9.5 9.5 0 1 1 21.5 12.2Z', 'M16.8 12.8a4.7 4.7 0 1 1-4.7-4.9 3 3 0 0 1 .6 5.7'];
const STAR = ['M10.3 3.7q1.7-2.6 3.4 0l1.9 4 4.4.6q3 .9 1 3.2l-3.2 3.1.8 4.4q0 3.1-2.8 1.9L12 18.8l-3.8 2.1q-2.8 1.2-2.8-1.9l.8-4.4L3 11.5Q1 9.2 4 8.3l4.4-.6Z', 'M12 8.2v.1M8.6 11v.1M15.4 11v.1M10 15v.1M14 15v.1'];
const TURRET = ['M10.7 3.1q1.3-1.7 2.6 0C14.8 7.5 18.5 11.5 18.5 16c0 3.5-2.9 6-6.5 6s-6.5-2.5-6.5-6c0-4.5 3.7-8.5 5.2-12.9Z', 'M9.3 8.5q2.7 1.5 5.4 0M7.2 13q4.8 2.5 9.6 0'];
const SHELLS = [SCALLOP, SNAIL, STAR, TURRET];
// Fill and line: blush, cream, peach, lilac, so a shape isn't always one colour.
const COLOURS = [['#f3dcd5', '#b98f86'], ['#f6ead2', '#b89c70'], ['#f3d9c0', '#ba9070'], ['#e2dce8', '#9a90ab'], ['#faf3e8', '#b3a08e']];
// The float, in the colours and parts of the one in Fig. 1.
export const FLOAT = '<path d="M12 7V1" stroke="#004860" stroke-width=".8" stroke-linecap="round"/><rect x="10.2" y="6.5" width="3.6" height="17" rx="1.7" fill="#2b6f88" stroke="#004860" stroke-width=".6"/><rect x="9" y="8.5" width="6" height="2.6" rx=".7" fill="#d7e3e8" stroke="#004860" stroke-width=".6"/>';
const REACH = 140; // px from the pointer

// How far under the float is, 0 to 1: up for 11 seconds, then down and back.
const ease = (t) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
const dive = (now) => { const t = (now / 1000) % 18; return ease((t - 11) / 3) - ease((t - 15) / 3); };

export function wireShells(sea) {
  if (!sea) return () => {};
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const layer = document.createElement('div');
  layer.className = 'oa-shells';
  sea.appendChild(layer);

  let { width, height } = sea.getBoundingClientRect();
  const many = Math.max(8, Math.min(20, Math.round(width / 80)));
  const shells = Array.from({ length: many }, (_, i) => {
    const el = document.createElement('div');
    const float = i === Math.floor(many * 0.7);
    const size = float ? 46 : 16 + ((i * 7) % 5) * 3;
    const [outline, ribs] = SHELLS[i % SHELLS.length];
    const [fill, line] = COLOURS[i % COLOURS.length];
    if (float) el.className = 'oa-tiny-float';
    el.style.cssText = `--fill:${fill};--line:${line}`;
    el.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}">${float ? FLOAT : `<path class="oa-shell" d="${outline}"/><path class="oa-shell-ribs" d="${ribs}"/>`}</svg>`;
    layer.appendChild(el);
    // Where it floats: along the sea (0 to 1) and how far down in the front
    // wave; then how far it has been pushed from there, and how it's turning.
    return {
      el, size, float, along: (i + 0.5 + 0.28 * Math.sin(i * 5.1)) / many, down: float ? 0 : ((i * 5) % 7) / 7,
      rest: float ? 0 : ((i * 47) % 70) - 35, dx: 0, dy: 0, vx: 0, vy: 0, turn: 0, spin: 0,
    };
  });

  const pointer = { x: 0, y: 0, vx: 0, vy: 0, at: -1 };
  function draw(now, dt) {
    for (const s of shells) {
      s.along = (s.along + (dt * 5) / width) % 1;
      const x = s.along * (width + 60) - 30;
      // The front wave: its top is at 85% of the height, a crest every quarter
      // of the width being 300 of the 1,200 units the waves are drawn in.
      const swell = Math.sin((x / width) * 4 * Math.PI + now / 1900) * height * 0.022;
      const y = height * (0.875 + s.down * 0.07) + swell;
      if (now - pointer.at < 120) {
        const [ax, ay] = [x + s.dx - pointer.x, y + s.dy - pointer.y];
        const d = Math.hypot(ax, ay) || 1;
        if (d < REACH) {
          const push = (1 - d / REACH) * dt;
          s.vx += ((ax / d) * 1500 + pointer.vx * 2.2) * push;
          s.vy += ((ay / d) * 900 + pointer.vy * 1.4) * push;
          s.spin += (ax > 0 ? 1 : -1) * 1600 * push;
        }
      }
      // A soft spring back to its place, with the drag of the water.
      const drag = Math.exp(-2.6 * dt);
      s.vx = (s.vx - 11 * s.dx * dt) * drag;
      s.vy = (s.vy - 15 * s.dy * dt) * drag;
      s.spin = (s.spin - 13 * s.turn * dt) * drag;
      s.dx += s.vx * dt;
      s.dy += s.vy * dt;
      s.turn += s.spin * dt;
      const sway = still ? 0 : Math.sin(now / 1400 + s.rest) * 6;
      const under = s.float && !still ? dive(now) : 0;
      const top = Math.min(height - s.size, y + s.dy - s.size / 2) + under * 50;
      if (s.float) s.el.style.opacity = 1 - under;
      s.el.style.transform = `translate(${(x + s.dx - s.size / 2).toFixed(1)}px,${top.toFixed(1)}px) rotate(${(s.rest + sway + s.turn).toFixed(1)}deg)`;
    }
  }

  let frame = 0;
  let before = 0;
  const loop = (now) => {
    draw(now, Math.min(0.04, (now - before) / 1000));
    before = now;
    frame = requestAnimationFrame(loop);
  };
  const seen = new IntersectionObserver(([e]) => {
    cancelAnimationFrame(frame);
    if (!e.isIntersecting || still) return;
    before = performance.now();
    frame = requestAnimationFrame(loop);
  });
  const sized = new ResizeObserver(() => {
    ({ width, height } = sea.getBoundingClientRect());
    if (width) draw(0, 0);
  });
  // The waves let clicks through, so the pointer is watched on the page.
  const onMove = (e) => {
    const r = sea.getBoundingClientRect();
    const now = performance.now();
    const dt = Math.max(8, now - pointer.at) / 1000;
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    const speed = (v) => Math.max(-900, Math.min(900, v));
    const fresh = now - pointer.at > 120;
    Object.assign(pointer, { vx: fresh ? 0 : speed((x - pointer.x) / dt), vy: fresh ? 0 : speed((y - pointer.y) / dt), x, y, at: now });
  };
  draw(0, 0);
  sized.observe(sea);
  if (!still) {
    seen.observe(sea);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onMove, { passive: true });
  }
  return () => {
    cancelAnimationFrame(frame);
    seen.disconnect();
    sized.disconnect();
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerdown', onMove);
    layer.remove();
  };
}
