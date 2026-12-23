// Writes public/data/seas.json: the outlines of the world's oceans and seas,
// for finding floats by name (src/calypso/site/seas.js). From Natural Earth's
// 1:50m marine areas (public domain), like the map itself. Run by hand:
//   node scripts/make-seas.mjs
import { writeFileSync } from 'node:fs';
import { simplify } from '../src/calypso/site/charts.js';

const SOURCE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_geography_marine_polys.geojson';
// The ocean each sea belongs to, so "Indian Ocean" also finds the Arabian Sea.
// Natural Earth doesn't say; a sea that isn't here just has its own name.
const PART_OF = {
  'Indian Ocean': ['Bay of Bengal', 'Arabian Sea', 'Red Sea', 'Persian Gulf', 'Andaman Sea', 'Laccadive Sea', 'Mozambique Channel', 'Gulf of Aden', 'Gulf of Oman', 'Great Australian Bight', 'Gulf of Mannar', 'Gulf of Kutch', 'Timor Sea'],
  'South Pacific Ocean': ['Tasman Sea', 'Coral Sea', 'Solomon Sea', 'Bismarck Sea', 'Bay of Plenty', 'Great Barrier Reef'],
  'North Pacific Ocean': ['Philippine Sea', 'South China Sea', 'East China Sea', 'Yellow Sea', 'Sea of Japan', 'Sea of Okhotsk', 'Bering Sea', 'Gulf of Alaska', 'Gulf of California', 'Celebes Sea', 'Sulu Sea', 'Bristol Bay', 'Cook Inlet', 'Luzon Strait', 'Taiwan Strait', 'Gulf of Thailand', 'Gulf of Tonkin', 'Gulf of Panama'],
  'North Atlantic Ocean': ['Caribbean Sea', 'Gulf of Mexico', 'Labrador Sea', 'Sargasso Sea', 'Bay of Biscay', 'North Sea', 'Irish Sea', 'Mediterranean Sea', 'Baltic Sea', 'English Channel', 'Gulf of Maine', 'Gulf of Saint Lawrence', 'Straits of Florida', 'Davis Strait', 'Gulf of Honduras', 'Bay of Campeche', 'Bay of Fundy'],
  'Mediterranean Sea': ['Tyrrhenian Sea', 'Adriatic Sea', 'Ionian Sea', 'Balearic Sea', 'Aegean Sea', 'Gulf of Lion'],
  'South Atlantic Ocean': ['Río de la Plata', 'San Jorge Gulf'],
  'Southern Ocean': ['Weddell Sea', 'Ross Sea', 'Scotia Sea', 'Amundsen Sea', 'Bellingshausen Sea', 'Drake Passage'],
  'Arctic Ocean': ['Norwegian Sea', 'Greenland Sea', 'Barents Sea', 'Kara Sea', 'Laptev Sea', 'Chukchi Sea', 'Beaufort Sea', 'White Sea', 'Baffin Bay', 'Hudson Bay', 'Hudson Strait'],
};
// Where Natural Earth shouts, or its English name isn't the usual one.
const NAMES = { 'INDIAN OCEAN': 'Indian Ocean', 'SOUTHERN OCEAN': 'Southern Ocean', 'Cook Inlet': 'Cook Inlet', 'Straits of Florida': 'Straits of Florida' };

const { features } = await (await fetch(SOURCE)).json();
const seas = [];
for (const { properties: p, geometry: g } of features) {
  if (p.featurecla === 'river') continue;
  const name = NAMES[p.name] ?? (p.featurecla === 'ocean' ? p.name : p.name_en || p.name);
  const areas = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  // Rings as flat lists, to about 5 km; the closing point is left out.
  const rings = areas.flat().map((ring) => {
    const half = ring.length >> 1;
    const part = (pts) => simplify(pts.flat(), 0.05);
    return [...part(ring.slice(0, half + 1)), ...part(ring.slice(half)).slice(2, -2)].map((v) => Math.round(v * 100) / 100);
  }).filter((r) => r.length >= 6);
  const ocean = Object.keys(PART_OF).find((o) => PART_OF[o].includes(name));
  seas.push({ name, ...(ocean && { in: ocean }), rings });
}
const names = seas.map((s) => s.name);
for (const n of Object.values(PART_OF).flat()) if (!names.includes(n)) console.warn('not in Natural Earth:', n);
writeFileSync(new URL('../public/data/seas.json', import.meta.url), JSON.stringify({ source: 'Natural Earth 5.1.2, 1:50m marine areas (public domain)', seas }));
