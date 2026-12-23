// The floats, kept up to date with Argo, for the home page (through
// mapView.js) and the data page (dataPage.js).
import { loadArgoFloats, getDatasetMeta, toFloat, useDataFile } from '../data/index.js';
import { fetchDataFile } from '../data/remote.js';
import { getNewerFloats } from '../ask/newFloats.functions';
import { wireUpdated } from './updated.js';

const CHECK_EVERY = 30 * 60_000; // while the page is open
const JUST_CHECKED = 5 * 60_000; // no need to ask again so soon

// Loads the newest data file from GitHub, or the copy built into the site if
// GitHub is slow or down, then runs `start`. Returns a cleanup function.
export function withData(start) {
  let stop = null;
  let cancelled = false;
  fetchDataFile('src/calypso/data/argo_sample.json')
    .then((file) => useDataFile(file) || getDatasetMeta().floatCount || import('../data/bundled.js').then((m) => m.loadBundled()))
    .finally(() => { if (!cancelled) stop = start(); });
  return () => {
    cancelled = true;
    stop?.();
  };
}

// `onNewer(updated)` runs after Argo was asked for newer dives.
export function startFloats(onNewer) {
  const disposers = [];
  const { generatedAt } = getDatasetMeta();
  const floats = loadArgoFloats();
  let destroyed = false;
  let stopClock = wireUpdated(document.getElementById('oa-updated'), generatedAt);
  disposers.push(() => stopClock());

  // Asks Argo which of the floats have surfaced since their dive here, and
  // brings those up to date. Returns when Argo's list was read (ms), or null
  // if Argo doesn't answer; then the dives here stay.
  let last = { asked: 0, at: null };
  const oldNote = document.getElementById('oa-old-note');
  async function newest(round = 1) {
    if (Date.now() - last.asked < JUST_CHECKED) return last.at;
    const found = await getNewerFloats({ data: floats.map((f) => [f.wmo, f.time]) }).catch(() => null);
    if (destroyed) return null;
    const days = Math.floor((Date.now() - Date.parse(generatedAt)) / 86_400_000);
    if (oldNote) oldNote.textContent = !found && !last.at && days > 3 ? `Argo isn’t answering right now, so these are the dives from ${days} days ago.` : '';
    if (!found) return null;
    const updated = [];
    for (const row of found.rows) {
      const f = floats.find((x) => x.wmo === row.wmo);
      const next = toFloat(row);
      if (next.time <= f.time) continue; // another check was quicker
      updated.push(Object.assign(f, next, { launched: f.launched, trajectory: [...f.trajectory, ...next.trajectory].slice(-15), live: true, seas: null }));
    }
    if (updated.length) {
      onNewer(updated);
    }
    // One answer brings up to 40 floats. If the daily job has been down for
    // a while there are more.
    if (updated.length >= 30 && round < 3) return newest(round + 1);
    last = { asked: Date.now(), at: found.at };
    stopClock();
    stopClock = wireUpdated(document.getElementById('oa-updated'), found.at, 'Checked with Argo');
    return found.at;
  }
  if (floats.length) {
    newest();
    const timer = setInterval(() => { if (!document.hidden) newest(); }, CHECK_EVERY);
    disposers.push(() => clearInterval(timer));
  }

  return {
    floats,
    dispose: () => {
      destroyed = true;
      disposers.forEach((d) => d());
    },
  };
}
