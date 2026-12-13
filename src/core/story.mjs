// Reads a story / lore file into plain text: .md .txt .html .docx (dependency-free; PDF is rejected with advice).
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { inflateRawSync } from 'node:zlib';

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

export function readStory(path) {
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
  if (ext === '.pdf')
    throw new Error(
      'PDF is not supported directly. Export it to .txt/.md/.docx (or copy the text) and try again.',
    );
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
