import { getPosition } from 'suncalc';
import { theme } from '../theme.js';

const NS = 'http://www.w3.org/2000/svg';

// Binary search along one longitude for where the sun's altitude
// crosses zero: the day/night line at that longitude.
function terminatorLatAt(date, lon) {
  const altAt = (lat) => getPosition(date, lat, lon).altitude;
  let lo = -89.9, hi = 89.9;
  let aLo = altAt(lo), aHi = altAt(hi);
  if (Math.sign(aLo) === Math.sign(aHi)) return null; // all day or all night (near the poles)
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    const aMid = altAt(mid);
    if (Math.sign(aMid) === Math.sign(aLo)) { lo = mid; aLo = aMid; }
    else { hi = mid; }
  }
  return (lo + hi) / 2;
}

// The pole that is in darkness, used to close the night shape.
function nightPoleIsNorth(date) {
  return getPosition(date, 90, 0).altitude < getPosition(date, -90, 0).altitude;
}

// The day/night line and night shading, from SunCalc. Returns update();
// map.js decides how often to call it.
export function createTerminatorLayer(tile, projection) {
  const fill = document.createElementNS(NS, 'path');
  fill.setAttribute('fill', theme.ink);
  fill.setAttribute('fill-opacity', '0.12');
  fill.setAttribute('stroke', 'none');
  fill.setAttribute('class', 'oa-daynight');
  tile.appendChild(fill);

  const line = document.createElementNS(NS, 'path');
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke', theme.accent);
  line.setAttribute('stroke-width', '1.2');
  line.setAttribute('stroke-dasharray', '4 2');
  line.setAttribute('opacity', '0.75');
  line.setAttribute('class', 'oa-daynight');
  tile.appendChild(line);

  return function update() {
    const now = new Date();
    const points = [];
    for (let lon = -180; lon <= 180; lon += 4) {
      const lat = terminatorLatAt(now, lon);
      if (lat !== null) points.push([lon, lat]);
    }
    if (!points.length) {
      fill.removeAttribute('d');
      line.removeAttribute('d');
      return;
    }

    // The line itself.
    const lineD = points
      .map(([lon, lat], i) => {
        const [x, y] = projection([lon, lat]);
        return `${i === 0 ? 'M' : 'L'}${x},${y}`;
      })
      .join(' ');
    line.setAttribute('d', lineD);

    // The night shading: the same curve, closed along the top or bottom
    // edge at the dark pole. Exact here because this projection is linear.
    const northIsNight = nightPoleIsNorth(now);
    const edgeY = northIsNight ? projection([0, 90])[1] : projection([0, -90])[1];
    const [xStart] = projection([points[0][0], points[0][1]]);
    const [xEnd] = projection([points[points.length - 1][0], points[points.length - 1][1]]);

    const fillD = lineD +
      ` L${xEnd},${edgeY} L${xStart},${edgeY} Z`;
    fill.setAttribute('d', fillD);
  };
}
