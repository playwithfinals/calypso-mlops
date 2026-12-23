// Writes public/data/depths.json: where the sea is deeper than 200, 2,000,
// 4,000 and 6,000 metres, drawn under the floats (src/calypso/render/map.js).
// From Natural Earth's 1:10m bathymetry (public domain). Run by hand:
//   node scripts/make-depths.mjs
import { writeFileSync } from 'node:fs';
import { simplify } from '../src/calypso/site/charts.js';

const SOURCE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_bathymetry_';
const FILES = { 200: 'K_200', 2000: 'I_2000', 4000: 'G_4000', 6000: 'E_6000' };

const size = (r) => {
  let sum = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) sum += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return Math.abs(sum) / 2;
};
// To about 25 km, as flat lists of lon, lat; specks under one square degree are left out.
const light = (ring) => {
  const half = ring.length >> 1;
  const part = (pts) => simplify(pts.flat(), 0.22);
  return [...part(ring.slice(0, half + 1)), ...part(ring.slice(half)).slice(2, -2)].map((v) => Math.round(v * 10) / 10);
};

const levels = [];
for (const [depth, file] of Object.entries(FILES)) {
  const { features } = await (await fetch(`${SOURCE}${file}.geojson`)).json();
  const rings = features
    .flatMap(({ geometry: g }) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).flat())
    .filter((r) => size(r) > 1)
    .map(light)
    .filter((r) => r.length >= 6);
  levels.push({ depth: Number(depth), rings });
  console.log(depth, rings.length, 'rings');
}
writeFileSync(new URL('../public/data/depths.json', import.meta.url), JSON.stringify({ source: 'Natural Earth 5.1.2, 1:10m bathymetry (public domain)', levels }));
