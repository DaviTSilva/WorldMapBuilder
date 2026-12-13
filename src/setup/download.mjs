// Resumable, parallel (range-request) file downloader with progress. Works with Hugging Face (and HF mirrors via HF_ENDPOINT).
import https from 'node:https';
import http from 'node:http';
import {
  openSync,
  closeSync,
  writeSync,
  existsSync,
  statSync,
  renameSync,
  readFileSync,
  writeFileSync,
  unlinkSync,
  ftruncateSync,
} from 'node:fs';

const CHUNK = 64 * 1024 * 1024;
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function mirror(url) {
  const ep = process.env.HF_ENDPOINT;
  return ep ? url.replace('https://huggingface.co', ep.replace(/\/$/, '')) : url;
}
// node:https is ~20x faster than the built-in fetch for big files on many networks, so the transport is explicit.
const agent = new https.Agent({ keepAlive: true, maxSockets: 16 });
function request(url, { method = 'GET', range, onData, hops = 0 } = {}) {
  return new Promise((resolveP, reject) => {
    const u = new URL(url),
      lib = u.protocol === 'http:' ? http : https;
    const h = { ...headers(), 'user-agent': 'WorldMapBuilder' };
    if (range) h.Range = range;
    const req = lib.request(
      u,
      { method, headers: h, agent: u.protocol === 'http:' ? undefined : agent },
      res => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          if (hops > 8) return reject(new Error('too many redirects'));
          return resolveP(
            request(new URL(res.headers.location, url).href, {
              method,
              range,
              onData,
              hops: hops + 1,
            }),
          );
        }
        if (onData && (res.statusCode === 206 || res.statusCode === 200)) res.on('data', onData);
        else res.resume();
        res.on('end', () => resolveP({ status: res.statusCode, headers: res.headers }));
        res.on('error', reject);
      },
    );
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('timeout')));
    req.end();
  });
}
const headers = () =>
  process.env.HF_TOKEN ? { authorization: `Bearer ${process.env.HF_TOKEN}` } : {};

export async function download(
  url,
  dest,
  { size, connections = 6, label = dest, onProgress } = {},
) {
  url = mirror(url);
  if (existsSync(dest) && (!size || statSync(dest).size === size)) return { skipped: true };
  const part = dest + '.part',
    meta = dest + '.part.json';
  if (!size) {
    const h = await request(url, { method: 'HEAD' });
    if (h.status !== 200) throw new Error(`HEAD ${url} -> ${h.status}`);
    size = Number(h.headers['content-length']);
  }
  const n = Math.ceil(size / CHUNK);
  let done = new Set();
  if (existsSync(part) && existsSync(meta)) {
    try {
      const m = JSON.parse(readFileSync(meta, 'utf8'));
      if (m.size === size) done = new Set(m.done);
    } catch {}
  }
  const fd = openSync(part, existsSync(part) ? 'r+' : 'w');
  if (statSync(part).size !== size) ftruncateSync(fd, size);
  let got = done.size * CHUNK;
  got = Math.min(got, size);
  const t0 = Date.now(),
    base = got;
  const queue = [...Array(n).keys()].filter(i => !done.has(i));
  const tick = () =>
    onProgress?.({ got, size, rate: (got - base) / Math.max(1, (Date.now() - t0) / 1000), label });
  const saveMeta = () => writeFileSync(meta, JSON.stringify({ size, done: [...done] }));

  async function worker() {
    while (queue.length) {
      const i = queue.shift(),
        a = i * CHUNK,
        b = Math.min(size - 1, a + CHUNK - 1);
      for (let attempt = 1; ; attempt++) {
        let counted = 0;
        try {
          let pos = a;
          const r = await request(url, {
            range: `bytes=${a}-${b}`,
            onData: buf => {
              writeSync(fd, buf, 0, buf.length, pos);
              pos += buf.length;
              counted += buf.length;
              got += buf.length;
              tick();
            },
          });
          if (r.status !== 206 && !(r.status === 200 && n === 1))
            throw new Error(`HTTP ${r.status}`);
          if (pos !== b + 1) throw new Error('short read');
          done.add(i);
          saveMeta();
          break;
        } catch (e) {
          got -= counted;
          if (attempt >= 6)
            throw new Error(`download failed for ${label} (chunk ${i}): ${e.message}`, {
              cause: e,
            });
          await sleep(1500 * attempt);
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(connections, queue.length || 1) }, worker));
  closeSync(fd);
  if (statSync(part).size !== size) throw new Error(`size mismatch for ${label}`);
  renameSync(part, dest);
  try {
    unlinkSync(meta);
  } catch {}
  return { skipped: false };
}

export const fmtBytes = b =>
  b >= 1e9 ? (b / 1e9).toFixed(2) + ' GB' : (b / 1e6).toFixed(0) + ' MB';
