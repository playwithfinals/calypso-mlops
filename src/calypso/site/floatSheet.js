import { effect } from '@preact/signals-core';
import { selectedFloatId } from '../state/store.js';

// The pop-up with everything about the picked float. It opens when a float is
// picked and closes with ×, Esc or a click beside it. What's inside comes from
// panel.js (numbers), lifeCharts.js (graphs), driftReplay.js, sources.js and
// askFloat.js, each in its own place.
export function createFloatSheet() {
  const box = document.createElement('dialog');
  box.className = 'oa-sheet';
  box.setAttribute('aria-labelledby', 'oa-sheet-title');
  box.innerHTML = `
    <header class="oa-sheet-head">
      <div><h2 id="oa-sheet-title" tabindex="-1" autofocus></h2><p id="oa-sheet-sub"></p></div>
      <div class="oa-life-tools"></div>
      <button type="button" class="oa-panel-close" aria-label="Close">×</button>
    </header>
    <nav class="oa-sheet-nav" aria-label="Parts of this report">
      <button type="button" data-to="numbers">Numbers</button>
      <button type="button" data-to="graphs">Graphs</button>
      <button type="button" data-to="drift">Drift</button>
      <button type="button" data-to="ask">Ask</button>
    </nav>
    <div class="oa-sheet-body">
      <div class="oa-sheet-main">
        <div data-part="numbers"></div>
        <details class="oa-fold">
          <summary>See all its dives: a table, graphs and where it drifted</summary>
          <div data-part="graphs"></div>
          <div data-part="drift"></div>
        </details>
        <div data-part="source"></div>
      </div>
      <aside data-part="ask"></aside>
    </div>`;
  document.body.appendChild(box);
  const part = (name) => box.querySelector(`[data-part=${name}]`);
  const more = box.querySelector('details'); // open again for each float

  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    // A click on the dark area around the pop-up lands on the dialog itself.
    if (e.target === box || b?.matches('.oa-sheet-head > button')) box.close();
    if (b?.dataset.to && more.contains(part(b.dataset.to))) more.open = true;
    if (b?.dataset.to) part(b.dataset.to).scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  box.addEventListener('close', (e) => { if (e.target === box) selectedFloatId.value = null; });

  return {
    part,
    tools: box.querySelector('.oa-life-tools'),
    title: box.querySelector('h2'),
    sub: box.querySelector('#oa-sheet-sub'),
    allDives: false, // true once all dives of this float have been read (lifeCharts.js)
    // Call this after everything inside is wired, so it opens filled in.
    wire: () => effect(() => {
      const picked = selectedFloatId.value != null;
      if (picked && !box.open) {
        more.open = true;
        box.showModal();
        for (const el of [box.querySelector('.oa-sheet-body'), box.querySelector('.oa-sheet-main'), part('ask')]) el.scrollTop = 0;
      } else if (!picked && box.open) box.close();
    }),
    dispose: () => box.remove(),
  };
}
