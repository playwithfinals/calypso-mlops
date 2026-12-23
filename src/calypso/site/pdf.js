import { strToU8, zlibSync } from 'fflate';
import lm from './pdfFonts.json';
import { rgb as parts255 } from './png.js';

// Writes a PDF report that looks like a LaTeX paper: its font (Latin Modern,
// from pipeline/make_pdf_fonts.py), numbered sections, ruled tables, figures
// with captions, references and links. Knows nothing about floats.
//
// Text can hold *italic* and **bold** words, and links: [words](https://…), a bare
// https://…, or [3], which leads to the third reference.

const CODE = new Map([...lm.chars].map((c, i) => [c, i + 32]));
const codes = (t) => [...String(t)].map((c) => CODE.get(c) ?? CODE.get(c.normalize('NFD')[0]) ?? CODE.get('?'));
const str = (t) => `<${codes(t).map((c) => c.toString(16).padStart(2, '0')).join('')}>`;
const textWidth = (t, size, font = 'F1') => (codes(t).reduce((n, c) => n + lm.fonts[font].widths[c - 32], 0) / 1000) * size;

const MARK = /\[([^\]]+)\]\((https?:[^\s)]+)\)|(https?:\/\/[^\s)]*[^\s).,;:])|\[(\d+)\]|\*\*([^*]+)\*\*|\*([^*]+)\*/g;
// The text as it is read, and which parts of it lead somewhere or look different.
function parse(t) {
  let plain = '';
  let end = 0;
  const marks = [];
  for (const m of String(t).matchAll(MARK)) {
    plain += t.slice(end, m.index);
    const words = m[1] ?? m[5] ?? m[6] ?? m[0];
    marks.push({ from: plain.length, to: plain.length + words.length, url: m[2] ?? m[3], ref: m[4] && Number(m[4]), font: m[5] ? 'F2' : m[6] ? 'F3' : 'F1' });
    plain += words;
    end = m.index + m[0].length;
  }
  return { plain: plain + String(t).slice(end), marks };
}
// Letters a to b of a text, cut where the look changes.
function runs({ plain, marks }, a, b) {
  const out = [];
  let done = a;
  for (const m of marks) {
    const [from, to] = [Math.max(a, m.from), Math.min(b, m.to)];
    if (from >= to) continue;
    if (from > done) out.push({ t: plain.slice(done, from), font: 'F1' });
    out.push({ ...m, t: plain.slice(from, to) });
    done = to;
  }
  if (done < b) out.push({ t: plain.slice(done, b), font: 'F1' });
  return out;
}
const runsWidth = (p, a, b, size) => runs(p, a, b).reduce((n, r) => n + textWidth(r.t, size, r.font), 0);

// The lines a text breaks into, each as its first and last letter.
function wrap(t, size, width) {
  const p = parse(t);
  const lines = [];
  let from = 0;
  let to = 0;
  for (const word of p.plain.split(' ')) {
    const next = (to ? to + 1 : 0) + word.length;
    if (to > from && runsWidth(p, from, next, size) > width) { lines.push([from, to]); from = to + 1; }
    to = next;
  }
  return to > from ? [...lines, [from, to]] : lines;
}

