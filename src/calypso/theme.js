// Colours. The map stays plain (paper, ink, water); colour is used for
// temperature and for one accent on the controls.
export const theme = {
  paper: '#FAF7F0',  // page background, cream
  ink: '#123C3A',    // coastlines, text and labels, deep teal
  water: '#A8D0D6',  // shelf water

  // Temperature: cold is blue, warm is coral.
  cold: '#2E6F95',
  warm: '#E2764F',

  // Accent for the float log, slider, links and headings.
  accent: '#E08E45',
};

// Linear interpolation between the cold and warm hex endpoints.
function lerpColor(hexA, hexB, t) {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}

// Marker colour for a temperature, from 5 to 30 degrees.
export function tempColor(tempC) {
  const t = Math.max(0, Math.min(1, (tempC - 5) / 25));
  return lerpColor(theme.cold, theme.warm, t);
}
