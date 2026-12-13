// Rasterisation without a browser: SVG -> PNG / RGBA pixels through resvg (a prebuilt native binary),
// plus a tiny PNG encoder for pixel buffers that were post-processed in JS (the hill-shaded sketch).
import { Resvg } from '@resvg/resvg-js';
import { writeFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync, crc32 as nativeCrc32 } from 'node:zlib';
import { ROOT } from '../core/config.mjs';

/** Optional bundled fonts (assets/fonts/*.ttf|otf) so the PNG looks the same on every machine. */
function fontFiles() {
  const dir = resolve(ROOT, 'assets', 'fonts');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter(f => /\.(ttf|otf)$/i.test(f))
    .map(f => resolve(dir, f));
}

export function svgToPngBuffer(svg, { width } = {}) {
  const renderer = new Resvg(svg, {
    fitTo: width ? { mode: 'width', value: width } : { mode: 'original' },
    font: { loadSystemFonts: true, fontFiles: fontFiles(), defaultFontFamily: 'Georgia' },
    background: 'rgba(0,0,0,0)',
  });
  return renderer.render().asPng();
}

export function svgToPng(svg, outPath, options) {
  writeFileSync(outPath, svgToPngBuffer(svg, options));
  return outPath;
}

/** Renders an SVG (no text) to raw RGBA pixels. */
export function svgToPixels(svg) {
  const image = new Resvg(svg, {
    fitTo: { mode: 'original' },
    font: { loadSystemFonts: false },
  }).render();
  return { w: image.width, h: image.height, data: Buffer.from(image.pixels) };
}

// ---- minimal PNG encoder (8-bit RGBA, filter 0) ----------------------------------------------------

const crc32 = nativeCrc32 ? buf => nativeCrc32(buf) >>> 0 : softwareCrc32; // zlib.crc32: Node >= 20.15

let crcTable = null;
function softwareCrc32(buf) {
  crcTable ??= Uint32Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

export function encodePng(width, height, rgba) {
  const stride = width * 4 + 1; // each scanline starts with its filter-type byte (0 = none)
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++)
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // colour type: RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw, { level: 4 })), // level 4: ~3x faster than 9, ~5 % larger
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
