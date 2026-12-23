// The map on the home page and the data page, with its buttons (markup: MapParts.tsx).
import { createMap } from '../render/map.js';
import { wireFullscreen } from './fullscreen.js';
import { selectedFloatId } from '../state/store.js';
import { startFloats } from './floats.js';

// `onNewer(updated)` runs after Argo was asked for newer dives.
export function startMap(onNewer) {
  const disposers = [];
  const container = document.getElementById('map');

  let currentDispose = null;
  let drawnMap = null;
  let shown = null; // the floats a search found; the others fade
  const { floats, dispose } = startFloats((updated) => { drawnMap?.refresh(updated); onNewer(updated); });
  disposers.push(dispose);
  if (!floats.length) container.innerHTML = '<p class="oa-loading">Couldn’t load the Argo data, so there is nothing to show. Try again in a little while.</p>';
  let destroyed = false;
  let build = 0;

  disposers.push(wireFullscreen());

  const pick = (wmo) => { selectedFloatId.value = wmo; };
  // Builds the map once its container has a size. After that it only
  // stretches, so a zoom is kept when the window changes.
  let building = false;
  function mountMap() {
    if (destroyed || building || drawnMap || !floats.length || !container.clientWidth) return;
    const mine = ++build;
    building = true;
    container.querySelectorAll('svg, .oa-loading').forEach((el) => el.remove());

    const loading = document.createElement('div');
    loading.className = 'oa-loading';
    loading.textContent = 'Casting nets…';
    container.appendChild(loading);

    createMap(container, floats, pick).then((map) => {
      if (destroyed || mine !== build) { map.dispose(); return; }
      currentDispose = map.dispose;
      drawnMap = map;
      map.fit();
      if (shown) map.only(shown);
      loading.remove();
    }).catch(() => {
      if (destroyed || mine !== build) return;
      building = false;
      loading.textContent = 'Couldn’t load the map. ';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = 'Try again';
      retry.addEventListener('click', mountMap, { once: true });
      loading.appendChild(retry);
    });
  }

  const sizes = new ResizeObserver(() => { if (drawnMap) drawnMap.fit(); else mountMap(); });
  sizes.observe(container);

  return {
    floats,
    only: (found) => { shown = found; drawnMap?.only(found); },
    dispose: () => {
      destroyed = true;
      build++;
      sizes.disconnect();
      currentDispose?.();
      disposers.forEach((d) => d?.());
      container?.replaceChildren();
    },
  };
}
