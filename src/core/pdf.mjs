// Reads the text layer of a PDF into story text: lines rebuilt from positioned glyph runs, running heads,
// footers and page numbers dropped, wrapped lines joined into paragraphs, words split by a hyphen at the
// end of a line rejoined and chapter headings marked with "#". The PDF parser (pdf.js) is loaded only
// when a PDF is read, and never runs scripts embedded in the file.

/** Portuguese / Spanish clitics: "fazer-|lhe" keeps its hyphen when it falls at the end of a line. */
const CLITICS =
  /^(lhes?|lo|la|los|las|no|na|nos|nas|me|te|se|o|a|os|as|vos|mos|to|ta|tos|tas|ia|ias|á|ão|ei|emos|eis)\b/;
const HEADING =
  /^(cap[ií]tulo|chapter|chapitre|kapitel|part[e]?|book|livro|libro)\s+([ivxlcdm]+|\d+|[a-zà-ú]+)\b(?!\s+\p{Ll})|^(pr[oó]logo|prologue|ep[ií]logo|epilogue)\s*$/iu;
const PAGE_NUMBER = /^[-–—\s]*(\d{1,4}|[ivxlcdm]{1,7})[-–—\s]*$/i;

/** Groups a page's text items into lines, top to bottom; each line carries x, right edge, y and size. */
export function pageLines(items) {
  const runs = items
    .filter(it => it.str !== undefined && it.transform)
    .map(it => ({
      str: it.str.normalize('NFKC'),
      x: it.transform[4],
      y: it.transform[5],
      w: it.width || 0,
      size: Math.hypot(it.transform[2], it.transform[3]) || it.height || 10,
    }))
    .filter(r => r.str.trim());
  runs.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const r of runs) {
    const line = lines.find(l => Math.abs(l.y - r.y) < Math.min(l.size, r.size) * 0.5);
    if (line) line.runs.push(r);
    else lines.push({ y: r.y, size: r.size, runs: [r] });
  }
  return lines
    .map(l => {
      l.runs.sort((a, b) => a.x - b.x);
      let text = '',
        end = -Infinity;
      for (const r of l.runs) {
        const gap = r.x - end;
        if (text && gap > r.size * 0.15 && !/\s$/.test(text) && !/^\s/.test(r.str)) text += ' ';
        text += r.str;
        end = Math.max(end, r.x + r.w);
      }
      const size = Math.max(...l.runs.map(r => r.size));
      return { text: text.replace(/\s+/g, ' ').trim(), x: l.runs[0].x, right: end, y: l.y, size };
    })
    .filter(l => l.text)
    .sort((a, b) => b.y - a.y);
}

const median = xs => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};
const shape = t => t.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ');

/** Drops running heads, footers and page numbers: the first / last lines of a page that repeat. */
export function dropFurniture(pages) {
  const counts = new Map();
  const edge = p => [...p.slice(0, 2), ...p.slice(-2)];
  for (const p of pages)
    for (const k of new Set(edge(p).map(l => shape(l.text))))
      counts.set(k, (counts.get(k) || 0) + 1);
  const repeated = k => pages.length >= 4 && counts.get(k) >= Math.max(3, pages.length * 0.25);
  return pages.map(p =>
    p.filter((l, i) => {
      const atEdge = i < 2 || i >= p.length - 2;
      return !(atEdge && (PAGE_NUMBER.test(l.text) || repeated(shape(l.text))));
    }),
  );
}

/** Joins two pieces of a paragraph, rejoining a word split by a hyphen at the end of a line. */
function join(a, b) {
  if (!a) return b;
  const m = a.match(/(\p{L})-$/u);
  if (m && /^\p{Ll}/u.test(b)) return CLITICS.test(b) ? a + b : a.slice(0, -1) + b;
  return `${a} ${b}`;
}

/**
 * Turns the lines of every page into paragraphs. A paragraph ends at a wider gap than the usual line
 * spacing, before an indented line or a dialogue dash, or after a short line that ends a sentence.
 * Lines set larger than the body text, or that read like "Chapter IV", become "# " headings.
 * @param {{text:string,x:number,right:number,y:number,size:number}[][]} pages
 * @returns {string}
 */
export function paragraphs(pages) {
  const all = pages.flat();
  const body = median(all.map(l => l.size)) || 10;
  const left = median(all.map(l => l.x));
  const right =
    median(all.filter(l => l.text.length > 40).map(l => l.right)) ||
    Math.max(...all.map(l => l.right));
  const out = [];
  let para = '',
    heading = null;
  const flush = () => {
    if (para.trim()) out.push(para.trim());
    para = '';
  };
  const endHeading = () => {
    if (heading) out.push(`# ${heading}`);
    heading = null;
  };
  let prev = null;
  for (const page of pages) {
    const gaps = [];
    for (let i = 1; i < page.length; i++) gaps.push(page[i - 1].y - page[i].y);
    const step = median(gaps.filter(g => g > 0)) || body * 1.2;
    page.forEach((l, i) => {
      const big = l.size > body * 1.2;
      const isHeading = (big || HEADING.test(l.text)) && l.text.length < 90;
      if (isHeading) {
        flush();
        heading = heading ? `${heading} — ${l.text}` : l.text;
        prev = null;
        return;
      }
      // a short line right after a "Chapter X" heading is its title
      if (
        heading &&
        HEADING.test(heading) &&
        !heading.includes('—') &&
        l.text.length < 60 &&
        !/[.!?…]$/.test(l.text) &&
        i <= 3
      ) {
        heading += ` — ${l.text}`;
        return;
      }
      endHeading();
      const gap = i > 0 ? page[i - 1].y - l.y : step;
      const indented = l.x > left + body * 0.8;
      const dash = /^[—–]/.test(l.text) || /^-\s/.test(l.text);
      const prevShort = prev && prev.right < right - body * 3 && /[.!?…:»"”)]$/.test(prev.text);
      if (para && (gap > step * 1.45 || indented || dash || prevShort)) flush();
      para = join(para, l.text);
      prev = l;
    });
  }
  flush();
  endHeading();
  return out.join('\n\n') + '\n';
}

/**
 * Extracts the text of a PDF file.
 * @param {Uint8Array} data  the file's bytes
 * @returns {Promise<string>}
 */
export async function readPdf(data) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  let doc;
  try {
    doc = await pdfjs.getDocument({
      data: new Uint8Array(data),
      isEvalSupported: false,
      disableFontFace: true,
      useSystemFonts: false,
      enableXfa: false,
      verbosity: 0,
    }).promise;
  } catch (e) {
    if (e?.name === 'PasswordException')
      throw new Error('This PDF is password-protected. Remove the password and try again.', {
        cause: e,
      });
    throw new Error(`Could not read the PDF: ${e?.message || e}`, { cause: e });
  }
  try {
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      pages.push(pageLines((await page.getTextContent()).items));
      page.cleanup();
    }
    const chars = pages.flat().reduce((s, l) => s + l.text.length, 0);
    if (chars < doc.numPages * 20)
      throw new Error(
        'This PDF has (almost) no text layer: it is probably scanned pages. Run OCR on it first, or export the text to .txt.',
      );
    return paragraphs(dropFurniture(pages));
  } finally {
    await doc.destroy();
  }
}
