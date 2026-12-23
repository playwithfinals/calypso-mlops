import { draw, rise } from './divePicture.js';
import { busy, calm, saveFloat } from './save.js';
import { dayText } from './times.js';
import { closeRideDown, openRideDown } from './rideDown.js';

// Beside the list on the data page: the picked float's newest dive, drawn as
// its temperature going down into the water, and what you can take from it: the
// report, its numbers, or a look at Argo's own page. Before anyone picks, only
// a line saying what to do.

const DIVE_SAYS = 'Its newest dive. Left is colder water, right is warmer.';

// The picture with its caption. `show(f)` draws its newest dive, or nothing when f is null.
function divePicture() {
  const el = document.createElement('figure');
  el.innerHTML = `<div class="oa-dive-water"></div><figcaption>${DIVE_SAYS} <button type="button" class="oa-ride-open">Ride it down ↓</button></figcaption>`;
  const box = el.firstChild;
  let float = null;
  el.querySelector('button').addEventListener('click', () => { still(); openRideDown(float); });
  let shown = null;
  let still = () => {}; // stops the float on its way up
  return {
    el,
    show(f) {
      float = f;
      const dived = f ? `${f.wmo} ${f.time}` : '';
      if (dived === shown) return;
      shown = dived;
      still();
      box.innerHTML = f ? draw(f).svg : '';
      still = f ? rise(box.firstChild) : () => {};
    },
    dispose: () => { still(); closeRideDown(); },
  };
}

export function wireDownload(box) {
  box.innerHTML = `
    <div class="oa-take-what">
      <h2></h2>
      <p class="oa-take-where"></p>
      <div class="oa-save-types">
        <button type="button" data-type="pdf"><b>Report</b><span>All its dives in a short paper with graphs (PDF)</span></button>
        <button type="button" data-type="csv"><b>Data</b><span>Every reading of its newest dive, for Excel or Google Sheets (CSV)</span></button>
        <a target="_blank" rel="noopener"><b>Argo’s page</b><span>The official record, with all the original files</span></a>
      </div>
      <p class="oa-save-note" aria-live="polite"></p>
    </div>`;
  const picture = divePicture();
  box.prepend(picture.el);
  const note = box.querySelector('.oa-save-note');
  let float; // not yet known; null when none is picked
  let turn = 0; // a slow download must not hold up the next float

  const lock = (on) => box.querySelectorAll('[data-type]').forEach((b) => { b.disabled = on; if (!on) calm(b); });

  async function save(b) {
    const mine = turn;
    lock(true);
    busy(b);
    await saveFloat(float, b.dataset.type, null, (t) => { if (mine === turn) note.textContent = t; });
    if (mine === turn) lock(false);
  }
  const onClick = (e) => {
    const b = e.target.closest('button');
    if (b?.dataset.type) save(b);
  };
  box.addEventListener('click', onClick);

  return {
    // `f` is null when no float is picked.
    show(f) {
      box.classList.toggle('is-empty', !f);
      if (!f) {
        if (float === null) return;
        float = null;
        turn++;
        lock(false);
        picture.show(null);
        box.querySelector('h2').textContent = 'Choose a float';
        box.querySelector('.oa-take-where').textContent = 'Click one in the list or on the map to see its dive and its files.';
        return;
      }
      if (f !== float) {
        float = f;
        turn++;
        lock(false);
        box.querySelector('h2').textContent = `Float ${f.wmo}`;
        box.querySelector('.oa-save-types a').href = `https://fleetmonitoring.euro-argo.eu/float/${f.wmo}`;
        note.textContent = '';
      }
      box.querySelector('.oa-take-where').textContent = `${f.seas?.[0] ? `${f.seas[0]}, came` : 'Came'} up on ${dayText(f.time)}`;
      picture.show(f);
    },
    dispose() {
      picture.dispose();
      lock(false);
      box.removeEventListener('click', onClick);
      box.replaceChildren();
    },
  };
}
