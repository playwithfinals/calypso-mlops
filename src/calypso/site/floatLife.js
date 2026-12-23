import { getFleetStatus } from '../notes/fleetHealth.js';

// Float motion on the map:
// 1. Every float bobs, out of step with its neighbours. Floats that
//    reported recently bob faster; overdue or quiet ones slow down
//    (thresholds from notes/fleetHealth.js). In the old fallback sample
//    they all bob the same.
// 2. A picked float dips under and pops back up with two ripples. The
//    motion is CSS, at the end of calypso.css.
// No DOM access at import time.

const NS = 'http://www.w3.org/2000/svg';

export const BOB = {
  'reporting on schedule': { dur: 2.8, amp: 1.1 },
  overdue: { dur: 4.6, amp: 0.75 },
  'gone quiet': { dur: 8, amp: 0.4 },
};
const STEADY = { dur: 4, amp: 0.8 };

// Duration (s), height (map units) and phase for one float's bob.
export function bobFor(float, isLive, now = new Date()) {
  const status = isLive ? getFleetStatus(float, now).status : null;
  const { dur, amp } = status ? BOB[status] : STEADY;
  // A steady phase from the WMO number, so neighbours never bob in step
  // and a float keeps its rhythm when the map is redrawn.
  const delay = -((float.wmo % 997) / 997) * dur;
  return { dur, amp, delay, status };
}

// Ripples plus the dip, on one marker. Ripples sit under the dot and
// are removed once they have faded.
export function splash(marker, x, y) {
  const body = marker.querySelector('.oa-float-body');
  if (body) {
    body.classList.remove('oa-dive');
    body.getBoundingClientRect(); // restart the animation if it was mid-way
    body.classList.add('oa-dive');
    body.addEventListener('animationend', () => body.classList.remove('oa-dive'), { once: true });
  }
  for (const lag of [0, 160]) {
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('class', 'oa-splash');
    c.setAttribute('cx', x);
    c.setAttribute('cy', y);
    c.setAttribute('r', 5);
    c.style.animationDelay = `${lag}ms`;
    marker.insertBefore(c, marker.firstChild);
    setTimeout(() => c.remove(), 1100 + lag);
  }
}
