// Visual critic: a vision model looks at the painted map and says why it does or does not look like a
// real place. The shape metrics (shape.mjs) only see world.json; this sees what the painter made of it.
//
//   critique        painting (+ optional reference) -> critique.json + critique.md
//   applyCritique   findings with fix "world" -> repair prompt -> autofix -> validate; the new world is
//                   kept only if it has no more errors and meets no fewer shape criteria than before
//
// Images are downscaled to 1568 px on the long side first (the size vision models work at), so a
// 4K final map neither hits upload limits nor costs more tokens than it can use.
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { frameOf, normalize, DEFAULT_SEED } from '../core/schema.mjs';
import { polyArea, bounds } from '../core/geometry.mjs';
import { svgToPngBuffer } from '../render/raster.mjs';
import { complete, extractJson, ManualStep } from './llm.mjs';
import { shapeReport, formatShapeReport } from './shape.mjs';
import { validateWorld, formatReport } from './validate.mjs';
import { autofix } from './autofix.mjs';

const PROMPTS_DIR = resolve(import.meta.dirname, 'prompts');
const template = name => readFileSync(resolve(PROMPTS_DIR, name), 'utf8');
const fill = (text, vars) => text.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? `{{${k}}}`);
const VIEW_SIZE = 1568;
const SEVERITY = { high: 0, medium: 1, low: 2 };

/** The image to critique: the composed map if there is one, else the best painting. */
export function critiqueTarget(project) {
  const final = project.file('final', 'map.png');
  if (existsSync(final)) return final;
  const art = project.bestArt();
  if (!art) throw new Error(`Nothing painted yet. Run: wmb art ${project.name}`);
  return art;
}

/** PNG size from its header, or null for other formats. */
function pngSize(buffer) {
  if (buffer.toString('ascii', 1, 4) !== 'PNG') return null;
  return { w: buffer.readUInt32BE(16), h: buffer.readUInt32BE(20) };
}

/** Writes a copy no larger than VIEW_SIZE on its long side; returns its path (or the original). */
export function viewCopy(file, outFile) {
  const buffer = readFileSync(file);
  const size = pngSize(buffer);
  if (!size || Math.max(size.w, size.h) <= VIEW_SIZE) return file;
  const k = VIEW_SIZE / Math.max(size.w, size.h);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size.w}" height="${size.h}"><image width="${size.w}" height="${size.h}" href="data:image/png;base64,${buffer.toString('base64')}"/></svg>`;
  writeFileSync(outFile, svgToPngBuffer(svg, { width: Math.round(size.w * k) }));
  return outFile;
}

const box = pts => {
  const b = bounds(pts);
  return `[${[b.x0, b.y0, b.x1, b.y1].map(v => v.toFixed(0)).join(', ')}]`;
};

/** A compact, model-readable digest of world.json: what is meant to be where. */
export function worldSummary(world) {
  const w = normalize(world);
  const lines = [];
  const named = (x, i) => x.name || x.id || `#${i}`;
  lines.push(`Title: ${w.meta.title}`);
  // islets below 2 u² are listed as a count: one line each drowns the summary
  const islets = w.land.filter(l => Math.abs(polyArea(l.polygon)) < 2);
  w.land
    .filter(l => !islets.includes(l))
    .forEach((l, i) =>
      lines.push(
        `land ${named(l, i)}: area ${Math.abs(polyArea(l.polygon)).toFixed(0)} u², box ${box(l.polygon)}`,
      ),
    );
  if (islets.length)
    lines.push(`${islets.length} islets under 2 u², box ${box(islets.flatMap(l => l.polygon))}`);
  w.mountains.forEach((m, i) => lines.push(`range ${named(m, i)}: box ${box(m.path)}`));
  w.rivers.forEach((r, i) =>
    lines.push(`river ${named(r, i)}${r.major ? ' (major)' : ''}: box ${box(r.path)}`),
  );
  const biomes = {};
  for (const b of w.biomes) (biomes[b.type] ||= []).push(box(b.polygon));
  for (const [type, boxes] of Object.entries(biomes))
    lines.push(`biome ${type}: ${boxes.slice(0, 6).join(' ')}${boxes.length > 6 ? ' ...' : ''}`);
  if (w.seas.length) lines.push(`seas: ${w.seas.map(s => s.name).join(', ')}`);
  if (w.meta.artDirection) lines.push(`Art direction: ${w.meta.artDirection}`);
  return lines.join('\n');
}

