// Runtime configuration.
//
// Values come from three layers, later ones winning:
//   1. DEFAULTS below
//   2. wmb.config.json (written by `wmb setup` / `wmb doctor --write`; path overridable with WMB_CONFIG)
//   3. environment variables (handy for CI, remote ComfyUI servers and one-off runs)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

/** Repository root (the folder that contains wmb.mjs). */
export const ROOT = resolve(import.meta.dirname, '..', '..');

export const CONFIG_PATH = process.env.WMB_CONFIG
  ? resolve(process.env.WMB_CONFIG)
  : resolve(ROOT, 'wmb.config.json');

export const DEFAULTS = Object.freeze({
  comfy: {
    url: 'http://127.0.0.1:8188',
    dir: null, // folder that contains ComfyUI's main.py
    python: null, // interpreter used to start it (the venv created by setup, or Comfy Desktop's)
    autostart: true, // start ComfyUI automatically when it is not running
    keepAlive: true, // leave an auto-started server running between commands (models stay loaded)
    checkpoint: 'sd_xl_base_1.0.safetensors',
    controlnet: 'controlnet-union-sdxl-promax.safetensors',
    extraArgs: [], // extra command-line flags for ComfyUI, e.g. ["--lowvram"]
  },
  llm: {
    provider: 'auto', // auto | anthropic | openai | ollama | claude-cli | manual
    model: '',
    baseUrl: '',
    apiKeyEnv: '', // name of the environment variable holding the key, if not the provider default
  },
});

const ENV_OVERRIDES = [
  ['COMFY_URL', 'comfy', 'url'],
  ['COMFY_DIR', 'comfy', 'dir'],
  ['COMFY_PYTHON', 'comfy', 'python'],
  ['WMB_LLM_PROVIDER', 'llm', 'provider'],
  ['WMB_LLM_MODEL', 'llm', 'model'],
  ['WMB_LLM_BASE_URL', 'llm', 'baseUrl'],
];

const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Deep merge for plain objects; arrays and scalars from `override` replace those in `base`. */
function merge(base, override = {}) {
  const out = { ...base };
  for (const [key, value] of Object.entries(override))
    out[key] = isPlainObject(value) ? merge(base[key] ?? {}, value) : value;
  return out;
}

/** @returns {typeof DEFAULTS} a fresh, mutable configuration object. */
export function loadConfig() {
  const fromFile = existsSync(CONFIG_PATH) ? JSON.parse(readFileSync(CONFIG_PATH, 'utf8')) : {};
  const config = merge(structuredClone(DEFAULTS), fromFile);
  for (const [name, section, key] of ENV_OVERRIDES)
    if (process.env[name]) config[section][key] = process.env[name];
  return config;
}

export function saveConfig(config) {
  writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2) + '\n');
}
