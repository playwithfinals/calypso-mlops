import { geoEquirectangular, geoPath } from 'd3-geo';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, zoomTransform } from 'd3-zoom';
import { effect } from '@preact/signals-core';
import { theme, tempColor } from '../theme.js';
import { selectedFloatId } from '../state/store.js';
import { createTerminatorLayer } from './terminator.js';
import { bobFor, splash } from '../site/floatLife.js';
import { getDatasetMeta } from '../data/index.js';

const NS = 'http://www.w3.org/2000/svg';

// `floats` can change (the time machine); call redraw() after it does.
// `pick(wmo)` opens a float.
export async function createMap(container, floats, pick) {
  const width = container.clientWidth || 960;
  const height = width / 2;

  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  // 'slice' fills the box and crops a little, so fullscreen never shows
  // black bars when the screen isn't exactly 2:1.
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  svg.setAttribute('tabindex', '0');
  svg.setAttribute('role', 'application');
  svg.setAttribute('aria-label', `Map of ${floats.length} Argo floats. Left and right arrow keys go from float to float, Enter opens one.`);

  const projection = geoEquirectangular().fitSize([width, height], { type: 'Sphere' });
  const path = geoPath(projection);

  const ocean = document.createElementNS(NS, 'rect');
  ocean.setAttribute('width', width);
  ocean.setAttribute('height', height);
  ocean.setAttribute('fill', theme.water);
  svg.appendChild(ocean);

  const [land, lines, marine] = await Promise.all([
    fetch('/data/world-land-110m.geojson').then(readMapFile),
    fetch('/data/geographic-lines.geojson').then(readMapFile),
    fetch('/data/marine-labels.geojson').then(readMapFile),
  ]);
  container.appendChild(svg);

  const world = document.createElementNS(NS, 'g');
  world.setAttribute('id', 'oa-world');
  svg.appendChild(world);

  // Land, lines, labels and float markers are built once per tile. The
  // effect below only changes the selection.
  const labelEls = [];
  const isLive = getDatasetMeta().source.startsWith('live');
  const markersByWmo = []; // one Map<wmo, {g, ring}> per tile
  const floatGroups = []; // one per tile
  const depthGroups = []; // one per tile
  const terminatorUpdaters = [];
  for (const offset of [-width, 0, width]) {
    const tile = document.createElementNS(NS, 'g');
    tile.setAttribute('transform', `translate(${offset},0)`);
    const depthGroup = document.createElementNS(NS, 'g');
    tile.appendChild(depthGroup);
    depthGroups.push(depthGroup);
    drawLand(tile, path, land);
    drawGeographicLines(tile, path, lines, offset);
    labelEls.push(...drawMarineLabels(tile, projection, marine));
    terminatorUpdaters.push(createTerminatorLayer(tile, projection));

    const floatsGroup = document.createElementNS(NS, 'g');
    tile.appendChild(floatsGroup);
    floatGroups.push(floatsGroup);
    markersByWmo.push(new Map());

    world.appendChild(tile);
  }

  // The depths come a moment later; the map is fine without them.
  fetch('/data/depths.json').then(readMapFile).then(({ levels }) => {
    drawDepths(depthGroups, levels, width, height);
  }).catch(() => {});

  let scale = 1; // how big the dots are drawn (see sizeMarkers)
  let unit = 1; // map units per screen pixel, so dots and names keep their size when the window changes
  const place = (m) => m.at.setAttribute('transform', `translate(${m.x},${m.y}) scale(${scale})`);

  function drawFloats(entrance) {
    markersByWmo.forEach((tileMarkers, t) => {
      tileMarkers.clear();
      floatGroups[t].replaceChildren();
      floats.forEach((f, i) => {
        const [x, y] = projection([f.lon, f.lat]);
        const marker = makeFloatMarker(f, bobFor(f, isLive, new Date()));
        if (entrance) {
          // Staggered per float.
          marker.g.classList.add('oa-marker-spawn');
          marker.g.style.animationDelay = `${i * 5}ms`;
        }
        // `at` holds the position and the size (see sizeMarkers); the marker
        // inside it moves with CSS.
        const at = document.createElementNS(NS, 'g');
        at.append(marker.g);
        floatGroups[t].appendChild(at);
        const m = { ...marker, at, x, y, ring: null };
        place(m);
        tileMarkers.set(f.wmo, m);
      });
    });
  }
  drawFloats(true);

  // Recompute the day/night line once a minute, starting now.
  for (const update of terminatorUpdaters) update();
  const terminatorTimer = setInterval(() => {
    for (const update of terminatorUpdaters) update();
  }, 60_000);

  // Dots grow slower than the map when you zoom in, so floats that are
  // close together come apart.
  function sizeMarkers(k) {
    svg.style.setProperty('--oa-text', String(k ** -0.75 * unit)); // map names, in calypso.css
    scale = k ** -0.75 * unit * (container.clientWidth < 700 ? 0.75 : 1);
    for (const tile of markersByWmo) tile.forEach(place);
  }
  const fit = () => {
    if (!container.clientWidth) return;
    unit = 1 / Math.max(container.clientWidth / width, container.clientHeight / height);
    sizeMarkers(zoomTransform(svg).k);
  };
  fit();

  const zoomBehavior = wireZoom(svg, world, width, height, labelEls, sizeMarkers);
  // The reset button: back to the whole world, no float selected.
  const onResetView = () => {
    select(svg).call(zoomBehavior.transform, zoomIdentity);
    selectedFloatId.value = null;
  };
  window.addEventListener('calypso:map-reset', onResetView);

  // The float nearest to the pointer, if it's within reach. Easier to hit
  // than the small dots themselves, above all with a finger.
  function floatAt(event) {
    const pt = new DOMPoint(event.clientX, event.clientY).matrixTransform(world.getScreenCTM().inverse());
    const x = ((pt.x % width) + width) % width;
    const pxPerUnit = world.getScreenCTM().a;
    let best = null;
    let bestD = (event.pointerType === 'touch' || window.matchMedia('(pointer: coarse)').matches ? 24 : 14) / pxPerUnit;
    for (const [wmo, m] of markersByWmo[1]) {
      const dx = Math.abs(m.x - x);
      const d = Math.hypot(Math.min(dx, width - dx), m.y - pt.y);
      if (d < bestD) { bestD = d; best = wmo; }
    }
    return best;
  }
  // (A drag doesn't count as a click.)
  const onClick = (event) => {
    const wmo = floatAt(event);
    if (wmo) pick(selectedFloatId.value === wmo ? null : wmo);
  };
  let hovered = null;
  const hover = (wmo) => {
    if (wmo === hovered) return;
    hovered = wmo;
    svg.style.cursor = wmo ? 'pointer' : '';
    for (const tile of markersByWmo) for (const [id, m] of tile) m.at.classList.toggle('is-hovered', id === wmo);
  };
  const onMove = (event) => {
    if (event.pointerType !== 'touch') hover(event.buttons ? null : floatAt(event));
  };
  const onLeave = () => hover(null);
  // Arrow keys go through the floats from west to east; Enter opens one.
  let aimed = null;
  const onKey = (event) => {
    if (event.key === 'Escape') { selectedFloatId.value = null; return; }
    if (event.key === 'Enter' && aimed) { event.preventDefault(); pick(aimed.wmo); return; }
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step || !floats.length) return;
    event.preventDefault();
    const eastward = [...floats].sort((a, b) => a.lon - b.lon);
    const i = eastward.indexOf(aimed);
    aimed = eastward[i < 0 ? 0 : (i + step + eastward.length) % eastward.length];
    hover(aimed.wmo);
    svg.setAttribute('aria-label', `Float ${aimed.wmo}, ${aimed.surfaceTempC.toFixed(1)} °C at the surface. Enter opens it.`);
    if (zoomTransform(svg).k > 1) select(svg).call(zoomBehavior.translateTo, ...projection([aimed.lon, aimed.lat]));
  };
  svg.addEventListener('click', onClick);
  // The focus ring is for the keyboard only.
  const onPointerDown = () => svg.classList.add('by-pointer');
  const onKeyboard = () => svg.classList.remove('by-pointer');
  svg.addEventListener('pointerdown', onPointerDown);
  svg.addEventListener('keydown', onKeyboard);
  svg.addEventListener('pointermove', onMove);
  svg.addEventListener('pointerleave', onLeave);
  svg.addEventListener('keydown', onKey);

  // Runs when the selected float changes. Returns a disposer so a remount
  // can clean up first.
  const dispose = effect(() => {
    const selected = selectedFloatId.value;

    for (const f of floats) {
      for (const tileMarkers of markersByWmo) {
        const entry = tileMarkers.get(f.wmo);
        const shouldRing = f.wmo === selected;
        // The picked float wobbles on the water (CSS: .is-selected).
        if (shouldRing && !entry.ring) {
          entry.ring = true;
          entry.g.classList.add('is-selected');
          splash(entry.g, 0, 0);
        } else if (!shouldRing && entry.ring) {
          entry.ring = null;
          entry.g.classList.remove('is-selected');
        }
      }
    }
  });

  return {
    svg,
    // The window changed size (or went full screen): the drawing stretches by itself.
    fit,
    // Fades every float that isn't in `found`.
    only: (found) => {
      const wmos = new Set(found.map((f) => f.wmo));
      for (const tile of markersByWmo) for (const [wmo, m] of tile) m.at.classList.toggle('is-faded', !wmos.has(wmo));
    },
    // Moves and recolours the dots of floats that have just surfaced again.
    refresh: (updated) => {
      for (const f of updated) {
        const [x, y] = projection([f.lon, f.lat]);
        for (const tile of markersByWmo) {
          const m = tile.get(f.wmo);
          Object.assign(m, { x, y });
          m.g.querySelector('.oa-float-dot').setAttribute('fill', tempColor(f.surfaceTempC));
          m.g.querySelector('title').textContent = markerTitle(f);
        }
      }
      sizeMarkers(zoomTransform(svg).k);
    },
    dispose: () => {
      dispose();
      clearInterval(terminatorTimer);
      window.removeEventListener('calypso:map-reset', onResetView);
      svg.removeEventListener('click', onClick);
      svg.removeEventListener('pointerdown', onPointerDown);
      svg.removeEventListener('keydown', onKeyboard);
      svg.removeEventListener('pointermove', onMove);
      svg.removeEventListener('pointerleave', onLeave);
      svg.removeEventListener('keydown', onKey);
      select(svg).interrupt().on('.zoom', null).on('wheel.oa-pan', null);
      svg.remove();
    },
  };
}