/** Sorts and sanity-checks a critique answer. */
export function normalizeCritique(raw) {
  const findings = (Array.isArray(raw.findings) ? raw.findings : [])
    .filter(f => f && f.problem)
    .map((f, i) => ({
      id: f.id || `f${i + 1}`,
      severity: f.severity in SEVERITY ? f.severity : 'medium',
      category: f.category || 'other',
      where: f.where || '',
      problem: f.problem,
      fix: ['world', 'paint', 'compose'].includes(f.fix) ? f.fix : 'world',
      suggestion: f.suggestion || '',
    }))
    .sort((a, b) => SEVERITY[a.severity] - SEVERITY[b.severity]);
  return {
    verdict: ['accept', 'revise', 'reject'].includes(raw.verdict) ? raw.verdict : 'revise',
    looksLikeAPlace: Number(raw.looksLikeAPlace) || 0,
    scores: raw.scores || {},
    findings,
  };
}

/** Markdown report of a critique, for people. */
export function formatCritique(c, image) {
  const scores = Object.entries(c.scores)
    .map(([k, v]) => `${k} ${v}`)
    .join(' · ');
  const rows = c.findings.map(
    f =>
      `| ${f.id} | ${f.severity} | ${f.category} | ${f.fix} | ${f.where} | ${f.problem} | ${f.suggestion} |`,
  );
  return [
    `# Critique: ${c.verdict} (looks like a place: ${c.looksLikeAPlace}/10)`,
    '',
    `Image: \`${image}\``,
    scores ? `\nScores: ${scores}` : '',
    '',
    '| id | severity | category | fix | where | problem | suggestion |',
    '|---|---|---|---|---|---|---|',
    ...rows,
    '',
  ].join('\n');
}

/**
 * Asks a vision model to critique the painting. Writes critique.json and critique.md.
 * @throws {ManualStep} with the prompt on disk when no model is configured
 */
export async function critique(project, { image, reference, say = console.log } = {}) {
  const world = project.world();
  const target = image ? resolve(image) : critiqueTarget(project);
  const dir = project.file('critique');
  mkdirSync(dir, { recursive: true });
  const images = [viewCopy(target, resolve(dir, 'view.png'))];
  if (reference) images.push(viewCopy(resolve(reference), resolve(dir, 'reference-view.png')));

  const prompt = fill(template('critique.md'), {
    REFERENCE_NOTE: reference
      ? '; the second image is an approved reference for the same world: keep what it does well'
      : '',
    H: frameOf(normalize(world)).H,
    SUMMARY: worldSummary(world),
    METRICS: formatShapeReport(shapeReport(world)),
  });
  const manualFile = project.file('manual', 'critique.prompt.md');
  say(`  [critique] showing ${images.length} image(s) to the model ...`);
  let text;
  try {
    ({ text } = await complete({
      system: 'You are a meticulous reviewer of fantasy maps. Answer with JSON only.',
      user: prompt,
      images,
      maxTokens: 8000,
      cfg: project.cfg.llm,
      manualFile,
    }));
  } catch (e) {
    if (!(e instanceof ManualStep)) throw e;
    mkdirSync(project.file('manual'), { recursive: true });
    writeFileSync(
      manualFile,
      `# ATTACH THESE IMAGES\n\n${images.map(f => `- ${f}`).join('\n')}\n\n# PROMPT\n\n${prompt}\n`,
    );
    e.promptFile = manualFile;
    e.answerFile = project.file('critique', 'critique.json');
    throw e;
  }
  const result = normalizeCritique(extractJson(text));
  saveCritique(project, result, target);
  return result;
}

