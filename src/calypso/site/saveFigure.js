// A drawing on the page as a PNG: a copy with its styles and the reading font
// put inside it, on the page's own background.
const STYLES = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'visibility', 'display', 'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-anchor', 'dominant-baseline', 'paint-order', 'transform', 'transform-origin', 'transform-box', 'stop-color', 'stop-opacity', 'filter', 'clip-path', 'mix-blend-mode'];

async function readingFont() {
  const file = await fetch('/fonts/commissioner-normal-latin.woff2').then((r) => r.blob());
  const url = await new Promise((done) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result);
    reader.readAsDataURL(file);
  });
  return `@font-face { font-family: 'Commissioner'; font-weight: 300 700; src: url(${url}) format('woff2'); }`;
}

// `pose` sets the moving drawing to the frame to save, and returns a function
// that lets it go on.
export async function figureToPng(svg, pose, width = 2400) {
  const font = await readingFont().catch(() => '');
  svg.classList.add('is-still'); // no colour caught halfway through a fade
  const goOn = pose();
  const copy = svg.cloneNode(true);
  const from = [svg, ...svg.querySelectorAll('*')];
  [copy, ...copy.querySelectorAll('*')].forEach((el, i) => {
    const style = getComputedStyle(from[i]);
    el.setAttribute('style', STYLES.map((k) => `${k}:${style.getPropertyValue(k)}`).join(';'));
  });
  const background = getComputedStyle(document.body).backgroundColor;
  goOn();
  svg.classList.remove('is-still');
  const { width: w, height: h } = svg.viewBox.baseVal;
  const height = Math.round((width * h) / w);
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('width', width);
  copy.setAttribute('height', height);
  copy.insertAdjacentHTML('afterbegin', `<style>${font}</style>`);

  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
  await img.decode();
  const c = document.createElement('canvas');
  Object.assign(c, { width, height });
  const ctx = c.getContext('2d');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return new Promise((done) => c.toBlob(done, 'image/png'));
}
