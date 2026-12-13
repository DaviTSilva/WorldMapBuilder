// `wmb setup`: installs everything the painting stage needs. ~15 minutes on a 150 Mbit/s connection,
// most of it the 9.4 GB model download, which runs in parallel with the Python install.
//
//   0. check the machine: Node, Git, GPU, free disk, SSD vs HDD
//   1. find an existing ComfyUI (Comfy Desktop, earlier install, COMFY_DIR) and reuse it, or
//   2. install a private one: uv -> Python 3.12 venv -> comfy-cli -> `comfy install` (ComfyUI + matching PyTorch)
//      while the two models download (resumable, 6 connections each, or linked from --models-dir)
//   3. move staged models into ComfyUI
//   4. write wmb.config.json and run the doctor
//
// Nothing is installed system-wide: uv lives in .tools/, Python and ComfyUI in the prefix folder.
import { spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  copyFileSync,
  statSync,
  renameSync,
  rmdirSync,
  linkSync,
  unlinkSync,
  statfsSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, loadConfig, saveConfig } from '../core/config.mjs';
import { mediaType } from './disk.mjs';
import { detectComfy, MODELS } from './detect.mjs';
import { download, fmtBytes } from './download.mjs';

const WIN = process.platform === 'win32';
const step = (n, m) => console.log(`\n\x1b[36m[${n}]\x1b[0m ${m}`);
const info = m => console.log('    ' + m);
const exe = name => (WIN ? `${name}.exe` : name);
const venvBin = (venv, name) => resolve(venv, WIN ? 'Scripts' : 'bin', exe(name));

/**
 * Runs a command with inherited output. Asynchronous on purpose: a synchronous spawn would block the
 * event loop and stall the model downloads that run in parallel with the install.
 */
function run(cmd, args, opts = {}) {
  info(`$ ${cmd} ${args.join(' ')}`);
  return new Promise((done, fail) => {
    // a shell is only needed to launch .cmd/.bat files on Windows; never for anything else
    const child = spawn(cmd, args, {
      stdio: 'inherit',
      shell: WIN && /\.(cmd|bat)$/i.test(cmd),
      ...opts,
    });
    child.on('error', fail);
    child.on('close', code =>
      code === 0 ? done() : fail(new Error(`Command failed (${code}): ${cmd} ${args.join(' ')}`)),
    );
  });
}

const which = cmd =>
  spawnSync(WIN ? 'where' : 'which', [cmd], { encoding: 'utf8' })
    .stdout?.split(/\r?\n/)[0]
    ?.trim() || null;

/**
 * @param {object} o CLI flags: prefix, fresh, models-only, models-dir
 */
export async function setup(o = {}) {
  console.log('\nWorldMapBuilder setup\n');
  const prefix = resolve(o.prefix || resolve(ROOT, 'comfyui'));
  const modelsOnly = !!o['models-only'];

  step('0/4', 'Checking your machine');
  const gpu = await checkMachine(prefix, { modelsOnly });
  if (!modelsOnly && mediaType(prefix) === 'HDD') await warnHdd(prefix);

  step('1/4', 'Locating ComfyUI');
  let target = o.fresh ? null : (detectComfy()[0] ?? null);
  if (target) info(`found ${target.kind}: ${target.dir}`);

  // A fresh install stages models next to the future ComfyUI folder: comfy-cli refuses to install
  // into a folder that already exists, and the downloads must start before it has finished.
  const staging = resolve(prefix, '_models');
  const modelsDir = target ? resolve(target.dir, 'models') : staging;
  let downloads;

  if (!target && !modelsOnly) {
    step('2/4', `Installing ComfyUI into ${prefix}`);
    mkdirSync(prefix, { recursive: true });
    downloads = fetchModels(modelsDir, o['models-dir']); // stream models while pip works
    downloads.catch(() => {}); // a failure is reported when awaited in step 3, not as an unhandled rejection
    target = await installComfy(prefix, gpu);
  } else {
    if (!target)
      throw new Error(
        'No ComfyUI found. Pass COMFY_DIR=<folder with main.py> or run setup without --models-only.',
      );
    step(
      '2/4',
      modelsOnly ? 'Skipping ComfyUI install (--models-only)' : 'Using the existing ComfyUI',
    );
    downloads = fetchModels(modelsDir, o['models-dir']);
  }

  step('3/4', 'Waiting for models');
  await downloads;
  if (modelsDir === staging) moveStagedModels(staging, target.dir);

  step('4/4', 'Saving configuration and testing');
  const cfg = loadConfig();
  cfg.comfy.dir = target.dir;
  cfg.comfy.python = target.python;
  saveConfig(cfg);
  info('wrote wmb.config.json');
  const { doctor } = await import('./doctor.mjs');
  const problems = await doctor({});
  console.log(
    problems
      ? '\nSetup finished with warnings above.\n'
      : '\nSetup complete. Try:  node wmb.mjs selftest\n',
  );
}