function readMapFile(response) {
  if (!response.ok) throw new Error(`Map data ${response.status}`);
  return response.json();
}

// Each level lies on top of the one before, so the deeper, the darker. Rings
// are flat lists of lon, lat (scripts/make-depths.mjs).
function drawDepths(groups, levels, width, height) {
  const at = (r, i) => `${(((r[i] + 180) / 360) * width).toFixed(1)} ${(((90 - r[i + 1]) / 180) * height).toFixed(1)}`;
  const outline = (r) => {
    let d = `M${at(r, 0)}`;
    for (let i = 2; i < r.length; i += 2) d += `L${at(r, i)}`;
    return `${d}Z`;
  };
  const html = levels.map((l) => `<path class="oa-depth" fill-rule="evenodd" d="${l.rings.map(outline).join('')}"/>`).join('');
  for (const g of groups) g.innerHTML = html;
}

function drawLand(tile, path, land) {
  const g = document.createElementNS(NS, 'g');
  for (const feature of land.features) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', path(feature));
    p.setAttribute('fill', theme.paper);
    p.setAttribute('stroke', theme.ink);
    p.setAttribute('stroke-width', '0.6');
    p.setAttribute('vector-effect', 'non-scaling-stroke');
    g.appendChild(p);
  }
  tile.appendChild(g);
}

