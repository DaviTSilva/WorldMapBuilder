// End-to-end orchestration: story file -> finished map. Each stage is also available on its own
// through the CLI; this module only sequences them and reports progress.
//
//   1 analyse  (analysis/)  story -> world.json          language model + validator
//   2 sketch   (render/)    world.json -> sketch + guide deterministic
//   3 paint    (paint/)     sketch -> N painted variants SDXL + ControlNet in ComfyUI
//   4 refine   (paint/)     chosen variant -> upscaled   optional
//   5 compose  (render/)    painting + world.json -> SVG/PNG with every label as vector
import { basename, extname, resolve } from 'node:path';
import { existsSync, copyFileSync } from 'node:fs';
import { ROOT } from './core/config.mjs';
import { Project, slug } from './core/project.mjs';
import { analyze } from './analysis/analyze.mjs';
import { ManualStep } from './analysis/llm.mjs';
import { validateWorld } from './analysis/validate.mjs';
import { buildSketch } from './render/sketch.mjs';
import { compose } from './render/compose.mjs';

/** Prints a validation report (errors red, warnings yellow) followed by the world's statistics. */
export function printReport(report, say = console.log) {
  for (const e of report.errors) say(`  \x1b[31merror\x1b[0m   ${e}`);
  for (const w of report.warnings) say(`  \x1b[33mwarning\x1b[0m ${w}`);
  say(`  ${JSON.stringify(report.stats ?? {})}`);
}

/**
 * Runs the whole pipeline for one or more story sources (files or folders). Re-running is cheap: finished analysis stages are reused.
 * @returns {Promise<object|null>} paths of the final files, or null when a manual LLM step is pending
 */
export async function buildMap(sources, o = {}, say = console.log) {
  sources = [sources].flat().filter(Boolean);
  if (!sources.length || !sources.every(s => existsSync(s)))
    throw new Error('Usage: wmb build <story-file|folder>... [--name n]');
  const first = sources[0];
  const name = slug(o.name || basename(first, extname(first)));
  const isNew = !Project.exists(name);
  const project = Project.create(name);
  project.update({ aspect: o.aspect || '16:9' });
  if (isNew) project.update({ creativity: o.cocreate ? 'cocreate' : 'story' });
  if (isNew || o.restart) await project.importStory(sources.map(s => resolve(s)));
  applyLlmFlags(project.cfg.llm, o);

  say(`\n[1/5] Analysing story -> map geometry   (project: ${project.name})`);
  try {
    const { report } = await analyze(project, {
      redo: o.redo,
      aspect: o.aspect,
      terrain: !o['no-terrain'],
      creativity: o.cocreate ? 'cocreate' : o['story-only'] ? 'story' : undefined,
      say,
    });
    printReport(report, say);
  } catch (e) {
    if (!(e instanceof ManualStep)) throw e;
    say(
      `\nManual step needed: paste ${e.promptFile} into a chat model, save the answer as ${e.answerFile}, then re-run this command.`,
    );
    return null;
  }

  say('\n[2/5] Drawing structural sketch');
  buildSketch(project.world(), project.file('sketch'));

  say('\n[3/5] Painting variants (ComfyUI)');
  const { paintDrafts, refine } = await import('./paint/paint.mjs'); // ComfyUI client loads only when needed
  const seeds = Array.from({ length: Number(o.seeds) || 2 }, (_, i) => i + 1);
  await paintDrafts(project, { seeds, style: o.style, extra: o.prompt, opts: artOptions(o), say });

  if (o.draft || o['no-refine']) say('\n[4/5] Refine skipped');
  else {
    say('\n[4/5] Refining chosen variant');
    await refine(project, { say });
  }

  say('\n[5/5] Composing labelled map');
  const result = compose(project, { pngWidth: Number(o.width) || 3840, styleId: o.style });
  say(
    `\nDone.\n  SVG: ${result.svg}\n  PNG: ${result.png}\n` +
      `  Other painted variants are in ${project.file('art')} (pick one: wmb pick ${project.name} <seed>; then wmb compose ${project.name})`,
  );
  return result;
}

/** Installation check: runs the bundled example through every stage except the language model. */
export async function selftest(o = {}, say = console.log) {
  const example = resolve(ROOT, 'examples', 'vesper');
  const project = Project.create('selftest');
  project.update({ aspect: '16:9' });
  await project.importStory(resolve(example, 'story.md'));
  copyFileSync(resolve(example, 'world.json'), project.file('world.json'));

  say('[1/4] validating example world');
  const report = validateWorld(project.world());
  printReport(report, say);
  if (report.errors.length) throw new Error('example world invalid');

  say('[2/4] sketch');
  buildSketch(project.world(), project.file('sketch'));

  if (o['no-art']) say('[3/4] painting skipped (--no-art)');
  else {
    say('[3/4] painting 1 variant with ComfyUI (first run loads models: can take a few minutes)');
    const { paintDrafts } = await import('./paint/paint.mjs');
    await paintDrafts(project, { seeds: [1], say });
  }

  say('[4/4] compose');
  const result = compose(project, { pngWidth: 2400 });
  say(`\nSelf-test passed.\n  ${result.png}\n  ${result.svg}`);
  return result;
}

// ---- option helpers shared with the CLI ----------------------------------------------------------

export function applyLlmFlags(llm, o) {
  if (o.provider) llm.provider = o.provider;
  if (o.model) llm.model = o.model;
  if (o['base-url']) llm.baseUrl = o['base-url'];
}

const numberOrUndefined = v => (v === undefined || v === true ? undefined : Number(v));

/** Painter overrides from flags (--denoise --strength --steps --cfg --end); absent flags fall back to the style. */
export function artOptions(o) {
  const options = {
    denoise: numberOrUndefined(o.denoise),
    strength: numberOrUndefined(o.strength),
    steps: numberOrUndefined(o.steps),
    cfg: numberOrUndefined(o.cfg),
    endPercent: numberOrUndefined(o.end),
    fromBase: o['from-base'] ? true : undefined,
    depthStrength: numberOrUndefined(o['depth-strength']),
    regionStrength: numberOrUndefined(o['region-strength']),
    regionEnd: numberOrUndefined(o['region-end']),
    refineRegions: o['refine-regions'] ? true : undefined,
  };
  return Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined));
}