// ---- step 0 --------------------------------------------------------------------------------------

async function checkMachine(prefix, { modelsOnly }) {
  const major = +process.versions.node.split('.')[0];
  if (major < 20)
    throw new Error(
      `Node ${process.versions.node} is too old; install Node 20+ from https://nodejs.org`,
    );
  info(`Node ${process.versions.node}`);

  const hasGit = spawnSync('git', ['--version'], { stdio: 'ignore' }).status === 0;
  if (!hasGit && !modelsOnly) {
    const how = WIN
      ? 'winget install -e --id Git.Git'
      : process.platform === 'darwin'
        ? 'xcode-select --install'
        : 'sudo apt install git';
    throw new Error(
      `Git is required (comfy-cli clones ComfyUI with it). Install it: ${how} — then open a NEW terminal and run setup again.`,
    );
  }
  info('Git found');

  if (!existsSync(resolve(ROOT, 'node_modules', '@resvg'))) {
    info('installing Node dependencies ...');
    await run(WIN ? 'npm.cmd' : 'npm', ['install', '--no-audit', '--no-fund'], { cwd: ROOT });
  }

  const gpu = gpuKind();
  const cpuNote =
    '  (no NVIDIA GPU found: image generation on CPU is very slow; consider a remote ComfyUI via COMFY_URL)';
  info(`GPU backend: ${gpu}${gpu === 'cpu' ? cpuNote : ''}`);

  try {
    const fs = statfsSync(existsSync(prefix) ? prefix : resolve(prefix, '..'));
    const free = fs.bavail * fs.bsize;
    info(`free disk: ${fmtBytes(free)}`);
    if (free < 25e9 && !modelsOnly)
      console.log('    ! less than 25 GB free; the install needs ~20 GB.');
  } catch {
    // statfs is unavailable on some filesystems; the check is advisory only
  }
  return gpu;
}

function gpuKind() {
  if (spawnSync('nvidia-smi', ['-L'], { stdio: 'ignore' }).status === 0) return 'nvidia';
  if (process.platform === 'darwin' && process.arch === 'arm64') return 'm-series';
  return 'cpu';
}

/** ComfyUI memory-maps model weights; from a spinning disk the first painting can take 10+ minutes. */
async function warnHdd(prefix) {
  console.log(
    `    ! ${prefix} is on a spinning hard disk. ComfyUI streams the 9 GB of models from disk, so painting would be many times slower.`,
  );
  console.log(
    '      Re-run with --prefix on an SSD (e.g. --prefix C:\\WorldMapBuilder-comfy). Continuing anyway in 10 s...',
  );
  await new Promise(r => setTimeout(r, 10_000));
}

// ---- step 2: ComfyUI -------------------------------------------------------------------------------

/** uv: a single static binary that installs Python itself, so no system Python is needed. */
async function ensureUv(tools) {
  const local = resolve(tools, exe('uv'));
  if (existsSync(local)) return local;
  const onPath = which('uv');
  if (onPath) return onPath;
  mkdirSync(tools, { recursive: true });
  info('installing uv (Python manager) ...');
  const env = {
    ...process.env,
    UV_INSTALL_DIR: tools,
    UV_NO_MODIFY_PATH: '1',
    INSTALLER_NO_MODIFY_PATH: '1',
  };
  if (WIN)
    await run(
      'powershell',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        'irm https://astral.sh/uv/install.ps1 | iex',
      ],
      { env },
    );
  else await run('sh', ['-c', 'curl -LsSf https://astral.sh/uv/install.sh | sh'], { env });
  const installed = [local, resolve(tools, 'bin', exe('uv'))].find(existsSync);
  if (!installed) throw new Error('uv install failed');
  return installed;
}

