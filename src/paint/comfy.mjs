// Minimal ComfyUI HTTP client (REST: /prompt, /history, /upload/image, /view, /object_info).
//
// Server lifecycle: if nothing listens at comfy.url and comfy.dir/python are configured, the client
// starts ComfyUI itself. With comfy.keepAlive (default) that server outlives the command, so the next
// step skips the cold start (loading ~9 GB of models). Its pid is recorded in logs/comfyui.pid and
// `wmb comfy stop` stops it; a server the user started themselves is never stopped.
import { readFileSync, writeFileSync, existsSync, mkdirSync, openSync, unlinkSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { basename, resolve } from 'node:path';
import { ROOT } from '../core/config.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const PID_FILE = resolve(ROOT, 'logs', 'comfyui.pid');

function killTree(pid) {
  try {
    if (process.platform === 'win32')
      spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
    else process.kill(-pid, 'SIGTERM');
    return true;
  } catch {
    return false;
  }
}

export class Comfy {
  constructor(cfg) {
    this.cfg = cfg;
    this.url = cfg.url.replace(/\/$/, '');
    this.child = null;
    this.clientId = 'wmb-' + Math.random().toString(36).slice(2, 8);
  }

  async up() {
    try {
      const r = await fetch(this.url + '/system_stats', { signal: AbortSignal.timeout(2500) });
      return r.ok;
    } catch {
      return false;
    }
  }

  /** Make sure a server is reachable. Returns true if this call started it. */
  async ensure(say = () => {}) {
    if (await this.up()) return false;
    const { dir, python, autostart } = this.cfg;
    if (
      !autostart ||
      !dir ||
      !python ||
      !existsSync(resolve(dir, 'main.py')) ||
      !existsSync(python)
    )
      throw new Error(
        `ComfyUI is not running at ${this.url} and cannot be auto-started (set comfy.dir / comfy.python in wmb.config.json, run "wmb setup", or open ComfyUI manually).`,
      );
    const u = new URL(this.url),
      keep = this.cfg.keepAlive !== false;
    say(`starting ComfyUI (${dir}) ...`);
    mkdirSync(resolve(ROOT, 'logs'), { recursive: true });
    const out = openSync(resolve(ROOT, 'logs', 'comfyui.log'), 'a');
    this.child = spawn(
      python,
      [
        'main.py',
        '--listen',
        u.hostname,
        '--port',
        u.port || '8188',
        '--disable-auto-launch',
        ...(this.cfg.extraArgs || []),
      ],
      { cwd: dir, stdio: ['ignore', out, out], windowsHide: true, detached: keep },
    );
    const child = this.child;
    let exited = false;
    child.on('exit', () => {
      exited = true;
      if (this.child === child) this.child = null;
    });
    // up to 4 minutes: the very first start compiles/imports PyTorch
    for (let i = 0; i < 480; i++) {
      if (await this.up()) {
        say('ComfyUI is ready.');
        if (keep) {
          writeFileSync(PID_FILE, JSON.stringify({ pid: child.pid, url: this.url }));
          child.unref();
          this.child = null;
        }
        return true;
      }
      if (exited) throw new Error('ComfyUI exited while starting. See logs/comfyui.log');
      await sleep(500);
    }
    killTree(child.pid);
    throw new Error('Timed out waiting for ComfyUI. See logs/comfyui.log');
  }

  /** Stops a server started by this process when keepAlive is off. A kept-alive server is left running. */
  stop() {
    if (this.child) {
      killTree(this.child.pid);
      this.child = null;
    }
  }

  /** Stops the kept-alive server recorded in logs/comfyui.pid (never anything else). */
  static stopManaged() {
    if (!existsSync(PID_FILE)) return false;
    const { pid } = JSON.parse(readFileSync(PID_FILE, 'utf8'));
    const ok = killTree(pid);
    try {
      unlinkSync(PID_FILE);
    } catch {}
    return ok;
  }

  /** { pid, url } of the kept-alive server, or null. */
  static managed() {
    return existsSync(PID_FILE) ? JSON.parse(readFileSync(PID_FILE, 'utf8')) : null;
  }

  /** Node definition from /object_info (null when ComfyUI does not know the node). */
  async info(node) {
    const r = await fetch(`${this.url}/object_info/${node}`);
    if (!r.ok) return null;
    return (await r.json())[node] || null;
  }
  /** Allowed values of a combo input, e.g. the installed checkpoints. */
  async options(node, input) {
    const i = await this.info(node);
    const v = i?.input?.required?.[input] || i?.input?.optional?.[input];
    return Array.isArray(v?.[0]) ? v[0] : v?.[1]?.options || [];
  }

  async upload(path, name) {
    const fd = new FormData();
    fd.append('image', new Blob([readFileSync(path)]), name || 'wmb-' + basename(path));
    fd.append('overwrite', 'true');
    const r = await fetch(`${this.url}/upload/image`, { method: 'POST', body: fd });
    if (!r.ok) throw new Error(`upload failed: ${r.status} ${await r.text()}`);
    return (await r.json()).name;
  }

  /** Put a graph in ComfyUI's queue and return its prompt id (does not wait). */
  async queue(graph) {
    const r = await fetch(`${this.url}/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: graph, client_id: this.clientId }),
    });
    const j = await r.json();
    if (!r.ok || j.error)
      throw new Error(
        'ComfyUI rejected the workflow: ' +
          JSON.stringify(j.error ?? j) +
          ' ' +
          JSON.stringify(j.node_errors ?? {}).slice(0, 1500),
      );
    return j.prompt_id;
  }

  /** Polls /history until the prompt finishes; returns its outputs keyed by node id. */
  async wait(id, { onTick } = {}) {
    const t0 = Date.now();
    for (;;) {
      const h = (await (await fetch(`${this.url}/history/${id}`)).json())[id];
      if (h?.status?.status_str === 'error')
        throw new Error(
          'ComfyUI execution failed: ' +
            JSON.stringify(h.status.messages?.slice(-2)).slice(0, 1500),
        );
      if (h?.status?.completed) return h.outputs;
      onTick?.(Math.round((Date.now() - t0) / 1000));
      await sleep(500);
    }
  }

  async run(graph, opts) {
    return this.wait(await this.queue(graph), opts);
  }

  async download(img, dest) {
    const q = new URLSearchParams({
      filename: img.filename,
      subfolder: img.subfolder || '',
      type: img.type || 'output',
    });
    const r = await fetch(`${this.url}/view?${q}`);
    if (!r.ok) throw new Error('download failed ' + r.status);
    writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
    return dest;
  }
}