function drawGeographicLines(tile, path, lines, offset) {
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('opacity', '0.55');
  lines.features.forEach((feature, i) => {
    const id = `oa-geoline-${offset}-${i}`;
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('id', id);
    p.setAttribute('d', path(feature));
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', theme.ink);
    p.setAttribute('stroke-width', '0.6');
    p.setAttribute('vector-effect', 'non-scaling-stroke');
    p.setAttribute('stroke-dasharray', '1 3');
    g.appendChild(p);

    // The label follows its own path. For the Date Line, which is split
    // into several pieces, it uses the longest piece; one piece is tiny
    // and would bunch the text up.
    const labelId = `${id}-label`;
    const labelPath = document.createElementNS(NS, 'path');
    labelPath.setAttribute('id', labelId);
    labelPath.setAttribute('d', longestSegmentPath(path, feature));
    labelPath.setAttribute('fill', 'none');
    labelPath.setAttribute('stroke', 'none'); // invisible, only for the label to follow
    g.appendChild(labelPath);

    // No label on the Date Line: it zigzags around islands.
    if (feature.geometry.type === 'MultiLineString') return;
    const text = document.createElementNS(NS, 'text');
    text.setAttribute('class', 'oa-line-name');
    text.setAttribute('font-family', 'inherit');
    text.setAttribute('letter-spacing', '0.04em');
    text.setAttribute('fill', theme.ink);
    const textPath = document.createElementNS(NS, 'textPath');
    textPath.setAttributeNS('http://www.w3.org/1999/xlink', 'href', `#${labelId}`);
    // Spread labels along their lines so they don't stack at the left edge.
    const isVertical = feature.geometry.type === 'MultiLineString';
    textPath.setAttribute('startOffset', isVertical ? '30%' : `${4 + (i % 5) * 17}%`);
    textPath.textContent = feature.properties.name;
    text.appendChild(textPath);
    g.appendChild(text);
  });
  tile.appendChild(g);
}

