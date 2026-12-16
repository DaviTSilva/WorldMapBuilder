// `wmb doctor`: checks everything the pipeline needs and says exactly how to fix what is missing.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { loadConfig, saveConfig, CONFIG_PATH } from '../core/config.mjs';
import { detectComfy } from './detect.mjs';
import { Comfy } from '../paint/comfy.mjs';
import { detectProvider } from '../analysis/llm.mjs';
import { mediaType } from './disk.mjs';

const ok = m => console.log(`  \x1b[32m✔\x1b[0m ${m}`),
  warn = m => console.log(`  \x1b[33m!\x1b[0m ${m}`),
  bad = m => console.log(`  \x1b[31m✘\x1b[0m ${m}`);

export async function doctor({ write = false } = {}) {
  let problems = 0;
  const cfg = loadConfig();
  console.log('\nWorldMapBuilder doctor\n');

  console.log('Runtime');
  const [major, minor] = process.versions.node.split('.').map(Number);
  major > 20 || (major === 20 && minor >= 16)
    ? ok(`Node ${process.versions.node}`)
    : (bad(`Node ${process.versions.node}: need >= 20.16 (https://nodejs.org)`), problems++);
  spawnSync('git', ['--version'], { stdio: 'ignore' }).status === 0
    ? ok('Git')
    : warn('Git not found (only needed for `wmb setup` to install ComfyUI)');
  try {
    await import('@resvg/resvg-js');
    ok('SVG rasteriser (resvg) loaded');
  } catch {
    bad('resvg missing: run "npm install" in the WorldMapBuilder folder');
    problems++;
  }
  try {
    await import('pdfjs-dist/legacy/build/pdf.mjs');
    ok('PDF reader (pdf.js) loaded');
  } catch {
    warn('PDF reader missing: run "npm install" to read .pdf stories (other formats work)');
  }

  console.log('\nGraphics card');
  const smi = spawnSync('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader'], {
    encoding: 'utf8',
  });
  if (smi.status === 0 && smi.stdout.trim()) {
    const [name, mem] = smi.stdout
      .trim()
      .split('\n')[0]
      .split(',')
      .map(s => s.trim());
    const mb = parseInt(mem);
    mb >= 6000
      ? ok(`${name} (${mem})`)
      : warn(
          `${name} (${mem}): SDXL needs ~6 GB+. Use --cpu-lowvram options or Comfy Cloud (COMFY_URL).`,
        );
  } else
    warn(
      'No NVIDIA GPU detected. You can still use a remote/cloud ComfyUI (set COMFY_URL) or skip AI art (wmb compose works with the sketch only).',
    );

  console.log('\nComfyUI');
  const comfy = new Comfy(cfg.comfy);
  const up = await comfy.up();
  const found = detectComfy();
  let { dir, python } = cfg.comfy;
  if (up) ok(`server reachable at ${cfg.comfy.url}`);
  else if (dir && python && existsSync(dir)) ok(`will auto-start from ${dir}`);
  else if (found.length) {
    warn(`not configured, but found: ${found.map(f => `${f.kind} @ ${f.dir}`).join('; ')}`);
    dir = found[0].dir;
    python = found[0].python;
    if (write) {
      cfg.comfy.dir = dir;
      cfg.comfy.python = python;
      saveConfig(cfg);
      ok(`saved ${found[0].kind} to ${CONFIG_PATH}`);
    } else
      console.log('    run "wmb doctor --write" to save it (it is used for this check anyway)');
  } else {
    bad(
      'ComfyUI not found. Run "wmb setup" (installs everything, ~15 min) or open an existing ComfyUI and set COMFY_URL.',
    );
    problems++;
  }

  if (dir && mediaType(dir) === 'HDD') {
    warn(
      `ComfyUI/models are on a spinning hard disk (${dir}): painting will be very slow. Move them to an SSD (wmb setup --prefix <ssd folder>).`,
    );
  }
  let target = comfy,
    started = false;
  try {
    if (!up && dir && python) {
      target = new Comfy({ ...cfg.comfy, dir, python });
      started = await target.ensure(m => console.log('    ' + m));
    }
    if (up || dir) await checkModels(target, cfg, () => problems++);
  } catch (e) {
    bad(e.message);
    problems++;
  } finally {
    if (started) target.stop();
  }

  console.log('\nLanguage model (story analysis)');
  const prov = await detectProvider(cfg.llm);
  const notes = {
    anthropic: 'Claude API (ANTHROPIC_API_KEY)',
    openai: 'OpenAI-compatible API',
    ollama: 'local Ollama',
    'claude-cli': 'Claude Code CLI login',
    manual:
      'MANUAL mode: no API key / Ollama / claude CLI found. wmb will write prompts for you to paste into any chat. See docs/SETUP.md',
  };
  prov === 'manual' ? warn(notes[prov]) : ok(`provider: ${prov} — ${notes[prov] || ''}`);

  console.log(problems ? `\n${problems} problem(s) found.\n` : '\nAll good.\n');
  return problems;
}

async function checkModels(comfy, cfg, onBad) {
  try {
    const ck = await comfy.options('CheckpointLoaderSimple', 'ckpt_name'),
      cn = await comfy.options('ControlNetLoader', 'control_net_name');
    ck.includes(cfg.comfy.checkpoint)
      ? ok(`checkpoint: ${cfg.comfy.checkpoint}`)
      : (bad(
          `checkpoint "${cfg.comfy.checkpoint}" not installed (found: ${ck.slice(0, 5).join(', ') || 'none'}). Run "wmb setup --models-only".`,
        ),
        onBad());
    cn.includes(cfg.comfy.controlnet)
      ? ok(`controlnet: ${cfg.comfy.controlnet}`)
      : (bad(`controlnet "${cfg.comfy.controlnet}" not installed. Run "wmb setup --models-only".`),
        onBad());
    for (const n of [
      'SetUnionControlNetType',
      'ControlNetApplyAdvanced',
      'VAEEncodeTiled',
      'VAEDecodeTiled',
      'ImageScale',
    ])
      if (!(await comfy.info(n))) {
        bad(`ComfyUI is missing node ${n}: update ComfyUI.`);
        onBad();
      }
  } catch (e) {
    bad('could not inspect ComfyUI: ' + e.message);
    onBad();
  }
}