// A drawing (charts.js) as PDF shapes, its top left corner at (x, top).
function shapes({ items }, x, top, k, images) {
  const n = (v) => Number(v.toFixed(2));
  const at = (l, i) => `${n(x + l[i] * k)} ${n(top - l[i + 1] * k)}`;
  const rgb = (hex) => [1, 3, 5].map((i) => n(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');
  const out = [];
  for (const i of items) {
    if (i.image) {
      const [a, b, c, d] = i.at;
      images.push(i.image);
      out.push(`q ${n((c - a) * k)} 0 0 ${n((d - b) * k)} ${n(x + a * k)} ${n(top - d * k)} cm /I${images.length} Do Q`);
    } else if (i.lines) {
      out.push('q 1 j');
      if (i.box) { const [a, b, c, d] = i.box; out.push(`${n(x + a * k)} ${n(top - d * k)} ${n((c - a) * k)} ${n((d - b) * k)} re W n`); }
      if (i.fill) out.push(`${rgb(i.fill)} rg`);
      if (i.stroke) out.push(`${rgb(i.stroke)} RG ${n((i.width ?? 0.5) * k)} w`);
      for (const l of i.lines) {
        let d = `${at(l, 0)} m`;
        for (let p = 2; p < l.length; p += 2) d += ` ${at(l, p)} l`;
        out.push(i.fill || i.close ? `${d} h` : d);
      }
      out.push(i.fill && i.stroke ? 'B Q' : i.fill ? 'f Q' : 'S Q');
    } else {
      const size = i.size * k;
      const back = { middle: 0.5, end: 1 }[i.anchor] ?? 0;
      const shift = textWidth(i.text, size) * back;
      const [px, py] = [x + i.x * k, top - i.y * k];
      out.push(i.turn
        ? `BT /F1 ${n(size)} Tf 0 1 -1 0 ${n(px)} ${n(py - shift)} Tm ${str(i.text)} Tj ET`
        : `BT /F1 ${n(size)} Tf ${n(px - shift)} ${n(py)} Td ${str(i.text)} Tj ET`);
    }
  }
  return out;
}

// `blocks` come one after the other: { title, lines } centred, { abstract },
// { heading, plain? } (plain: without a number), { text, size? }, { table: { caption, groups?, head?, rows, left? } },
// { drawings } (charts.js, two across) and { references }. Sections, tables and figures number themselves.
export function toPdf({ title, blocks }) {
  const W = 595, H = 842, M = 62, TOP = H - 44, LOW = 52;
  const WIDE = W - 2 * M;
  const text = (x, y, t, size, font = 'F1', space = 0) => `0 g BT /${font} ${size} Tf ${space.toFixed(3)} Tw ${x.toFixed(2)} ${y.toFixed(2)} Td ${str(t)} Tj ET`;
  const centred = (x, y, t, size, font) => text(x - textWidth(t, size, font) / 2, y, t, size, font);
  const rule = (x1, x2, y, w) => `0 G ${w} w ${x1.toFixed(2)} ${y.toFixed(2)} m ${x2.toFixed(2)} ${y.toFixed(2)} l S`;
  const pages = [[]];
  const areas = []; // the links: { page, box, url or ref }
  const refs = []; // where each reference is: { page, y }
  const images = [];
  let y = TOP;
  const put = (...ops) => { for (const o of ops) pages.at(-1).push(o); };
  // Drawings that don't fit on a page with text get the next page to themselves,
  // and the text goes on in the meantime, as in LaTeX.
  let held = null;
  const room = (tall) => {
    if (y - tall >= LOW) return;
    if (held) pages.push(held);
    held = null;
    pages.push([]);
    y = TOP;
  };
  // Lines of equal length, except the last.
  const paragraph = (t, x, top, size, width, lead, even = true) => {
    const p = parse(t);
    const lines = wrap(t, size, width);
    return lines.map(([a, b], i) => {
      const gaps = p.plain.slice(a, b).split(' ').length - 1;
      const space = even && i < lines.length - 1 && gaps ? (width - runsWidth(p, a, b, size)) / gaps : 0;
      return line(p, a, b, x, top - size - i * lead, size, space);
    });
  };
  // One line of a text, with its links in blue.
  const line = (p, a, b, x, at, size, space = 0) => {
    const ops = [];
    let left = x;
    for (const { t, font, url, ref } of runs(p, a, b)) {
      const right = left + textWidth(t, size, font) + (t.split(' ').length - 1) * space;
      if (url || ref) areas.push({ page: pages.length - 1, box: [left, at - 2, right, at + size * 0.8], url, ref });
      ops.push(`${url || ref ? '0.1 0.33 0.5 rg' : '0 g'} /${font} ${size} Tf ${str(t)} Tj`);
      left = right;
    }
    return `BT ${space.toFixed(3)} Tw ${x.toFixed(2)} ${at.toFixed(2)} Td ${ops.join(' ')} ET 0 g`;
  };
  // A small wave with a scallop shell on it, calypso's mark.
  const wave = (top) => {
    const mid = W / 2;
    const at = (x, y) => `${x.toFixed(2)} ${y.toFixed(2)}`;
    const swell = (from) => {
      let d = `${at(from, top)} m`;
      for (let k = 0; k < 4; k++) d += ` ${at(from + k * 18 + 6, top + 4)} ${at(from + k * 18 + 12, top - 4)} ${at(from + k * 18 + 18, top)} c`;
      return d;
    };
    const rib = (k, far) => { const a = (Math.PI * (0.12 + 0.76 * k)); return at(mid + Math.cos(a) * far, top - 4 + Math.sin(a) * far); };
    const rim = Array.from({ length: 43 }, (_, k) => rib(k / 42, 10 + 0.7 * Math.abs(Math.sin((k / 42) * 7 * Math.PI))));
    return [
      `q 1 J 0.5 0.72 0.76 RG 1 w ${swell(mid - 86)} ${swell(mid + 14)} S`,
      `0.95 0.86 0.83 rg 0.73 0.56 0.53 RG 0.6 w 1 j ${at(mid, top - 4)} m ${rim.map((p) => `${p} l`).join(' ')} h B`,
      `${[1, 2, 3, 4, 5, 6].map((k) => `${rib(k / 7, 2.5)} m ${rib(k / 7, 9)} l`).join(' ')} S Q`,
    ];
  };
  // All the drawings together, two side by side, drawn smaller if `space` asks for it.
  const figures = (drawings, space) => {
    const gap = 34;
    const width = (WIDE - gap) / 2;
    const pairs = [];
    for (let d = 0; d < drawings.length; d += 2) pairs.push(drawings.slice(d, d + 2).map((p, n) => {
      const said = `**Figure ${d + n + 1}:** *${p.title}.* ${p.caption}`;
      return { p, said, words: wrap(said, 8, width).length * 9.5 };
    }));
    // One without a partner has its words beside it.
    const under = (pair) => (pair.length === 1 ? 0 : 5 + Math.max(...pair.map((f) => f.words)));
    const fixed = pairs.reduce((sum, pair) => sum + under(pair), (pairs.length - 1) * 11);
    const heights = pairs.reduce((sum, pair) => sum + Math.max(...pair.map((f) => f.p.h)), 0);
    const full = width / drawings[0].w;
    const k = Math.min(full, (space - fixed) / heights);
    return {
      fits: k > full * 0.85,
      tall: fixed + heights * k,
      ops: (from) => {
        const out = [];
        let top = from;
        for (const pair of pairs) {
          pair.forEach(({ p, said }, n) => {
            const x = M + n * (width + gap);
            const words = pair.length === 1 ? [x + width + gap, top - 34 * k] : [x, top - p.h * k - 5];
            out.push('0 g 0 Tw', ...shapes(p, x + (width - p.w * k) / 2, top, k, images), ...paragraph(said, ...words, 8, width, 9.5));
          });
          top -= Math.max(...pair.map((f) => f.p.h)) * k + under(pair) + 11;
        }
        return out;
      },
    };
  };
  let section = 0, tables = 0;

  for (const b of blocks) {
    if (b.title) {
      put(centred(W / 2, y - 18, b.title, 17));
      y -= 38;
      for (const l of b.lines) {
        const p = parse(l);
        put(line(p, 0, p.plain.length, (W - runsWidth(p, 0, p.plain.length, 11)) / 2, y - 10, 11));
        y -= 16;
      }
      put(...wave(y - 9));
      y -= 26;
    }
    if (b.heading) {
      room(92); // never a heading alone at the bottom
      if (b.plain) put(text(M, y - 13, b.heading, 13, 'F2'));
      else put(text(M, y - 13, `${++section}`, 13, 'F2'), text(M + 20, y - 13, b.heading, 13, 'F2'));
      y -= 25;
    }
    if (b.abstract) {
      const inner = WIDE - 56;
      put(centred(W / 2, y - 9, 'Abstract', 9, 'F2'));
      y -= 16;
      put(...paragraph(b.abstract, M + 28, y, 9, inner, 11.2));
      y -= wrap(b.abstract, 9, inner).length * 11.2 + 16;
    }
    for (const r of b.references ?? []) {
      const inner = WIDE - 20;
      const tall = wrap(r, 8.5, inner).length * 10.5;
      room(tall);
      refs.push({ page: pages.length - 1, y });
      const n = `[${refs.length}]`;
      put(text(M + 14 - textWidth(n, 8.5), y - 8.5, n, 8.5), ...paragraph(r, M + 20, y, 8.5, inner, 10.5, false));
      y -= tall + 3.5;
    }
    if (b.text) {
      const size = b.size ?? 10;
      const lines = wrap(b.text, size, WIDE).length * size * 1.25;
      room(lines);
      put(...paragraph(b.text, M, y, size, WIDE, size * 1.25));
      y -= lines + 7;
    }
    if (b.table) {
      const { caption, groups = [], head = [], rows, left: flush } = b.table;
      const said = `**Table ${++tables}:** ${caption}`;
      const captions = wrap(said, 9, WIDE);
      const widths = rows[0].map((_, c) => Math.max(...[head[c] ?? '', ...rows.map((r) => r[c])].map((t) => { const p = parse(t); return runsWidth(p, 0, p.plain.length, 9.5); })) + 18);
      const wide = widths.reduce((a, w) => a + w, 0);
      const left = (W - wide) / 2;
      const edges = widths.reduce((e, w) => [...e, e.at(-1) + w], [left]);
      room(captions.length * 11 + (rows.length + 2) * 15 + 18);
      if (captions.length === 1) {
        const p = parse(said);
        put(line(p, 0, p.plain.length, (W - runsWidth(p, 0, p.plain.length, 9)) / 2, y - 9, 9));
      }
      else put(...paragraph(said, M, y, 9, WIDE, 11));
      y -= captions.length * 11 + 7;
      put(rule(left, left + wide, y, 0.9));
      if (groups.length) {
        for (const [name, from, to] of groups) {
          put(centred((edges[from] + edges[to + 1]) / 2, y - 12, name, 9.5), rule(edges[from] + 5, edges[to + 1] - 5, y - 16.5, 0.4));
        }
        y -= 17;
      }
      const row = (cells) => {
        cells.forEach((t, c) => {
          const p = parse(t);
          const all = p.plain.length;
          put(line(p, 0, all, flush ? edges[c] + 9 : (edges[c] + edges[c + 1] - runsWidth(p, 0, all, 9.5)) / 2, y - 12, 9.5));
        });
        y -= flush ? 12.5 : 15;
      };
      if (head.length) {
        row(head);
        y -= 2;
        put(rule(left, left + wide, y, 0.5));
      }
      rows.forEach(row);
      y -= 3;
      put(rule(left, left + wide, y, 0.9));
      y -= 20;
    }
    if (b.drawings?.length) {
      const all = figures(b.drawings, (pages.at(-1).length ? y : TOP) - LOW);
      if (all.fits) { put(...all.ops(y)); y -= all.tall + 11; }
      else held = figures(b.drawings, TOP - LOW).ops(TOP);
    }
  }
  if (held) pages.push(held);
  if (pages.length > 1) pages.forEach((p, n) => p.push(centred(W / 2, 30, `${n + 1}`, 10)));

  const stream = (bytes, more = '') => {
    const body = zlibSync(bytes);
    return joined([strToU8(`<< ${more}/Length ${body.length} /Filter /FlateDecode >>\nstream\n`), body, strToU8('\nendstream')]);
  };
  const hex = (n, digits) => n.toString(16).padStart(digits, '0');
  const last = lm.chars.length + 31;
  // What each code means, so text can be searched and copied.
  const names = [...CODE].map(([c, code]) => `<${hex(code, 2)}> <${hex(c.charCodeAt(0), 4)}>`);
  const meaning = [`/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /lm def /CMapType 2 def 1 begincodespacerange <00> <ff> endcodespacerange`];
  for (let i = 0; i < names.length; i += 100) meaning.push(`${Math.min(100, names.length - i)} beginbfchar`, ...names.slice(i, i + 100), 'endbfchar');
  meaning.push('endcmap CMapName currentdict /CMap defineresource pop end end');
  // Objects 1 to 4, then three for each font, one for each image, two for each page.
  const fonts = Object.entries(lm.fonts);
  const IMAGES = 5 + fonts.length * 3;
  const FIRST = IMAGES + images.length;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R /Lang (en) >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, n) => `${FIRST + n * 2} 0 R`).join(' ')}] >>`,
    `<< /Title (${title.replace(/[^\x20-\x7e]|[\\()]/g, '')}) /Creator (calypso) >>`,
  ].map((o) => strToU8(o));
  objects.push(stream(strToU8(meaning.join('\n'))));
  fonts.forEach(([, f], n) => {
    const at = 5 + n * 3;
    objects.push(
      strToU8(`<< /Type /Font /Subtype /Type1 /BaseFont /${f.name} /FirstChar 32 /LastChar ${last} /Widths [${f.widths.join(' ')}] /Encoding << /Type /Encoding /Differences [32 ${f.glyphs.map((g) => `/${g}`).join(' ')}] >> /FontDescriptor ${at + 1} 0 R /ToUnicode 4 0 R >>`),
      strToU8(`<< /Type /FontDescriptor /FontName /${f.name} /Flags ${f.slant ? 70 : 6} /FontBBox [${f.box.join(' ')}] /ItalicAngle ${f.slant} /Ascent ${f.up} /Descent ${f.down} /CapHeight 683 /StemV 69 /FontFile3 ${at + 2} 0 R >>`),
      stream(Uint8Array.from(atob(f.cff), (c) => c.charCodeAt(0)), '/Subtype /Type1C '),
    );
  });
  for (const { w, h, pixels, colours } of images) {
    const palette = colours.flatMap(parts255).map((v) => hex(v, 2)).join('');
    objects.push(stream(pixels, `/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /BitsPerComponent 8 /ColorSpace [/Indexed /DeviceRGB ${colours.length - 1} <${palette}>] `));
  }
  const pictures = images.map((_, n) => `/I${n + 1} ${IMAGES + n} 0 R`).join(' ');
  const used = fonts.map(([key], n) => `/${key} ${5 + n * 3} 0 R`).join(' ');
  const number = (v) => Number(v.toFixed(2));
  const annots = (page) => areas.filter((a) => a.page === page && (a.url || refs[a.ref - 1])).map(({ box, url, ref }) => {
    const to = refs[ref - 1];
    const go = url ? `/A << /S /URI /URI (${url.replace(/[\\()]/g, '\\$&')}) >>` : `/Dest [${FIRST + to.page * 2} 0 R /XYZ 0 ${number(to.y + 6)} null]`;
    return `<< /Type /Annot /Subtype /Link /Rect [${box.map(number).join(' ')}] /Border [0 0 0] ${go} >>`;
  }).join(' ');
  pages.forEach((p, n) => {
    objects.push(
      strToU8(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << ${used} >> /XObject << ${pictures} >> >> /Annots [${annots(n)}] /Contents ${FIRST + 1 + n * 2} 0 R >>`),
      stream(strToU8(p.join('\n'))),
    );
  });
  const parts = [strToU8('%PDF-1.4\n')];
  let at = parts[0].length;
  const offsets = objects.map((o, n) => {
    const s = joined([strToU8(`${n + 1} 0 obj\n`), o, strToU8('\nendobj\n')]);
    parts.push(s);
    const from = at;
    at += s.length;
    return from;
  });
  parts.push(strToU8(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${at}\n%%EOF\n`));
  return joined(parts);
}

function joined(chunks) {
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
