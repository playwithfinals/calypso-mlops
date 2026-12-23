import { strToU8, zlibSync } from 'fflate';

// A small picture with numbered colours as a PNG: { w, h, pixels, colours },
// where `pixels` holds one colour number each and `colours` is a list of hex.
const crc = (bytes) => {
  let c = ~0;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return ~c >>> 0;
};
const u32 = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const chunk = (type, data) => {
  const body = [...strToU8(type), ...data];
  return [...u32(data.length), ...body, ...u32(crc(body))];
};
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export function pngUrl({ w, h, pixels, colours }) {
  const rows = new Uint8Array((w + 1) * h); // each row starts with "no filter"
  for (let y = 0; y < h; y++) rows.set(pixels.subarray(y * w, (y + 1) * w), y * (w + 1) + 1);
  const bytes = [
    137, 80, 78, 71, 13, 10, 26, 10,
    ...chunk('IHDR', [...u32(w), ...u32(h), 8, 3, 0, 0, 0]),
    ...chunk('PLTE', colours.flatMap(rgb)),
    ...chunk('IDAT', zlibSync(rows)),
    ...chunk('IEND', []),
  ];
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return `data:image/png;base64,${btoa(s)}`;
}
