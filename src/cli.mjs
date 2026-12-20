// Command-line interface. Every command is a small handler in COMMANDS; heavy modules (ComfyUI client,
// installer, Studio server) are imported lazily so `wmb check` or `wmb compose` start instantly.
import { resolve } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { Project, slug, PROJECTS_DIR } from './core/project.mjs';
import { loadConfig } from './core/config.mjs';
import { loadStyles } from './paint/styles.mjs';
import { buildMap, selftest, printReport, applyLlmFlags, artOptions } from './pipeline.mjs';

/** --cocreate lets the model add places the story does not name; --story-only goes back to the default. */
export const creativityFlag = o =>
  o.cocreate ? 'cocreate' : o['story-only'] ? 'story' : undefined;

const HELP = `
WorldMapBuilder — turn a story into a political, geographic and narrative map.

  wmb build <story...> [--name n] [--style id] [--seeds 3] [--draft] [--aspect 16:9] [--cocreate]
        Whole pipeline: analyse -> sketch -> paint -> refine -> final SVG/PNG.
        <story...> is one or more files (.md .txt .docx .html .pdf) or folders of them.
  wmb studio [--port 8787]          Browser UI (drop a story file, watch it build)

Step by step (each step is re-runnable, projects live in ./projects/<name>):
  wmb new <name> <story...> [--aspect 16:9] [--cocreate]   (or --story <file>, repeatable)
  wmb add <name> <story...>         add more documents to a project's story
  wmb analyze <name> [--redo digest|design|world|all] [--provider anthropic|openai|ollama|claude-cli|manual] [--model m] [--cocreate|--story-only]
                                    [--no-terrain]  the model draws the land itself instead of a terrain plan
                                    [--full-story]  send a long story whole instead of its geographic excerpt
  wmb check <name>                  validate world.json (geometry + consistency)
  wmb import-base <name> <image> [--columns 800]   take the coastline from an image (PNG/JPEG/WebP covering the map)
  wmb metrics <name> [--json]       shape metrics: islands, coast, rivers, biomes, forest cover
  wmb terrain <name> [--res 4]      draw land, ranges, rivers, biomes and sea features from the terrain plan
  wmb sketch <name>                 world.json -> sketch/sketch.png + guide.png
  wmb art <name> [--style id] [--seeds 1,2,3] [--denoise .6] [--prompt "extra words"] [--from-base] [--depth-strength .5] [--region-strength 1.5] [--region-end .6]
  wmb pick <name> <seed>            choose which painted variant to use
  wmb refine <name> [--scale 1.5] [--refine-regions]   upscale + add detail to the chosen variant
  wmb compose <name> [--width 3840] [--no-embed]   final labelled SVG + PNG
  wmb critique <name> [--image f] [--reference f] [--saved] [--apply] [--proposed f]
                                    a vision model reviews the painting; --apply sends its geometry
                                    findings back as a repair (kept only if no worse)

Utilities:
  wmb setup [--prefix dir] [--models-only] [--models-dir dir] [--fresh]   install ComfyUI + models
  wmb doctor [--write]              check the environment
  wmb comfy start|stop|status       manage the ComfyUI server WorldMapBuilder starts (kept alive between steps)
  wmb styles                        list art styles
  wmb list                          list projects
  wmb selftest [--no-art]           run the bundled example end to end (checks your install)
`;

const say = (...a) => console.log(...a);

/** Minimal flag parser: `--key value`, `--flag` (true) and positionals. A repeated flag becomes an array. */
function parseArgs(argv) {
  const positional = [],
    flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const next = argv[i + 1];
    const key = arg.slice(2);
    let value = true;
    if (next !== undefined && !next.startsWith('--')) {
      value = next;
      i++;
    }
    flags[key] = key in flags ? [flags[key], value].flat() : value;
  }
  return { pos: positional, o: flags };
}

function openProject(name) {
  if (!name) throw new Error('Project name missing. See: wmb list');
  return Project.open(slug(name));
}

