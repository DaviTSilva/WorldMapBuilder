// Reads a story / lore file into plain text: .md .txt .html .docx (dependency-free) and .pdf (text layer,
// through pdf.js: see pdf.mjs).
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { readPdf } from './pdf.mjs';

function unzipEntry(buf, wanted) {
  // Minimal ZIP reader: find the End Of Central Directory record, walk the central directory to the wanted entry.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--)
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw new Error('Not a valid .docx (zip) file.');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    const method = buf.readUInt16LE(p + 10),
      csize = buf.readUInt32LE(p + 20),
      nlen = buf.readUInt16LE(p + 28),
      xlen = buf.readUInt16LE(p + 30),
      clen = buf.readUInt16LE(p + 32),
      off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    if (name === wanted) {
      const lh = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
      const data = buf.subarray(lh, lh + csize);
      return method === 0 ? data : inflateRawSync(data);
    }
    p += 46 + nlen + xlen + clen;
  }
  throw new Error(`"${wanted}" not found in the file.`);
}

const decode = s =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&amp;/g, '&');

/**
 * @param {string} path
 * @returns {Promise<string>}
 */
export async function readStory(path) {
  const ext = extname(path).toLowerCase();
  if (ext === '.docx') {
    const xml = unzipEntry(readFileSync(path), 'word/document.xml').toString('utf8');
    return decode(
      xml
        .replace(/<\/w:p>/g, '\n')
        .replace(/<w:tab\/>/g, '\t')
        .replace(/<w:br[^>]*\/>/g, '\n')
        .replace(/<[^>]+>/g, ''),
    );
  }
  if (ext === '.pdf') return readPdf(readFileSync(path));
  const raw = readFileSync(path, 'utf8').replace(/^\uFEFF/, ''); // drop a UTF-8 byte-order mark
  if (ext === '.html' || ext === '.htm')
    return decode(
      raw
        .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
        .replace(/<\/(p|div|h\d|li|br)>/gi, '\n')
        .replace(/<[^>]+>/g, ''),
    );
  return raw;
}

/** Extensions read when a folder is given as a story source. */
export const STORY_EXTENSIONS = ['.md', '.markdown', '.txt', '.html', '.htm', '.docx', '.pdf'];

/**
 * Expands story sources into a sorted list of files: files are kept as given, folders contribute every
 * supported file inside them (recursively, skipping hidden folders and node_modules).
 * @param {string[]} sources
 * @returns {string[]}
 */
export function expandSources(sources) {
  const files = [];
  const walk = dir => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (STORY_EXTENSIONS.includes(extname(entry.name).toLowerCase())) files.push(full);
    }
  };
  for (const source of sources) {
    if (!existsSync(source)) throw new Error(`Story source not found: ${source}`);
    if (statSync(source).isDirectory()) walk(source);
    else files.push(source);
  }
  if (!files.length) throw new Error(`No story files (${STORY_EXTENSIONS.join(' ')}) found.`);
  return [...new Set(files)];
}

/**
 * Joins several documents into one story. Each part is introduced by a heading naming its file, so the
 * language model can tell a world bible from a chapter or a geography note.
 * @param {{ name: string, text: string }[]} parts
 */
export function joinStories(parts) {
  if (parts.length === 1) return parts[0].text;
  return parts
    .map(
      ({ name, text }) => `<!-- source: ${name} -->\n# [Source file: ${name}]\n\n${text.trim()}\n`,
    )
    .join('\n---\n\n');
}
