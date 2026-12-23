// Starts everything on the home page (markup is in src/routes/index.tsx).
// Returns a cleanup function that removes listeners and timers.
import { createInfoPanel } from './render/panel.js';
import { withData } from './site/floats.js';
import { startMap } from './site/mapView.js';
import { wireThresholdNav } from './site/threshold.js';
import { createFloatSheet } from './site/floatSheet.js';
import { createLiteYoutube } from './site/liteYoutube.js';
import { selectedFloatId } from './state/store.js';
import { wireLifeCharts } from './site/lifeCharts.js';
import { wireAskFloat } from './site/askFloat.js';
import { wireDriftReplay } from './site/driftReplay.js';
import { wireListen } from './site/listen.js';
import { wireCycleAnim } from './site/cycleAnim.js';
import { wireSources } from './site/sources.js';
import { wireShells } from './site/shells.js';
import { wireProvenance } from './site/provenance.js';

export const bootCalypso = () => withData(start);

function start() {
  const disposers = [];
  const appended = [];
  const mountInto = (id, el) => {
    const host = document.getElementById(id);
    if (host) { host.appendChild(el); appended.push(el); }
  };

  disposers.push(wireListen());
  for (const sea of document.querySelectorAll('.oa-hero-sea, .oa-footer-sea')) disposers.push(wireShells(sea));

  // Two Argo Program videos. Nothing loads from YouTube until clicked.
  mountInto('oa-video-mount', createLiteYoutube('WGbanFvBX38', 'Argo Floats: How Do We Measure the Ocean?'));
  mountInto('oa-video-mount', createLiteYoutube('IIUk2_u6icY', 'Purkey Float'));

  disposers.push(wireThresholdNav());

  const stats = document.getElementById('oa-stats');
  let panel = null;
  const view = startMap(() => {
    renderStats(stats, view.floats);
    panel?.refresh();
  });
  const { floats } = view;
  renderStats(stats, floats);

  // Everything about the picked float, in a pop-up.
  const sheet = createFloatSheet();
  panel = createInfoPanel(sheet, floats);
  disposers.push(panel.dispose);
  disposers.push(wireLifeCharts(sheet, floats));
  disposers.push(wireDriftReplay(sheet.part('drift'), floats));
  disposers.push(wireAskFloat(sheet, floats));
  disposers.push(wireSources(floats, sheet.part('source')));
  disposers.push(sheet.wire(), sheet.dispose);
  disposers.push(wireProvenance(floats));

  // The ten-day cycle animation, a drawing.
  disposers.push(wireCycleAnim(document.getElementById('oa-cycle-anim')));

  return () => {
    view.dispose();
    disposers.forEach((d) => d?.());
    selectedFloatId.value = null;
    appended.forEach((el) => el.remove());
  };
}

// The row of numbers under the map, all computed from the data.
function renderStats(el, floats) {
  if (!el || !floats.length) return;
  const deepest = Math.max(...floats.map((f) => f.maxDepthDbar));
  const temps = floats.map((f) => f.surfaceTempC).filter((t) => Number.isFinite(t));
  const readings = floats.reduce((n, f) => n + f.depthProfile.length, 0);
  const fixes = floats.reduce((n, f) => n + f.trajectory.length, 0);
  const stats = [
    [String(floats.length), 'Floats', 'floats'],
    [`${Math.round(deepest).toLocaleString('en-US')}`, 'Deepest reading (dbar)', 'deepest'],
    [`${Math.min(...temps).toFixed(1)} to ${Math.max(...temps).toFixed(1)}`, 'Surface temperature (°C)', 'surface'],
    [readings.toLocaleString('en-US'), 'Readings', 'readings'],
  ];
  if (fixes) stats.push([fixes.toLocaleString('en-US'), 'Surface positions', 'fixes']);
  // Each number is a button: "how do we know?" (see site/provenance.js).
  el.innerHTML = stats
    .map(([n, label, how]) => `<div><dt>${label}</dt><dd><button type="button" class="oa-how" data-how="${how}" aria-haspopup="dialog" aria-expanded="false">${n}</button></dd></div>`)
    .join('');
}
