// Find an existing ComfyUI on this machine (Comfy Desktop, a previous wmb install, a classic checkout).
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { homedir } from 'node:os';
import { ROOT } from '../core/config.mjs';

const exe = process.platform === 'win32';
const venvPy = base =>
  [
    resolve(base, '.venv', exe ? 'Scripts/python.exe' : 'bin/python'),
    resolve(base, 'venv', exe ? 'Scripts/python.exe' : 'bin/python'),
  ].find(existsSync);

export function detectComfy() {
  const found = [];
  const add = (dir, python, kind) => {
    if (dir && existsSync(resolve(dir, 'main.py')) && python && existsSync(python))
      found.push({ dir, python, kind });
  };

  // 1) installed by `wmb setup`
  add(resolve(ROOT, 'comfyui/ComfyUI'), venvPy(resolve(ROOT, 'comfyui')), 'wmb-setup');
  // 2) Comfy Desktop (Windows / macOS)
  const roots = [];
  if (process.env.LOCALAPPDATA)
    roots.push(resolve(process.env.LOCALAPPDATA, 'Comfy-Desktop/ComfyUI-Installs'));
  roots.push(resolve(homedir(), 'Library/Application Support/Comfy-Desktop/ComfyUI-Installs'));
  for (const r of roots)
    if (existsSync(r))
      for (const d of readdirSync(r)) {
        const base = resolve(r, d),
          dir = resolve(base, 'ComfyUI');
        // Recent Desktop builds keep the packages (torch...) in ComfyUI/.venv; older ones in standalone-env.
        const py =
          venvPy(dir) ||
          [
            resolve(base, 'standalone-env/python.exe'),
            resolve(base, 'standalone-env/bin/python'),
          ].find(existsSync);
        add(dir, py, 'comfy-desktop');
      }
  // 3) common checkouts
  for (const c of [resolve(homedir(), 'ComfyUI'), 'C:/ComfyUI', 'D:/ComfyUI', 'E:/ComfyUI'])
    add(c, venvPy(c) || venvPy(resolve(c, '..')), 'checkout');
  // 4) explicit
  if (process.env.COMFY_DIR)
    add(
      process.env.COMFY_DIR,
      process.env.COMFY_PYTHON ||
        venvPy(process.env.COMFY_DIR) ||
        venvPy(resolve(process.env.COMFY_DIR, '..')),
      'env',
    );
  return found;
}

/** The two models the painter needs; sizes are exact and used to verify downloads. */
export const MODELS = [
  {
    kind: 'checkpoint',
    sub: 'checkpoints',
    file: 'sd_xl_base_1.0.safetensors',
    size: 6938078334,
    url: 'https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/resolve/main/sd_xl_base_1.0.safetensors',
    label: 'SDXL 1.0 base (painter)',
    short: 'sdxl',
  },
  {
    kind: 'controlnet',
    sub: 'controlnet',
    file: 'controlnet-union-sdxl-promax.safetensors',
    size: 2513342408,
    url: 'https://huggingface.co/xinsir/controlnet-union-sdxl-1.0/resolve/main/diffusion_pytorch_model_promax.safetensors',
    label: 'ControlNet Union SDXL ProMax (keeps geography fixed)',
    short: 'controlnet',
  },
];
