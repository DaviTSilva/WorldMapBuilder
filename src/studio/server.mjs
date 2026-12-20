// WorldMapBuilder Studio: a small local web UI with no dependencies (node:http + one HTML file).
//
// Security: it binds to 127.0.0.1 only, project names are slugged, and file serving is confined to the
// project folder (path traversal returns 404). Long steps run as child processes of the same CLI
// (`node wmb.mjs <step>`), streamed to the browser with Server-Sent Events, so the UI and the terminal
// can never behave differently.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import {
  readFileSync,
  existsSync,
  statSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
} from 'node:fs';
import { resolve, extname, normalize, sep, basename } from 'node:path';
import { Project, PROJECTS_DIR, slug } from '../core/project.mjs';
import { loadConfig, ROOT } from '../core/config.mjs';
import { Comfy } from '../paint/comfy.mjs';
import { loadStyles } from '../paint/styles.mjs';
import { detectProvider } from '../analysis/llm.mjs';
import { validateWorld, formatReport } from '../analysis/validate.mjs';

const ANSI_ESCAPE = new RegExp(String.fromCharCode(27) + '\\[[0-9;]*m', 'g');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.md': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};
const jobs = new Map();
let jobSeq = 0;

const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};
const readBody = req =>
  new Promise((ok, no) => {
    const c = [];
    req.on('data', d => c.push(d));
    req.on('end', () => ok(Buffer.concat(c)));
    req.on('error', no);
  });

function projectInfo(name) {
  const p = Project.open(name),
    s = p.state();
  const f = x => existsSync(p.file(x));
  const drafts = (s.drafts || []).filter(sd => f(`art/draft-s${sd}.png`));
  return {
    name,
    ...s,
    drafts,
    hasDrafts: drafts.length > 0,
    hasStory: !!p.storyFile(),
    sources: p.sources().map(s => ({ name: s.name, chars: s.text.length })),
    hasDigest: f('01-digest.json'),
    hasDesign: f('02-geography.md'),
    hasWorld: f('world.json'),
    hasSketch: f('sketch/sketch.png'),
    hasRefined: !!s.refined && f('art/refined.png'),
    hasFinal: f('final/map.svg'),
    // Validated on every request so the report never goes stale after a hand edit.
    validation: f('world.json') ? formatReport(validateWorld(p.world())) || 'clean' : null,
    mtime: Date.now(),
  };
}

function startJob(args) {
  const id = String(++jobSeq),
    job = { id, args, lines: [], done: false, code: null, subs: new Set() };
  jobs.set(id, job);
  const push = msg => {
    job.lines.push(msg);
    for (const r of job.subs) r.write(`data: ${JSON.stringify(msg)}\n\n`);
  };
  const child = spawn(process.execPath, [resolve(ROOT, 'wmb.mjs'), ...args], {
    cwd: ROOT,
    env: { ...process.env, FORCE_COLOR: '0' },
  });
  const feed = d => {
    for (const chunk of d.toString().split('\n')) {
      const t = chunk.split('\r').filter(Boolean).pop();
      if (t && t.trim()) push(t.replace(ANSI_ESCAPE, ''));
    }
  };
  child.stdout.on('data', feed);
  child.stderr.on('data', feed);
  child.on('close', code => {
    job.done = true;
    job.code = code;
    push(`__done__ ${code}`);
    for (const r of job.subs) r.end();
  });
  return job;
}

