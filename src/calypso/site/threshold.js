// The "Open the map" button in the intro: scrolls to the map's section, so its
// heading, text and the map are all on the screen, under the menu.
export function wireThresholdNav() {
  const button = document.getElementById('oa-dive-in');
  const onClick = () => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('oa-atlas').scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
  };
  button?.addEventListener('click', onClick);
  return () => button?.removeEventListener('click', onClick);
}