// Path for a feature's longest piece (the one with the most points).
// Only the Date Line has more than one piece.
function longestSegmentPath(pathGen, feature) {
  if (feature.geometry.type !== 'MultiLineString') {
    // The polar circles are stored east to west, which flips their labels.
    const c = feature.geometry.coordinates;
    if (c.length > 1 && c[0][0] > c[c.length - 1][0]) {
      return pathGen({ type: 'LineString', coordinates: [...c].reverse() });
    }
    return pathGen(feature);
  }
  let best = null;
  let bestPointCount = -1;
  for (const coords of feature.geometry.coordinates) {
    if (coords.length > bestPointCount) {
      bestPointCount = coords.length;
      best = pathGen({ type: 'LineString', coordinates: coords });
    }
  }
  return best;
}

// The 7 oceans always show; the 22 smaller seas appear once zoomed in.
function drawMarineLabels(tile, projection, marine) {
  const els = [];
  for (const feature of marine.features) {
    const [x, y] = projection(feature.geometry.coordinates);
    const text = document.createElementNS(NS, 'text');
    text.setAttribute('x', x);
    text.setAttribute('y', y);
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('class', 'oa-sea-name');
    text.setAttribute('font-family', 'system-ui, sans-serif');
    text.setAttribute('font-style', 'italic');
    text.setAttribute('fill', theme.ink);
    text.dataset.scalerank = feature.properties.scalerank;
    text.textContent = feature.properties.name;
    text.style.opacity = feature.properties.scalerank === 0 ? '0.6' : '0';
    tile.appendChild(text);
    els.push(text);
  }
  return els;
}

// Wheel, drag and pinch zoom. Panning wraps sideways: past one tile
// width it snaps back by exactly one tile, which you can't see because
// the tiles are identical. No vertical wrap; the poles are the edges.
function wireZoom(svg, world, width, height, labelEls, onScale) {
  const behavior = zoom()
    .scaleExtent([1, 8])
    .translateExtent([[-Infinity, 0], [Infinity, height]])
    .filter((event) => {
      // Vertical scroll zooms; sideways swipes pan (handled below).
      if (event.type === 'wheel') return event.deltaX === 0;
      return !event.button;
    })
    .on('zoom', (event) => {
      let { x, y, k } = event.transform;
      const worldPx = width * k;
      if (x > worldPx / 2 || x < -worldPx / 2) {
        x -= Math.round(x / worldPx) * worldPx;
        select(svg).call(behavior.transform, zoomIdentity.translate(x, y).scale(k));
        return;
      }
      world.setAttribute('transform', `translate(${x},${y}) scale(${k})`);
      onScale(k);

      const showMinor = k > 2.5 ? '0.6' : '0';
      for (const el of labelEls) {
        if (el.dataset.scalerank === '1') el.style.opacity = showMinor;
      }
    });
  select(svg).call(behavior).on('dblclick.zoom', null); // two quick clicks pick floats, not zoom

  // Sideways swipes pan through the zoom behavior, so the limits and
  // the wrap still apply.
  select(svg).on('wheel.oa-pan', (event) => {
    if (event.deltaX === 0) return; // zoom behavior's own filter handles this case
    event.preventDefault();
    const k = zoomTransform(svg).k;
    behavior.translateBy(select(svg), -event.deltaX / k, -event.deltaY / k);
  }, { passive: false });
  return behavior;
}

// One float: a dot that bobs, coloured by its surface temperature. Drawn
// around 0,0; createMap puts it in place.
function makeFloatMarker(f, life) {
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('class', 'float-marker');

  // An invisible circle, so the name shows up near the dot too.
  const hit = document.createElementNS(NS, 'circle');
  hit.setAttribute('r', 9);
  hit.setAttribute('fill', 'transparent');
  g.appendChild(hit);

  // The body dips when the float is picked; the dot inside bobs
  // (site/floatLife.js).
  const body = document.createElementNS(NS, 'g');
  body.setAttribute('class', 'oa-float-body');
  const dot = document.createElementNS(NS, 'circle');
  dot.setAttribute('class', 'oa-float-dot');
  dot.setAttribute('r', 4);
  dot.setAttribute('fill', tempColor(f.surfaceTempC));
  dot.setAttribute('stroke', theme.ink);
  dot.setAttribute('stroke-width', '1');
  dot.style.setProperty('--oa-bob-dur', `${life.dur}s`);
  dot.style.setProperty('--oa-bob-amp', String(life.amp));
  dot.style.animationDelay = `${life.delay.toFixed(2)}s`;
  body.appendChild(dot);
  g.appendChild(body);

  const title = document.createElementNS(NS, 'title');
  title.textContent = markerTitle(f);
  g.appendChild(title);

  return { g };
}

const markerTitle = (f) => `Float ${f.wmo}, ${f.surfaceTempC.toFixed(1).replace('-', '−')} °C at the surface`;
