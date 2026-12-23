import { effect } from '@preact/signals-core';
import { selectedFloatId } from '../state/store.js';
import { getFloatGraphs } from '../ask/wholeLife.functions';
import { busy, calm, fillYears, keep, saveFloat } from './save.js';

// The graphs of every dive the picked float has made, or of one year of them,
// and a small table above them. The server reads the dives from Argo and draws
// the graphs (ask/floatFiles.server.ts). Here each is an ordinary picture: it
// can be opened large, or saved (PNG).

const month = (t) => new Date(t).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const num = (v, digits = 2) => (v === null ? '–' : v.toFixed(digits).replace('-', '−'));

function depthRows(rows) {
  const cells = (v) => `<td><b>${num(v.newest)}</b></td><td>${num(v.middle)}</td><td>${v.low === null ? '–' : `${num(v.low)} to ${num(v.high)}`}</td>`;
  return `<div class="oa-depths"><table>
    <thead><tr><th rowspan="2" scope="col">Pressure</th><th colspan="3" scope="colgroup">Temperature (°C)</th><th colspan="3" scope="colgroup">Salinity</th></tr>
    <tr>${'<th scope="col">Newest</th><th scope="col">Middle</th><th scope="col">Range</th>'.repeat(2)}</tr></thead>
    <tbody>${rows.filter((r) => r.t.dives).map((r) => `<tr><th scope="row">${r.p.toLocaleString('en-US')} dbar</th>${cells(r.t)}${cells(r.s)}</tr>`).join('')}</tbody>
  </table></div>`;
}

// The same picture as dots, sharp enough for print.
function toPng(img) {
  const c = document.createElement('canvas');
  [c.width, c.height] = [img.naturalWidth * 2, img.naturalHeight * 2];
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((done) => c.toBlob(done, 'image/png'));
}

export function wireLifeCharts(sheet, floats) {
  sheet.tools.innerHTML = `
    <span aria-live="polite"></span>
    <select aria-label="Which dives"></select>
    <button type="button" class="oa-pill" data-type="pdf">Report (PDF)</button>
    <button type="button" class="oa-pill" data-type="csv">Data (CSV)</button>`;
  const box = document.createElement('section');
  box.className = 'oa-life';
  box.innerHTML = `
    <div class="oa-drift-head"><h3 class="oa-drift-title">Its dives</h3><span class="oa-drift-hint" aria-live="polite"></span></div>
    <div class="oa-life-table"></div>
    <div class="oa-life-charts"></div>
    <p class="oa-src-line"></p>`;
  sheet.part('graphs').appendChild(box);
  const hint = box.querySelector('.oa-drift-hint');
  const years = sheet.tools.querySelector('select');
  const said = sheet.tools.querySelector('span');
  const depths = box.querySelector('.oa-life-table');
  const grid = box.querySelector('.oa-life-charts');
  const foot = box.querySelector('.oa-src-line');

  let float = null;
  let turn = 0; // only the last thing asked for is shown
  let urls = [];
  const clear = () => {
    for (const u of urls) URL.revokeObjectURL(u);
    urls = [];
    for (const el of [depths, grid, foot]) el.replaceChildren();
    said.textContent = '';
  };

  async function show() {
    const f = float;
    const mine = ++turn;
    const year = Number(years.value) || null;
    clear();
    hint.textContent = 'Drawing the graphs. This takes a few seconds.';
    busy(hint);
    const life = await getFloatGraphs({ data: { wmo: f.wmo, dac: f.dac, year } }).catch(() => null);
    if (mine !== turn) return;
    calm(hint);
    if (!life) {
      hint.textContent = 'Couldn’t read this float’s dives from Argo. ';
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'oa-pill';
      again.textContent = 'Try again';
      again.addEventListener('click', show);
      hint.append(again);
      return;
    }
    if (!life.dives) { hint.textContent = `No good dives in ${year}.`; return; }
    sheet.allDives = true; // the assistant may use them too
    hint.textContent = `${life.dives} good ${life.dives === 1 ? 'dive' : 'dives'}, ${month(life.from)} to ${month(life.to)}`;
    depths.innerHTML = `${depthRows(life.table)}<p class="oa-life-about">Newest is dive ${life.newest.cycle}${life.mixed === null ? '' : `; its mixed layer, the water that wind and cold keep stirred, ends at ${life.mixed} dbar`}. Middle is the median: half the dives measured less, half more. The float drifts, so differences come from place and season as well as time.</p>`;
    for (const g of life.graphs) {
      const url = URL.createObjectURL(new Blob([g.svg], { type: 'image/svg+xml' }));
      urls.push(url);
      const fig = document.createElement('figure');
      fig.dataset.name = `calypso-argo-${f.wmo}${year ? `-${year}` : ''}-${g.title.toLowerCase().replace(/[^a-z]+/g, '-')}`;
      fig.innerHTML = '<button type="button" class="oa-life-pic" title="Larger or smaller"><img decoding="async"></button><figcaption><span></span><button type="button" data-save>Save this graph</button></figcaption>';
      Object.assign(fig.querySelector('img'), { src: url, alt: `${g.title}, float ${f.wmo}` });
      fig.querySelector('span').textContent = g.caption;
      grid.append(fig);
    }
    foot.append(`Worked out from ${life.readings.toLocaleString('en-US')} readings in Argo’s files, only those flagged good or probably good. Density is computed with TEOS-10, the international standard. Between readings, and between dives a few weeks apart, colours are joined in a straight line; longer gaps stay grey.`, life.down ? ` ${life.down} of the dives ${life.down === 1 ? 'was' : 'were'} measured on the way down, because ${life.down === 1 ? 'it has' : 'they have'} no good readings from the way up.` : '');
  }

  const lock = (on) => sheet.tools.querySelectorAll('[data-type]').forEach((b) => { b.disabled = on; if (!on) calm(b); });
  const onSave = async (e) => {
    const b = e.target.closest('[data-type]');
    if (!b) return;
    const f = float;
    lock(true);
    busy(b);
    await saveFloat(f, b.dataset.type, years.value, (t) => { if (f === float) said.textContent = t; });
    if (f === float) lock(false);
  };
  const onGraph = async (e) => {
    const fig = e.target.closest('figure');
    const img = fig?.querySelector('img');
    if (e.target.matches('[data-save]')) keep(await toPng(img), `${fig.dataset.name}.png`);
    else if (e.target.closest('.oa-life-pic')) fig.classList.toggle('is-large');
  };
  years.addEventListener('change', show);
  sheet.tools.addEventListener('click', onSave);
  grid.addEventListener('click', onGraph);

  const stop = effect(() => {
    float = floats.find((x) => x.wmo === selectedFloatId.value) ?? null;
    turn++;
    sheet.allDives = false;
    clear();
    calm(hint);
    lock(false);
    if (!float) return;
    fillYears(years, float);
    show();
  });
  return () => { turn++; stop(); clear(); calm(hint); lock(false); };
}
