import { effect } from '@preact/signals-core';
import { selectedFloatId } from '../state/store.js';
import { theme } from '../theme.js';
import { generateFieldNote } from '../notes/fieldNotes.js';
import { getFleetStatus } from '../notes/fleetHealth.js';
import { getDatasetMeta } from '../data/index.js';
import { DAC_SITES } from '../site/sources.js';
import { divePicture } from '../site/divePicture.js';
import { dayText } from '../site/times.js';
import { loadSeas, nameSeas } from '../site/seas.js';

// float.time goes into innerHTML below, so escape it to be safe.
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const COUNTRIES = {
  aoml: 'United States', bodc: 'United Kingdom', coriolis: 'France (Coriolis)', csio: 'China', csiro: 'Australia', incois: 'India',
  jma: 'Japan', kma: 'Korea', kordi: 'Korea', meds: 'Canada', nmdis: 'China',
};

// The picked float's name and main numbers, at the top of its pop-up.
export function createInfoPanel(sheet, floats) {
  const panel = document.createElement('div');
  panel.className = 'oa-panel';
  sheet.part('numbers').appendChild(panel);

  const picture = divePicture(); // kept while the rest is written again

  const show = () => {
    const float = floats.find((f) => f.wmo === selectedFloatId.value);
    if (!float) { picture.show(null); return; }
    const { daysSince, status } = getFleetStatus(float, new Date());
    // One format for each number everywhere on the page: 6.2 °C, 1,176 dbar, 12 Nov 2026.
    const depth = Math.round(float.maxDepthDbar).toLocaleString('en-US');
    const color = { 'reporting on schedule': theme.cold, overdue: theme.accent }[status] ?? theme.warm;
    const how = (key, text) => `<button type="button" class="oa-how" data-how="${key}" aria-haspopup="dialog" aria-expanded="false">${text}</button>`;
    const tile = (name, value, note = '') => `<div><dt>${name}</dt><dd>${value}</dd><small>${note}</small></div>`;
    // "Reporting on schedule" means nothing for the old fallback sample.
    const live = getDatasetMeta().source.startsWith('live');
    const top = float.depthProfile[0];
    const years = float.launched ? (Date.now() - Date.parse(float.launched)) / 31_557_600_000 : 0;

    sheet.title.textContent = `Float ${float.wmo}`;
    sheet.sub.innerHTML = [
      COUNTRIES[float.dac] && `Data centre: ${DAC_SITES[float.dac] ? `<a href="${DAC_SITES[float.dac]}" target="_blank" rel="noopener">${COUNTRIES[float.dac]} ↗</a>` : COUNTRIES[float.dac]}`,
      live ? `<span style="color:${color}">${status[0].toUpperCase()}${status.slice(1)}</span>` : 'Historical reference profile',
    ].filter(Boolean).join(' · ');
    panel.innerHTML = `
      <div class="oa-first">
        <div>
          <div class="oa-field-note">${escapeHtml(generateFieldNote(float))}</div>
          <div class="oa-note-source">Written by simple rules from this float\u2019s own numbers</div>
        </div>
      </div>
      <dl class="oa-tiles">
        ${tile('Surface temperature', how('temp', `${Number(float.surfaceTempC).toFixed(1)}\u00a0\u00b0C`), `at ${Number(top.pressureDbar).toFixed(1)} dbar`)}
        ${tile('Surface salinity', Number(top.salinityPsu).toFixed(2), `about ${Math.round(top.salinityPsu)} g of salt per kg`)}
        ${tile('Deepest reading', how('depth', `${depth} dbar`), `about ${depth} m`)}
        ${tile('Newest dive', how('time', dayText(float.time)), live ? how('age', daysSince < 1 ? 'today' : `${daysSince} ${daysSince === 1 ? 'day' : 'days'} ago`) : '')}
        ${float.launched ? tile('Deployed', dayText(float.launched), years < 1 ? 'less than a year ago' : `${years.toFixed(1)} years ago`) : ''}
      </dl>`;
    panel.querySelector('.oa-first').prepend(picture.el);
    picture.show(float);
    // The name of its sea, the first time it's needed. Without it the note
    // just says "at sea".
    if (!float.seas) {
      loadSeas().then((seas) => {
        nameSeas(seas, floats);
        if (selectedFloatId.value === float.wmo) show();
      }, () => {});
    }
  };
  const stop = effect(show);
  return { refresh: show, dispose: () => { stop(); picture.dispose(); } };
}
