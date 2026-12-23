// Finding floats by the name of a sea, an ocean, or by number: the box above
// the data page's list (markup: src/routes/data.tsx) and the names of the seas. The seas
// are Natural Earth's (public/data/seas.json, from scripts/make-seas.mjs).
import { geoDistance } from 'd3-geo';

const EARTH_KM = 6371;

let file = null;
export function loadSeas() {
  file ??= fetch('/data/seas.json')
    .then((r) => { if (!r.ok) throw new Error(`Seas ${r.status}`); return r.json(); })
    .then((d) => d.seas)
    .catch((e) => { file = null; throw e; }); // ask again next time
  return file;
}

// Rings are flat lists: lon, lat, lon, lat…
function inside(rings, lon, lat) {
  let odd = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      if (r[i + 1] > lat !== r[j + 1] > lat && lon < ((r[j] - r[i]) * (lat - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) odd = !odd;
    }
  }
  return odd;
}

function size(rings) {
  let sum = 0;
  for (const r of rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) sum += r[j] * r[i + 1] - r[i] * r[j + 1];
  }
  return Math.abs(sum);
}

// The sea a place is in, then the ones that sea belongs to:
// ['Bay of Bengal', 'Indian Ocean']. Where areas overlap, the smallest counts.
export function seasAt(seas, lon, lat) {
  const here = seas.filter((s) => inside(s.rings, lon, lat)).sort((a, b) => size(a.rings) - size(b.rings))[0];
  const names = [];
  for (let s = here; s; s = seas.find((x) => x.name === s.in)) names.push(s.name);
  return names;
}

export function nameSeas(seas, floats) {
  for (const f of floats) f.seas = seasAt(seas, f.lon, f.lat);
}

const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/^the /, '').replace(/\s+/g, ' ');

// "bengal" and "bay of b" are both in "Bay of Bengal"; "engal" isn't.
const named = (name, q) => ` ${plain(name)}`.includes(` ${q}`);

export function matches(f, query) {
  const q = plain(query);
  return !q || String(f.wmo).includes(q) || !!f.seas?.some((n) => named(n, q));
}

// How far a float is from a sea's edge, in km, measured at least every degree.
function kmTo(sea, f) {
  let best = Infinity;
  for (const r of sea.rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const steps = Math.ceil(Math.max(Math.abs(r[i] - r[j]), Math.abs(r[i + 1] - r[j + 1]), 1));
      for (let s = 0; s < steps; s++) {
        const at = [r[j] + ((r[i] - r[j]) * s) / steps, r[j + 1] + ((r[i + 1] - r[j + 1]) * s) / steps];
        best = Math.min(best, geoDistance(at, [f.lon, f.lat]));
      }
    }
  }
  return best * EARTH_KM;
}

// What was found and what to say about it. `nearest` is set when
// the sea exists but has none of our floats.
export function search(seas, floats, query) {
  const q = plain(query);
  const found = seas.filter((s) => named(s.name, q));
  const exact = found.find((s) => plain(s.name) === q);
  const sea = exact ?? (found.length === 1 ? found[0] : null);
  const hits = floats.filter((f) => matches(f, sea ? sea.name : query));
  const count = `${hits.length} ${hits.length === 1 ? 'float' : 'floats'}`;
  if (hits.length) return { hits, text: sea ? `${sea.name}: ${count}` : count };
  if (!found.length) return { hits, text: 'No sea or float by that name.' };
  const [nearest, km] = floats
    .map((f) => [f, Math.min(...found.map((s) => kmTo(s, f)))])
    .sort((a, b) => a[1] - b[1])[0];
  const about = km < 100 ? 'under 100' : (Math.round(km / 100) * 100).toLocaleString('en-US');
  return { hits, nearest, text: `${sea ? `${sea.name}: none` : 'None there'} of these ${floats.length} floats. Nearest, ${about} km away:` };
}

// The box above the list: says what was found, and offers the nearest float
// when a sea has none.
export function wireSeaSearch(floats, pick) {
  const form = document.getElementById('oa-find');
  if (!form || !floats.length) return undefined;
  const input = form.querySelector('input');
  const said = document.getElementById('oa-found');
  let turn = 0;
  let timer = null;

  const clear = () => {
    turn++;
    clearTimeout(timer);
    said.replaceChildren();
  };
  const go = async () => {
    clearTimeout(timer);
    const mine = ++turn;
    if (!input.value.trim()) { clear(); return; }
    let seas;
    try { seas = await loadSeas(); } catch {
      if (mine === turn) said.textContent = 'Couldn’t load the names of the seas. Try again.';
      return;
    }
    if (mine !== turn) return;
    nameSeas(seas, floats); // floats move
    const { nearest, text } = search(seas, floats, input.value);
    said.textContent = text;
    if (nearest) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = `Show float ${nearest.wmo}`;
      b.addEventListener('click', () => pick(nearest.wmo));
      said.append(' ', b);
    }
  };
  const onFocus = () => { loadSeas().catch(() => {}); };
  const onSubmit = (e) => { e.preventDefault(); go(); };
  // Searches once typing pauses; Enter does it at once.
  const onInput = () => {
    clearTimeout(timer);
    if (input.value.trim().length < 3) clear();
    else timer = setTimeout(go, 450);
  };
  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  input.addEventListener('keydown', onKey);
  input.addEventListener('focus', onFocus);
  input.addEventListener('input', onInput);
  form.addEventListener('submit', onSubmit);
  return () => {
    turn++;
    clearTimeout(timer);
    input.removeEventListener('keydown', onKey);
    input.removeEventListener('focus', onFocus);
    input.removeEventListener('input', onInput);
    form.removeEventListener('submit', onSubmit);
    input.value = '';
    said.replaceChildren();
  };
}