function saveCritique(project, result, image) {
  writeFileSync(project.file('critique', 'critique.json'), JSON.stringify(result, null, 2) + '\n');
  writeFileSync(project.file('critique', 'critique.md'), formatCritique(result, image));
}

/** Reads a critique answered by hand (manual provider) or saved earlier. */
export function loadCritique(project) {
  const file = project.file('critique', 'critique.json');
  if (!existsSync(file)) return null;
  const result = normalizeCritique(extractJson(readFileSync(file, 'utf8')));
  saveCritique(project, result, '(saved answer)');
  return result;
}

const passed = world => shapeReport(world).metrics.filter(m => m.ok === true).length;

/**
 * Sends the "world" findings to the model as a repair. The answer is autofixed and validated; it
 * replaces world.json only if it has no more errors and meets no fewer shape criteria. The previous
 * world is kept as world.before-critique.json either way.
 * @returns {Promise<{ applied: boolean, reason: string }>}
 */
export async function applyCritique(project, result, { say = console.log } = {}) {
  const findings = result.findings.filter(f => f.fix === 'world');
  if (!findings.length) return { applied: false, reason: 'no finding asks for a world change' };
  const before = project.world();
  const aspect = before.meta?.aspect || '16:9';
  const prompt = fill(template('critique-repair.md'), {
    H: frameOf(normalize(before)).H,
    FINDINGS: findings
      .map(f => `- [${f.severity}] ${f.category} at ${f.where}: ${f.problem} -> ${f.suggestion}`)
      .join('\n'),
    JSON: JSON.stringify(before),
  });
  const manualFile = project.file('manual', 'critique-repair.prompt.md');
  let text;
  try {
    ({ text } = await complete({
      system: 'You edit fantasy map geometry. Answer with the complete JSON only.',
      user: prompt,
      maxTokens: 32000,
      cfg: project.cfg.llm,
      manualFile,
    }));
  } catch (e) {
    if (!(e instanceof ManualStep)) throw e;
    mkdirSync(project.file('manual'), { recursive: true });
    writeFileSync(manualFile, prompt);
    e.promptFile = manualFile;
    e.answerFile = project.file('critique', 'world.proposed.json');
    throw e;
  }
  return judgeProposal(project, extractJson(text), { aspect, say });
}

/** Accepts a proposed world only if it is not worse than the current one. */
export function judgeProposal(project, proposed, { aspect, say = console.log } = {}) {
  const before = project.world();
  const fixed = autofix({
    ...proposed,
    meta: {
      ...proposed.meta,
      aspect: aspect || before.meta?.aspect,
      seed: Number(proposed.meta?.seed) || DEFAULT_SEED,
    },
  });
  fixed.notes.forEach(note => say(`  autofix: ${note}`));
  const after = fixed.world;
  writeFileSync(project.file('critique', 'world.proposed.json'), JSON.stringify(after, null, 2));
  const errs = w => validateWorld(w).errors.length;
  const [e0, e1, s0, s1] = [errs(before), errs(after), passed(before), passed(after)];
  say(`  errors ${e0} -> ${e1}, shape criteria met ${s0} -> ${s1}`);
  if (e1 > e0 || s1 < s0) {
    say(formatReport({ errors: validateWorld(after).errors, warnings: [] }));
    return {
      applied: false,
      reason: 'the proposal is worse than the current world; kept the old one',
    };
  }
  copyFileSync(project.file('world.json'), project.file('world.before-critique.json'));
  project.saveWorld(after);
  return { applied: true, reason: 'world.json updated (previous: world.before-critique.json)' };
}
