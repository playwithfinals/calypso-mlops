import screenfull from 'screenfull';

// Fullscreen via screenfull, which handles browser differences.
export function wireFullscreen() {
  const btn = document.getElementById('oa-fullscreen-btn');
  const target = document.querySelector('.oa-map-window');
  if (!btn || !target || !screenfull.isEnabled) return;

  const onClick = () => screenfull.toggle(target);
  btn.addEventListener('click', onClick);
  return () => btn.removeEventListener('click', onClick);
}

// Tells boot.js when fullscreen changes so the map can rebuild at the
// new size (the SVG viewBox is set at build time).
export function onFullscreenChange(callback) {
  if (screenfull.isEnabled) {
    screenfull.on('change', callback);
    return () => screenfull.off('change', callback);
  }
  return () => {};
}
