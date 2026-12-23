// The data page (markup: src/routes/data.tsx): the map, under it a list of the
// floats to scroll or search, and beside that the picked float with what you
// can take from it (download.js). It opens with nothing picked.
import { effect } from '@preact/signals-core';
import { selectedFloatId } from '../state/store.js';
import { tempColor } from '../theme.js';
import { withData } from './floats.js';
import { startMap } from './mapView.js';
import { wireProvenance } from './provenance.js';
import { wireDownload } from './download.js';
import { wireShells } from './shells.js';
import { dayText } from './times.js';
import { loadSeas, matches, nameSeas, wireSeaSearch } from './seas.js';

export const bootDataPage = () => withData(start);

// The floats whose number or sea has `query` in it, newest dive first.
export const listed = (floats, query = '') => floats
  .filter((f) => matches(f, query))
  .sort((a, b) => Date.parse(b.time) - Date.parse(a.time) || a.wmo - b.wmo);

function row(f) {
  const li = document.createElement('li');
  li.innerHTML = '<button type="button"><i></i><span><b></b><small></small></span><span><b></b><small></small></span></button>';
  const b = li.firstChild;
  b.dataset.wmo = f.wmo;
  b.style.setProperty('--dot', tempColor(f.surfaceTempC));
  const [name, number, temp, up] = b.querySelectorAll('b, small');
  name.textContent = f.seas?.[0] ?? 'At sea';
  number.textContent = `Float ${f.wmo}`;
  temp.textContent = `${f.surfaceTempC.toFixed(1).replace('-', '−')} °C`;
  up.textContent = dayText(f.time, false);
  return li;
}

function start() {
  const list = document.getElementById('oa-list');
  const find = document.querySelector('#oa-find input');
  const card = document.getElementById('oa-take');
  // A fresh start, also after a pick on the home page or the back button.
  selectedFloatId.value = null;
  find.value = '';

  let seas = null; // without them the list has only numbers
  let gone = false;

  const pick = (wmo) => { selectedFloatId.value = wmo; };
  const { floats, only, dispose } = startMap(() => { if (seas) nameSeas(seas, floats); render(); showPicked(); });
  const download = floats.length ? wireDownload(card) : null;
  const offSearch = wireSeaSearch(floats, pick);
  const offNotes = wireProvenance(floats);
  const offShells = wireShells(document.querySelector('.oa-footer-sea'));

  function render() {
    const { scrollTop } = list;
    const found = listed(floats, find.value);
    list.replaceChildren(...found.map(row));
    only(found);
    list.scrollTop = scrollTop;
    markPicked();
  }
  function markPicked() {
    for (const b of list.querySelectorAll('button')) {
      if (Number(b.dataset.wmo) === selectedFloatId.value) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    }
  }

  // The picked float in the card. A pick brings the card into view, and the list to the float.
  let before = null;
  function showPicked() {
    const wmo = selectedFloatId.value;
    markPicked();
    if (!floats.length) return;
    download.show(floats.find((f) => f.wmo === wmo) ?? null);
    if (wmo && wmo !== before) {
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const li = list.querySelector('[aria-current]')?.parentElement;
      if (li && (li.offsetTop < list.scrollTop || li.offsetTop + li.offsetHeight > list.scrollTop + list.clientHeight)) list.scrollTop = li.offsetTop - list.clientHeight / 3;
      card.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
    }
    before = wmo;
  }

  const wmoAt = (e) => Number(e.target.closest('[data-wmo]')?.dataset.wmo) || null;
  const onList = (e) => {
    const wmo = wmoAt(e);
    if (wmo) pick(selectedFloatId.value === wmo ? null : wmo);
  };
  list.addEventListener('click', onList);
  find.addEventListener('input', render);

  if (!floats.length) document.getElementById('oa-found').textContent = 'Couldn’t load the floats. Try again in a little while.';
  else {
    render();
    loadSeas().then((s) => { if (gone) return; seas = s; nameSeas(seas, floats); render(); showPicked(); }, () => {});
  }
  const stop = effect(showPicked);

  return () => {
    gone = true;
    stop();
    offNotes();
    offShells();
    offSearch?.();
    list.removeEventListener('click', onList);
    find.removeEventListener('input', render);
    download?.dispose();
    dispose();
    selectedFloatId.value = null;
    list.replaceChildren();
  };
}
