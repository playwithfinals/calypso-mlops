// Reading landmarks out of one float's own profile, so the "ride one
// down" section can point at them. Pure functions over the
// depthProfile array from data/index.js; nothing here invents a value
// the float didn't record, it only interpolates between readings.
//
// Pressure in dbar is used as depth in metres throughout. In the top
// 2000 m the two differ by about 1-2% (1 dbar is roughly 1 m of
// seawater), which the page says out loud where it shows a depth.

// Linear interpolation of `key` at pressure p. Clamps to the ends.
export function valueAt(profile, key, p) {
  if (!profile.length) return NaN;
  if (p <= profile[0].pressureDbar) return profile[0][key];
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1];
    const b = profile[i];
    if (p <= b.pressureDbar) {
      const span = b.pressureDbar - a.pressureDbar || 1;
      return a[key] + ((b[key] - a[key]) * (p - a.pressureDbar)) / span;
    }
  }
  return profile[profile.length - 1][key];
}

// Mixed layer depth, temperature criterion of de Boyer Montegut et al.
// (2004, JGR Oceans 109, C12003): the first depth below 10 dbar where
// temperature differs from its 10 dbar value by more than 0.2 C.
// Returns null if the whole profile stays within 0.2 C.
export function mixedLayerDepth(profile, { ref = 10, threshold = 0.2 } = {}) {
  if (profile.length < 2) return null;
  const refP = Math.max(ref, profile[0].pressureDbar);
  const tRef = valueAt(profile, "temperatureC", refP);
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1];
    const b = profile[i];
    if (b.pressureDbar <= refP) continue;
    if (Math.abs(b.temperatureC - tRef) > threshold) {
      // Interpolate to where the 0.2 C line was actually crossed.
      const da = Math.abs(a.temperatureC - tRef);
      const db = Math.abs(b.temperatureC - tRef);
      const k = db === da ? 1 : (threshold - da) / (db - da);
      const pa = Math.max(a.pressureDbar, refP);
      return pa + Math.max(0, Math.min(1, k)) * (b.pressureDbar - pa);
    }
  }
  return null;
}

// Depth where temperature falls fastest in the top `maxP` dbar, from a
// gradient taken across `window` dbar so one noisy reading can't win.
// Returns { p, perHundred } (C lost per 100 m) or null if the profile
// is too short or never cools by at least 0.5 C per 100 m.
export function thermocline(profile, { maxP = 1000, window = 20, step = 5 } = {}) {
  if (profile.length < 3) return null;
  const top = profile[0].pressureDbar;
  const bottom = Math.min(maxP, profile[profile.length - 1].pressureDbar);
  let best = null;
  for (let p = top + window / 2; p <= bottom - window / 2; p += step) {
    const t0 = valueAt(profile, "temperatureC", p - window / 2);
    const t1 = valueAt(profile, "temperatureC", p + window / 2);
    const perHundred = ((t0 - t1) / window) * 100;
    if (!best || perHundred > best.perHundred) best = { p, perHundred };
  }
  return best && best.perHundred >= 0.5 ? best : null;
}

// First depth where `key` drops below `value`, interpolated. null if it
// never does; 'above' if the very first reading is already below.
export function firstBelow(profile, key, value) {
  if (!profile.length) return null;
  if (profile[0][key] < value) return "above";
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1];
    const b = profile[i];
    if (b[key] < value) {
      const k = (a[key] - value) / (a[key] - b[key] || 1);
      return a.pressureDbar + k * (b.pressureDbar - a.pressureDbar);
    }
  }
  return null;
}

// The least salty reading in the profile, and where it was.
export function salinityMinimum(profile) {
  let best = null;
  for (const r of profile) {
    if (!Number.isFinite(r.salinityPsu)) continue;
    if (!best || r.salinityPsu < best.s) best = { p: r.pressureDbar, s: r.salinityPsu };
  }
  return best;
}

// Ocean light zones by depth, the standard names.
export function lightZone(p) {
  if (p < 200) return "sunlight zone";
  if (p < 1000) return "twilight zone";
  return "midnight zone";
}