const COMMANDS = {
  help: () => say(HELP),

  async doctor(_, o) {
    const { doctor } = await import('./setup/doctor.mjs');
    process.exitCode = (await doctor({ write: !!o.write })) ? 1 : 0;
  },

  async setup(_, o) {
    const { setup } = await import('./setup/install.mjs');
    await setup(o);
  },

  async studio(_, o) {
    const { studio } = await import('./studio/server.mjs');
    await studio({ port: Number(o.port) || 8787, open: !o['no-open'] });
  },

  async comfy([sub = 'status']) {
    const { Comfy } = await import('./paint/comfy.mjs');
    const cfg = loadConfig();
    const comfy = new Comfy(cfg.comfy);
    if (sub === 'stop')
      say(
        Comfy.stopManaged()
          ? 'Stopped the ComfyUI server started by WorldMapBuilder.'
          : 'No ComfyUI started by WorldMapBuilder is running (servers you opened yourself are never stopped).',
      );
    else if (sub === 'start') {
      await comfy.ensure(say);
      say(`ComfyUI ready at ${cfg.comfy.url}`);
    } else {
      const running = (await comfy.up()) ? 'running' : 'not running';
      say(
        `${running} at ${cfg.comfy.url}${Comfy.managed() ? ' (started by WorldMapBuilder)' : ''}`,
      );
    }
  },

  list() {
    const names = Project.list();
    if (!names.length) return say(`No projects yet in ${PROJECTS_DIR}`);
    for (const n of names) say(`  ${n}${Project.open(n).hasWorld() ? '' : '  (not analysed)'}`);
  },

  styles() {
    for (const [id, style] of Object.entries(loadStyles().styles))
      say(`  ${id.padEnd(20)} ${style.label}`);
  },

  async new([name, ...storyArgs], o) {
    const sources = [...[o.story ?? []].flat(), ...storyArgs].map(p => resolve(p));
    if (!name || !sources.length) throw new Error('Usage: wmb new <name> <story-file|folder>...');
    const project = Project.create(name);
    project.update({ aspect: o.aspect || '16:9', creativity: o.cocreate ? 'cocreate' : 'story' });
    const chars = await project.importStory(sources);
    say(
      `Project "${project.name}" created from ${project.sources().length} document(s), ${chars} characters.\n` +
        `Next: wmb analyze ${project.name}`,
    );
  },

  async add([name, ...storyArgs]) {
    const project = openProject(name);
    if (!storyArgs.length) throw new Error('Usage: wmb add <name> <story-file|folder>...');
    const chars = await project.importStory(
      storyArgs.map(p => resolve(p)),
      { append: true },
    );
    say(
      `${project.name} now has ${project.sources().length} document(s), ${chars} characters.\n` +
        `Next: wmb analyze ${project.name}   (stages that depend on the story are redone automatically)`,
    );
  },

  async analyze([name], o) {
    const project = openProject(name);
    applyLlmFlags(project.cfg.llm, o);
    const { analyze } = await import('./analysis/analyze.mjs');
    const { ManualStep } = await import('./analysis/llm.mjs');
    try {
      const { report } = await analyze(project, {
        redo: o.redo === true ? 'all' : o.redo,
        aspect: o.aspect,
        terrain: !o['no-terrain'],
        fullStory: !!o['full-story'],
        creativity: creativityFlag(o),
        say,
      });
      printReport(report);
      say(`\nworld.json saved. Next: wmb sketch ${project.name}`);
    } catch (e) {
      if (!(e instanceof ManualStep)) throw e;
      say(
        '\nNo language-model provider is configured, so this step is manual:\n' +
          `  1. Open ${e.promptFile}\n` +
          '  2. Paste its whole content into any capable chat model (Claude, ChatGPT, Gemini...)\n' +
          `  3. Save the answer as ${e.answerFile}\n` +
          `  4. Run again: wmb analyze ${project.name}`,
      );
    }
  },

  async check([name]) {
    const { validateWorld } = await import('./analysis/validate.mjs');
    const { checkInvented } = await import('./analysis/invented.mjs');
    const project = openProject(name);
    const world = project.world();
    const report = validateWorld(world);
    // a map analysed from a story shows only what the story names, unless it was co-created
    if (world.meta.creativity === 'story') {
      const story = (() => {
        try {
          return project.story();
        } catch {
          return '';
        }
      })();
      if (story) report.errors.push(...checkInvented(structuredClone(world), story));
    }
    printReport(report);
    process.exitCode = report.errors.length ? 1 : 0;
  },

  async 'import-base'([name, image], o) {
    if (!name || !image) throw new Error('Usage: wmb import-base <name> <image>');
    const project = openProject(name);
    const { importBase, storeBase } = await import('./analysis/base-image.mjs');
    const before = project.hasWorld()
      ? project.world()
      : { meta: { title: project.name, aspect: project.state().aspect || '16:9' }, land: [] };
    const result = importBase(before, resolve(image), { columns: Number(o.columns) || 800 });
    storeBase(project, resolve(image));
    project.saveWorld(result.world);
    say(
      `Coastline imported: ${result.landmasses} landmass(es), ${result.islands} island(s)` +
        `${result.dropped ? `, ${result.dropped} speck(s) ignored` : ''}.\n` +
        `Next: wmb check ${project.name}   (nations must still cover the new land)`,
    );
  },

  async metrics([name], o) {
    const { shapeReport, formatShapeReport } = await import('./analysis/shape.mjs');
    const report = shapeReport(openProject(name).world());
    say(o.json ? JSON.stringify(report.metrics, null, 2) : formatShapeReport(report));
  },

  async critique([name], o) {
    const project = openProject(name);
    applyLlmFlags(project.cfg.llm, o);
    const { critique, loadCritique, applyCritique, judgeProposal, formatCritique } =
      await import('./analysis/critique.mjs');
    const { ManualStep } = await import('./analysis/llm.mjs');
    const { readFileSync } = await import('node:fs');
    const manual = e => {
      if (!(e instanceof ManualStep)) throw e;
      say(
        '\nNo vision model is configured, so this step is manual:\n' +
          `  1. Open ${e.promptFile}\n` +
          '  2. Paste it into a chat model that sees images, attaching the images it lists\n' +
          `  3. Save the answer as ${e.answerFile}\n` +
          `  4. Run: wmb critique ${project.name} ${e.answerFile.endsWith('critique.json') ? '--saved' : '--proposed ' + e.answerFile}`,
      );
    };
    try {
      if (o.proposed) {
        const r = judgeProposal(project, JSON.parse(readFileSync(o.proposed, 'utf8')), { say });
        say(r.reason);
        return;
      }
      const result = o.saved
        ? loadCritique(project)
        : await critique(project, { image: o.image, reference: o.reference, say });
      if (!result) throw new Error(`No saved critique. Run: wmb critique ${project.name}`);
      say(formatCritique(result, o.image || 'painting'));
      say(`Saved: ${project.file('critique', 'critique.md')}`);
      if (o.apply) say((await applyCritique(project, result, { say })).reason);
    } catch (e) {
      manual(e);
    }
  },

  async terrain([name], o) {
    const project = openProject(name);
    const { generateTerrain } = await import('./terrain/generate.mjs');
    const { autofix } = await import('./analysis/autofix.mjs');
    const { validateWorld } = await import('./analysis/validate.mjs');
    const { shapeReport, formatShapeReport } = await import('./analysis/shape.mjs');
    const res = Number(o.res) || 4;
    const { world, warnings } = generateTerrain(project.world(), { res });
    warnings.forEach(w => say(`  terrain: ${w}`));
    // the story's places that are still missing (needs the digest of wmb analyze)
    const digestFile = project.file('01-digest.json');
    if (existsSync(digestFile)) {
      const { schemaCoverage } = await import('./analysis/coverage.mjs');
      world.meta.coverage = schemaCoverage(JSON.parse(readFileSync(digestFile, 'utf8')), world);
    }
    const fixed = autofix(world);
    fixed.notes.forEach(note => say(`  autofix: ${note}`));
    project.saveWorld(fixed.world);
    say(`land: ${fixed.world.land.length} polygon(s), ranges: ${fixed.world.mountains.length}`);
    printReport(validateWorld(fixed.world));
    say('\n' + formatShapeReport(shapeReport(fixed.world)));
    say(`\nworld.json updated. Next: wmb sketch ${project.name}`);
  },

  async sketch([name]) {
    const project = openProject(name);
    const { buildSketch } = await import('./render/sketch.mjs');
    const out = buildSketch(project.world(), project.file('sketch'));
    say(`sketch: ${out.sketch}\nguide:  ${out.guide}`);
  },

  async art([name], o) {
    const project = openProject(name);
    if (!existsSync(project.file('sketch', 'sketch.png'))) await COMMANDS.sketch([name]);
    const { paintDrafts } = await import('./paint/paint.mjs');
    const seeds = String(o.seeds ?? '1,2,3')
      .split(',')
      .map(Number);
    const drafts = await paintDrafts(project, {
      seeds,
      style: o.style,
      extra: o.prompt,
      opts: artOptions(o),
      say,
    });
    say(
      `\n${drafts.length} variant(s) in ${project.file('art')}. ` +
        `Pick one: wmb pick ${project.name} <seed>   (default: ${drafts[0].seed})`,
    );
  },

  async pick([name, seed]) {
    const { chooseArt } = await import('./paint/paint.mjs');
    chooseArt(openProject(name), Number(seed));
    say(`Using seed ${seed}.`);
  },

  async refine([name], o) {
    const project = openProject(name);
    const { refine } = await import('./paint/paint.mjs');
    const file = await refine(project, {
      seed: o.seed ? Number(o.seed) : undefined,
      scale: Number(o.scale) || 1.5,
      opts: artOptions(o),
      say,
    });
    say(`refined: ${file}`);
  },

  async compose([name], o) {
    const project = openProject(name);
    const { compose } = await import('./render/compose.mjs');
    const out = compose(project, {
      pngWidth: Number(o.width) || 3840,
      embed: !o['no-embed'],
      styleId: o.style,
    });
    say(
      `SVG: ${out.svg}\nPNG: ${out.png}\nOverlay only (labels/borders without art): ${out.overlay}`,
    );
    say(`Labels: ${out.stats.placed} placed, ${out.stats.forced} without a collision-free spot`);
    const { formatQA } = await import('./render/qa.mjs');
    say(formatQA(out.qa));
    say(`QA: ${out.qa.total} issue(s) (details: ${out.qaFile})`);
  },

  build: (sources, o) => buildMap(sources, o, say),
  selftest: (_, o) => selftest(o, say),
};

export async function main(argv) {
  const [command = 'help', ...rest] = argv;
  const { pos, o } = parseArgs(rest);
  const handler = ['--help', '-h'].includes(command)
    ? COMMANDS.help
    : Object.hasOwn(COMMANDS, command) && COMMANDS[command];
  if (!handler) {
    say(`Unknown command "${command}".\n${HELP}`);
    process.exitCode = 1;
    return;
  }
  await handler(pos, o);
}