/** The HTTP server, not yet listening (exported for tests). */
export function createStudioServer() {
  mkdirSync(PROJECTS_DIR, { recursive: true });
  const html = readFileSync(resolve(import.meta.dirname, 'index.html'));
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x'),
        path = url.pathname;
      if (req.method === 'GET' && path === '/') return send(res, 200, html, MIME['.html']);

      if (path === '/api/status') {
        const cfg = loadConfig(),
          c = new Comfy(cfg.comfy);
        return send(res, 200, {
          comfyUp: await c.up(),
          comfyAuto: !!(cfg.comfy.dir && cfg.comfy.python),
          provider: await detectProvider(cfg.llm),
          styles: Object.entries(loadStyles().styles).map(([id, s]) => ({ id, label: s.label })),
        });
      }
      if (path === '/api/projects') return send(res, 200, Project.list().map(projectInfo));
      let m;
      if ((m = path.match(/^\/api\/project\/([a-z0-9-]+)$/)))
        return send(res, 200, projectInfo(m[1]));

      if (req.method === 'POST' && path === '/api/new') {
        const name = slug(req.headers['x-name'] || 'world'),
          fname = decodeURIComponent(req.headers['x-filename'] || 'story.md');
        const body = await readBody(req);
        // x-append: add this document to the project's story instead of starting a new one
        const append = req.headers['x-append'] === '1' && Project.exists(name);
        const p = Project.create(name);
        // The upload is written under its own (sanitised) file name, in a private temporary folder: the
        // extension decides how .docx/.html/.pdf are converted and the name labels the source in the story.
        const safeName = basename(fname)
          .replace(/[^\p{L}\p{N} ._-]/gu, '_')
          .replace(/^\.+/, '');
        const tmpDir = mkdtempSync(resolve(PROJECTS_DIR, '.upload-'));
        try {
          const file = resolve(tmpDir, safeName || 'story.md');
          writeFileSync(file, body);
          await p.importStory(file, { append });
        } finally {
          rmSync(tmpDir, { recursive: true, force: true });
        }
        if (!append)
          p.update({
            aspect: req.headers['x-aspect'] || '16:9',
            style: req.headers['x-style'] || undefined,
            creativity: req.headers['x-creativity'] === 'cocreate' ? 'cocreate' : 'story',
          });
        return send(res, 200, projectInfo(p.name));
      }
      if (req.method === 'POST' && path === '/api/run') {
        const { project, step, opts = {} } = JSON.parse((await readBody(req)).toString());
        const name = slug(project);
        if (!Project.exists(name)) return send(res, 404, { error: 'unknown project' });
        const a = [];
        if (step === 'build')
          a.push('build', resolve(PROJECTS_DIR, name, 'story.md'), '--name', name);
        else a.push(step, name);
        for (const [k, v] of Object.entries(opts))
          if (v !== '' && v != null && /^[a-z-]+$/.test(k))
            a.push('--' + k, ...(v === true ? [] : [String(v)]));
        return send(res, 200, { job: startJob(a).id });
      }
      if ((m = path.match(/^\/api\/jobs\/(\d+)\/events$/))) {
        const job = jobs.get(m[1]);
        if (!job) return send(res, 404, {});
        res.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-store',
          connection: 'keep-alive',
        });
        for (const l of job.lines) res.write(`data: ${JSON.stringify(l)}\n\n`);
        if (job.done) return res.end();
        job.subs.add(res);
        req.on('close', () => job.subs.delete(res));
        return;
      }
      if ((m = path.match(/^\/api\/project\/([a-z0-9-]+)\/pick$/)) && req.method === 'POST') {
        const { seed } = JSON.parse((await readBody(req)).toString());
        const { chooseArt } = await import('../paint/paint.mjs');
        chooseArt(Project.open(m[1]), Number(seed));
        return send(res, 200, projectInfo(m[1]));
      }
      if ((m = path.match(/^\/api\/project\/([a-z0-9-]+)\/world$/))) {
        const p = Project.open(m[1]);
        if (req.method === 'PUT') {
          const w = JSON.parse((await readBody(req)).toString());
          const rep = validateWorld(w);
          p.saveWorld(w);
          return send(res, 200, rep);
        }
        return send(res, 200, p.world());
      }
      if ((m = path.match(/^\/files\/([a-z0-9-]+)\/(.+)$/))) {
        const base = resolve(PROJECTS_DIR, m[1]),
          f = normalize(resolve(base, decodeURIComponent(m[2])));
        if (!f.startsWith(base + sep) || !existsSync(f) || !statSync(f).isFile())
          return send(res, 404, 'not found', 'text/plain');
        const dl = url.searchParams.get('dl');
        res.writeHead(200, {
          'content-type': MIME[extname(f)] || 'application/octet-stream',
          'cache-control': 'no-store',
          ...(dl
            ? { 'content-disposition': `attachment; filename="${m[1]}-${f.split(sep).pop()}"` }
            : {}),
        });
        return res.end(readFileSync(f));
      }
      send(res, 404, { error: 'not found' });
    } catch (e) {
      send(res, 500, { error: e.message });
    }
  });
}

/** Starts Studio on 127.0.0.1:<port>, opens the browser, and runs until the process is stopped. */
export async function studio({ port = 8787, open = true } = {}) {
  const server = createStudioServer();
  await new Promise((ok, no) => {
    server.once('error', no);
    server.listen(port, '127.0.0.1', ok);
  });
  const url = `http://127.0.0.1:${port}`;
  console.log(`WorldMapBuilder Studio running at ${url}   (Ctrl+C to stop)`);
  if (open) {
    const cmd =
      process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', url]]
        : process.platform === 'darwin'
          ? ['open', [url]]
          : ['xdg-open', [url]];
    try {
      spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true }).unref();
    } catch {
      // no desktop browser available: the URL is printed above
    }
  }
  await new Promise(() => {}); // serve until Ctrl+C
}
