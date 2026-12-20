// Shared test setup: every test file works in its own temporary projects folder.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

process.env.WMB_PROJECTS ??= mkdtempSync(resolve(tmpdir(), 'wmb-test-'));

export const EXAMPLE_DIR = resolve(import.meta.dirname, '..', 'examples', 'vesper');
export const exampleWorld = () =>
  JSON.parse(readFileSync(resolve(EXAMPLE_DIR, 'world.json'), 'utf8'));

/** A small terrain plan used by the terrain tests. */
export const PLAN = {
  masses: [
    {
      id: 'north',
      spine: [
        [20, 15],
        [50, 12],
        [80, 16],
      ],
      width: [14, 18, 12],
      rough: 0.5,
      beyondFrame: true,
    },
    { id: 'isle', spine: [[12, 40]], width: 8 },
  ],
  ranges: [
    {
      name: 'Spine',
      spine: [
        [40, 10],
        [60, 12],
      ],
      height: 0.9,
    },
  ],
  rivers: [{ name: 'Long', source: [55, 14] }],
  features: [
    { type: 'delta', river: 'Long', channels: 5 },
    { type: 'reef_belt', around: 'isle', distance: 2 },
    { type: 'bay', at: [50, 20], size: 3 },
  ],
  climate: { latTop: 60, latBottom: 10 },
};

/**
 * Writes a small PDF: each page is a list of [x, y, size, text] lines set in Helvetica.
 * @param {[number, number, number, string][][]} pages
 */
export function makePdf(pages) {
  const objs = [];
  const add = body => objs.push(body) && objs.length;
  const catalog = add(''),
    tree = add(''),
    font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const kids = [];
  for (const lines of pages) {
    const esc = s => s.replace(/[\\()]/g, m => '\\' + m);
    const ops = lines
      .map(([x, y, size, t]) => `BT /F1 ${size} Tf ${x} ${y} Td (${esc(t)}) Tj ET`)
      .join('\n');
    const content = add(
      `<< /Length ${Buffer.byteLength(ops, 'latin1')} >>\nstream\n${ops}\nendstream`,
    );
    kids.push(
      add(
        `<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 420 600] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`,
      ),
    );
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${tree} 0 R >>`;
  objs[tree - 1] =
    `<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n';
  const offsets = objs.map((body, i) => {
    const at = Buffer.byteLength(out, 'latin1');
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
