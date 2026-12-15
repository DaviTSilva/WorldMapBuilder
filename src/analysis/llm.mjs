// Language-model providers behind a single `complete()` call. Dependency-free (fetch + child_process).
//
//   anthropic   Claude API                 ANTHROPIC_API_KEY  (streaming, prompt caching of the story)
//   openai      any OpenAI-compatible API  OPENAI_API_KEY + llm.baseUrl (OpenRouter, Gemini, LM Studio...)
//   ollama      local models               http://127.0.0.1:11434, no key
//   claude-cli  the `claude` command       uses an existing Claude Code login, no API key
//   manual      no model at all            writes the prompt to a file; a human pastes it into any chat
//
// `auto` picks the first one available in that order, so the tool always works, even fully offline.
// Images (the visual critic looks at the painted map) go as base64 blocks to the APIs, as file paths
// for the Read tool to `claude -p`, and as a list of files to attach in a manual prompt.
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { extname, resolve as resolvePath } from 'node:path';

const DEFAULT_ANTHROPIC_MODEL = 'claude-sonnet-5-5';
const OLLAMA_URL = 'http://127.0.0.1:11434';

const MEDIA_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

/** Reads image files for a vision request: [{ file, mediaType, data (base64) }]. */
export function loadImages(files = []) {
  return files.map(file => {
    const mediaType = MEDIA_TYPES[extname(file).toLowerCase()];
    if (!mediaType) throw new Error(`Unsupported image type: ${file} (use PNG, JPEG or WebP)`);
    return { file: resolvePath(file), mediaType, data: readFileSync(file).toString('base64') };
  });
}

/** Thrown when the provider is `manual`: the caller writes the prompt to disk and asks the user to answer it. */
export class ManualStep extends Error {
  constructor(file, images = []) {
    super('manual step required');
    this.file = file;
    this.images = images;
  }
}

function commandExists(cmd) {
  try {
    const finder = process.platform === 'win32' ? 'where' : 'which';
    return spawnSync(finder, [cmd], { stdio: 'ignore' }).status === 0;
  } catch {
    return false;
  }
}

async function reachable(url) {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(1500) })).ok;
  } catch {
    return false;
  }
}

/** Resolves `auto` to a concrete provider name. */
export async function detectProvider(cfg) {
  const provider = cfg.provider || 'auto';
  if (provider !== 'auto') return provider;
  if (process.env.ANTHROPIC_API_KEY) return 'anthropic';
  if (process.env.OPENAI_API_KEY) return 'openai';
  if (await reachable(`${OLLAMA_URL}/api/tags`)) return 'ollama';
  if (commandExists('claude')) return 'claude-cli';
  return 'manual';
}

/**
 * Claude Messages API with streaming. The story is sent as a separate first content block marked for
 * prompt caching: it is byte-identical in every stage, so stages 2 and 3 read it from cache.
 */