async function installComfy(prefix, gpu) {
  const uv = await ensureUv(resolve(ROOT, '.tools'));
  const venv = resolve(prefix, '.venv');
  const python = venvBin(venv, 'python');
  if (!existsSync(python)) await run(uv, ['venv', venv, '--python', '3.12']);
  await run(uv, ['pip', 'install', '--python', python, 'comfy-cli']);

  const comfyDir = resolve(prefix, 'ComfyUI');
  const gpuFlag = { nvidia: '--nvidia', 'm-series': '--m-series' }[gpu] ?? '--cpu';
  const env = {
    ...process.env,
    VIRTUAL_ENV: venv,
    PATH: resolve(venv, WIN ? 'Scripts' : 'bin') + (WIN ? ';' : ':') + process.env.PATH,
    PYTHONUTF8: '1',
    COMFY_CLI_NO_TRACKING: '1',
  };
  try {
    rmdirSync(comfyDir); // an EMPTY folder left by an interrupted run (rmdir refuses non-empty ones)
  } catch {
    // absent or not empty: both fine
  }
  if (!existsSync(resolve(comfyDir, 'main.py')))
    await run(
      venvBin(venv, 'comfy'),
      [
        '--skip-prompt',
        '--workspace',
        comfyDir,
        'install',
        gpuFlag,
        '--fast-deps',
        '--skip-manager',
      ],
      { env, cwd: prefix }, // --fast-deps writes override.txt / requirements.compiled into the cwd
    );
  if (!existsSync(resolve(comfyDir, 'main.py')))
    throw new Error('ComfyUI install did not produce main.py');
  return { dir: comfyDir, python, kind: 'wmb-setup' };
}

// ---- models ----------------------------------------------------------------------------------------

/** Downloads (or links from `localDir`) every model missing from `modelsDir`. Resolves when all are in place. */
async function fetchModels(modelsDir, localDir) {
  const missing = MODELS.filter(m => {
    const file = resolve(modelsDir, m.sub, m.file);
    return !existsSync(file) || statSync(file).size !== m.size;
  });
  if (!missing.length) return info('models already installed');

  const showProgress = progressLine();
  const settled = Promise.all(
    missing.map(async m => {
      mkdirSync(resolve(modelsDir, m.sub), { recursive: true });
      const dest = resolve(modelsDir, m.sub, m.file);
      if (localDir && linkOrCopy(resolve(localDir, m.file), dest, m.size)) return;
      info(`downloading ${m.label} (${fmtBytes(m.size)})`);
      await download(m.url, dest, { size: m.size, label: m.short, onProgress: showProgress });
    }),
  );
  await settled;
  process.stdout.write('\n');
  info('models ready');
}

/** Hard link when possible (same disk: instant, no extra space), copy otherwise. */
function linkOrCopy(src, dest, size) {
  if (!existsSync(src) || statSync(src).size !== size) return false;
  try {
    if (existsSync(dest)) unlinkSync(dest);
    linkSync(src, dest);
    info(`linked ${src} (no copy needed)`);
  } catch {
    info(`copying ${src}`);
    copyFileSync(src, dest);
  }
  return true;
}

/** One status line for all parallel downloads, redrawn at most every 2 s. */
function progressLine() {
  const state = {};
  let lastPrint = 0;
  return p => {
    state[p.label] = p;
    if (Date.now() - lastPrint < 2000) return;
    lastPrint = Date.now();
    const parts = Object.values(state).map(
      x => `${x.label}: ${((100 * x.got) / x.size).toFixed(0)}% ${(x.rate / 1e6).toFixed(1)} MB/s`,
    );
    process.stdout.write(`\r    ${parts.join('  |  ')}   `);
  };
}

function moveStagedModels(staging, comfyDir) {
  for (const m of MODELS) {
    const from = resolve(staging, m.sub, m.file);
    if (!existsSync(from)) continue;
    mkdirSync(resolve(comfyDir, 'models', m.sub), { recursive: true });
    renameSync(from, resolve(comfyDir, 'models', m.sub, m.file));
  }
}