async function anthropic({ system, user, prefix, images = [], maxTokens, cfg, onToken }) {
  const key = process.env[cfg.apiKeyEnv || 'ANTHROPIC_API_KEY'];
  if (!key) throw new Error('ANTHROPIC_API_KEY is not set.');
  const pictures = images.map(i => ({
    type: 'image',
    source: { type: 'base64', media_type: i.mediaType, data: i.data },
  }));
  const content =
    prefix || pictures.length
      ? [
          ...(prefix ? [{ type: 'text', text: prefix, cache_control: { type: 'ephemeral' } }] : []),
          ...pictures,
          { type: 'text', text: user },
        ]
      : user;
  const res = await fetch((cfg.baseUrl || 'https://api.anthropic.com') + '/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: cfg.model || DEFAULT_ANTHROPIC_MODEL,
      max_tokens: maxTokens,
      stream: true,
      system: [{ type: 'text', text: system }],
      messages: [{ role: 'user', content }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${(await res.text()).slice(0, 600)}`);

  let text = '';
  for await (const event of serverSentEvents(res.body)) {
    if (event.type === 'error')
      throw new Error('Anthropic stream error: ' + JSON.stringify(event.error));
    if (event.type === 'content_block_delta' && event.delta?.text) {
      text += event.delta.text;
      onToken?.(text.length);
    }
  }
  return text;
}

/** Parses a text/event-stream body into JSON events (malformed lines are skipped). */
async function* serverSentEvents(body) {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    let newline;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line.startsWith('data:')) continue;
      try {
        yield JSON.parse(line.slice(5));
      } catch {
        // keep-alive comments and partial lines are not JSON
      }
    }
  }
}

/** OpenAI-compatible chat completions (also used for Ollama's /v1 endpoint). */
async function openai({ system, user, images = [], maxTokens, cfg, ollama = false }) {
  const base = (cfg.baseUrl || (ollama ? `${OLLAMA_URL}/v1` : 'https://api.openai.com/v1')).replace(
    /\/$/,
    '',
  );
  const key = process.env[cfg.apiKeyEnv || 'OPENAI_API_KEY'] || (ollama ? 'ollama' : '');
  if (!key)
    throw new Error(
      'OPENAI_API_KEY is not set (or set llm.baseUrl/apiKeyEnv for another OpenAI-compatible service).',
    );
  if (!cfg.model)
    throw new Error(
      'Set llm.model (or WMB_LLM_MODEL), e.g. "gpt-4.1" or an Ollama model such as "qwen2.5:32b".',
    );
  const res = await fetch(base + '/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: system },
        {
          role: 'user',
          content: images.length
            ? [
                ...images.map(i => ({
                  type: 'image_url',
                  image_url: { url: `data:${i.mediaType};base64,${i.data}` },
                })),
                { type: 'text', text: user },
              ]
            : user,
        },
      ],
    }),
    signal: AbortSignal.timeout(30 * 60 * 1000),
  });
  if (!res.ok) throw new Error(`LLM API ${res.status}: ${(await res.text()).slice(0, 600)}`);
  return (await res.json()).choices?.[0]?.message?.content ?? '';
}

/** Runs `claude -p` (Claude Code in print mode) with the prompt on stdin. */
function claudeCli({ system, user, images = [] }) {
  return new Promise((resolve, reject) => {
    const args = ['-p', '--output-format', 'text'];
    if (system) args.push('--append-system-prompt', system);
    if (images.length) args.push('--allowedTools', 'Read');
    const child = spawn('claude', args, {
      shell: process.platform === 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let out = '',
      err = '';
    child.stdout.on('data', d => (out += d));
    child.stderr.on('data', d => (err += d));
    child.on('error', reject);
    child.on('close', code =>
      code === 0 ? resolve(out) : reject(new Error(`claude exited ${code}: ${err.slice(0, 500)}`)),
    );
    const tail = images.length
      ? `\n\nFirst read these image files with the Read tool, then answer directly with the requested output:\n${images.map(i => '- ' + i.file).join('\n')}`
      : '\n\n(Answer directly with the requested output. Do not use tools.)';
    child.stdin.end(user + tail);
  });
}

/**
 * One completion from whichever provider is configured.
 * @param {object} req
 * @param {string} req.system   system prompt
 * @param {string} req.user     stage instructions
 * @param {string} [req.prefix] large shared context (the story); cached by providers that support it
 * @param {string[]} [req.images] image files to show the model (PNG, JPEG or WebP)
 * @returns {Promise<{ provider: string, text: string }>}
 */
export async function complete({
  system,
  user,
  prefix,
  images: imageFiles = [],
  maxTokens = 24000,
  cfg = {},
  manualFile,
  onToken,
}) {
  const provider = await detectProvider(cfg);
  if (provider === 'manual') throw new ManualStep(manualFile, imageFiles);
  const images =
    provider === 'claude-cli'
      ? imageFiles.map(f => ({ file: resolvePath(f) }))
      : loadImages(imageFiles);
  if (provider === 'anthropic')
    return {
      provider,
      text: await anthropic({ system, user, prefix, images, maxTokens, cfg, onToken }),
    };

  const fullUser = prefix ? `${prefix}\n\n${user}` : user;
  switch (provider) {
    case 'openai':
      return { provider, text: await openai({ system, user: fullUser, images, maxTokens, cfg }) };
    case 'ollama':
      return {
        provider,
        text: await openai({ system, user: fullUser, images, maxTokens, cfg, ollama: true }),
      };
    case 'claude-cli':
      return { provider, text: await claudeCli({ system, user: fullUser, images }) };
    default:
      throw new Error(`Unknown llm.provider "${provider}"`);
  }
}

/** Pulls a JSON object out of a model answer, tolerating code fences, prose around it and trailing commas. */
export function extractJson(text) {
  let json = String(text).replace(/```(?:json)?/gi, '');
  const start = json.indexOf('{'),
    end = json.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('No JSON object found in the model answer.');
  json = json.slice(start, end + 1);
  try {
    return JSON.parse(json);
  } catch {
    // light repair: an extra closing brace or text after the object, trailing commas
    // and // comments are the usual offenders
    const first = firstObject(json);
    try {
      return JSON.parse(first);
    } catch {
      return JSON.parse(first.replace(/,\s*([}\]])/g, '$1').replace(/\/\/[^\n]*\n/g, '\n'));
    }
  }
}

/** The first balanced {...} in the text (strings and escapes respected), or the text itself. */
function firstObject(text) {
  let depth = 0,
    inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return text.slice(0, i + 1);
  }
  return text;
}
