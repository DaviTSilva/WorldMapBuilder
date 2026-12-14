// Story -> world.json, in three language-model stages followed by a validate / repair loop.
//
//   1. digest   story -> 01-digest.json     facts, places, relations and constraints stated in the text
//   2. design   digest -> 02-geography.md   a reasoned geography (plates, climate, rivers, borders), in prose
//   3. world    design -> world.json        a terrain plan plus the political geometry in map units;
//                                           the code draws land, rivers and biomes from the plan
//                                           (terrain/generate.mjs; --no-terrain: the model draws them)
//   4. repair   validator report -> fixed world.json (up to `maxRepairs` rounds, best attempt kept)
//
// Splitting reading, reasoning and drawing keeps each prompt focused, gives the user an editable design
// document between the steps, and lets any stage be re-run on its own (`--redo design`).
// Every stage is resumable, like make: an artefact on disk is reused while it is newer than its input
// (story.md -> digest -> design -> world). Adding a document or hand-editing the design therefore
// re-runs exactly the stages that depend on it; `--redo` forces a stage and everything after it.
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT } from '../core/config.mjs';
import { SCHEMA_TEXT, ASPECTS, BIOMES, frameOf, normalize, DEFAULT_SEED } from '../core/schema.mjs';
import { styleIds } from '../paint/styles.mjs';
import { complete, extractJson, ManualStep, detectProvider } from './llm.mjs';
import { validateWorld, formatReport } from './validate.mjs';
import { autofix } from './autofix.mjs';
import { schemaCoverage } from './coverage.mjs';
import { terrainText, validateTerrain } from '../terrain/plan.mjs';
import { generateTerrain } from '../terrain/generate.mjs';

/** Lists the terrain generator owns: never sent back to the model when the world has a plan. */
const GENERATED = [
  'land',
  'islands',
  'mountains',
  'volcanoes',
  'rivers',
  'lakes',
  'biomes',
  'seaFeatures',
];

const PROMPTS_DIR = resolve(import.meta.dirname, 'prompts');
// ~100k tokens: room for a world bible plus a long narrative summary in one prompt
const MAX_STORY_CHARS = 400_000;
const STAGES = ['digest', 'design', 'world'];
const OUTPUT_FILE = { digest: '01-digest.json', design: '02-geography.md', world: 'world.json' };
const INPUT_FILE = { digest: 'story.md', design: OUTPUT_FILE.digest, world: OUTPUT_FILE.design };
const MAX_TOKENS = { digest: 8000, design: 16000, world: 32000, repair: 32000 };

const template = name => readFileSync(resolve(PROMPTS_DIR, name), 'utf8');
const fill = (text, vars) => text.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? `{{${k}}}`);

/**
 * @param {import('../core/project.mjs').Project} project
 * @param {object} [options]
 * @param {'digest'|'design'|'world'|'all'|null} [options.redo] first stage to regenerate
 * @param {boolean} [options.terrain] ask for a terrain plan and draw the land from it (default true)
 * @returns {Promise<{ world: object, report: { errors: string[], warnings: string[] } }>}
 * @throws {ManualStep} when no language model is available; the prompt has been written to disk
 */
export async function analyze(
  project,
  { redo = null, aspect, docLang, maxRepairs = 3, terrain = true, say = console.log } = {},
) {
  const aspectKey = aspect || project.state().aspect || '16:9';
  if (!ASPECTS[aspectKey])
    throw new Error(`Unknown aspect "${aspectKey}". Use: ${Object.keys(ASPECTS).join(', ')}`);
  project.update({ aspect: aspectKey });
  const frame = frameOf({ meta: { aspect: aspectKey } });

  let story = project.story();
  if (story.length > MAX_STORY_CHARS) {
    say(`! story has ${story.length} characters; using the first ${MAX_STORY_CHARS}.`);
    story = story.slice(0, MAX_STORY_CHARS);
  }
  const styles = styleIds().join(' | ');
  const ask = makeAsker(project, story, say);
  const firstRedo = !redo ? Infinity : redo === 'all' ? 0 : STAGES.indexOf(redo);
  const mtime = file => (existsSync(project.file(file)) ? statSync(project.file(file)).mtimeMs : 0);
  const reuse = stage => {
    const output = mtime(OUTPUT_FILE[stage]);
    if (!output || STAGES.indexOf(stage) >= firstRedo) return false;
    if (output >= mtime(INPUT_FILE[stage])) return true;
    say(`  ${INPUT_FILE[stage]} changed since ${OUTPUT_FILE[stage]} was made: redoing ${stage}`);
    return false;
  };

  // ---- 1. digest -------------------------------------------------------------------------------
  let digest;
  if (reuse('digest')) digest = JSON.parse(readFileSync(project.file(OUTPUT_FILE.digest), 'utf8'));
  else {
    digest = extractJson(await ask('digest', fill(template('digest.md'), { STYLES: styles })));
    writeFileSync(project.file(OUTPUT_FILE.digest), JSON.stringify(digest, null, 2));
    say(
      `  digest: ${digest.nations?.length ?? 0} nations, ${digest.places?.length ?? 0} places, ` +
        `${digest.constraints?.length ?? 0} constraints` +
        (digest.contradictions?.length ? `, ${digest.contradictions.length} contradiction(s)` : ''),
    );
  }

  // ---- 2. geography design (human-editable Markdown) ---------------------------------------------
  let design;
  if (reuse('design')) design = readFileSync(project.file(OUTPUT_FILE.design), 'utf8');
  else {
    const language = digest.language
      ? `the story's language (${digest.language})`
      : "the story's language";
    design = await ask(
      'design',
      fill(template('design.md'), {
        ASPECT: aspectKey,
        H: frame.H,
        DOC_LANG: docLang || language,
        DIGEST: JSON.stringify(digest, null, 1),
      }),
    );
    writeFileSync(project.file(OUTPUT_FILE.design), design.trim() + '\n');
    say(`  design written: ${OUTPUT_FILE.design} (you can edit it and re-run with --redo world)`);
  }

  // ---- 3. geometry -------------------------------------------------------------------------------
  if (reuse('world')) {
    say('  world.json already exists (use --redo world to regenerate); re-checking it.');
    const { world } = autofix(project.world());
    world.meta.coverage = schemaCoverage(digest, world);
    return saveResult(project, world, validateWorld(world));
  }
  const worldPrompt = fill(template('world.md'), {
    H: frame.H,
    SCHEMA: SCHEMA_TEXT,
    BIOMES: Object.keys(BIOMES).join(', '),
    STYLES: styles,
    EXAMPLE: JSON.stringify(fewShotExample()),
    TERRAIN: terrain ? fill(template('terrain.md'), { PLAN: terrainText() }) : '',
    DESIGN: design,
  });
  let world = drawTerrain(finalize(extractJson(await ask('world', worldPrompt)), aspectKey), say);
  // places the user decided to leave off the map survive a new world
  const offMap = previousOffMap(project);

  // ---- 4. validate -> autofix -> repair loop ------------------------------------------------------
  let best = null;
  for (let attempt = 0; ; attempt++) {
    const fixed = autofix(world);
    world = fixed.world;
    fixed.notes.forEach(note => say(`  autofix: ${note}`));
    const report = validateWorld(world);
    say(
      `  validation #${attempt}: ${report.errors.length} error(s), ${report.warnings.length} warning(s)`,
    );
    if (!best || report.errors.length < best.report.errors.length)
      best = { world: structuredClone(world), report };
    if (!report.errors.length || attempt >= maxRepairs) break;

    const repairPrompt = fill(template('repair.md'), {
      H: frame.H,
      REPORT: formatReport({ errors: report.errors, warnings: [] }),
      JSON: JSON.stringify(world.terrain ? withoutGenerated(world) : world),
    });
    const answer = await ask('repair', repairPrompt, { withStory: false });
    try {
      world = drawTerrain(finalize(extractJson(answer), aspectKey), say);
    } catch {
      say('  repair answer was not valid JSON; keeping the previous version.');
      break;
    }
  }
  if (offMap) best.world.meta.offMap = offMap;
  best.world.meta.coverage = schemaCoverage(digest, best.world);
  const { missing } = best.world.meta.coverage;
  if (missing.length)
    say(
      `  ${missing.length} place(s) of the story are not on the map: ${missing.map(m => m.name).join(', ')}`,
    );
  return saveResult(project, best.world, best.report);
}

/** meta.offMap of the project's current world.json, if any (a user decision, kept across runs). */
function previousOffMap(project) {
  try {
    return project.world().meta?.offMap ?? null;
  } catch {
    return null;
  }
}

/**
 * Draws the physical geography from the world's terrain plan, when it has a valid one. A plan with
 * errors is left as it is: the validator reports them and the repair round fixes the plan.
 */
function drawTerrain(world, say) {
  if (!world.terrain || validateTerrain(world).errors.length) return world;
  const { world: drawn, warnings } = generateTerrain(world);
  say(
    `  terrain: ${drawn.land.length} land polygon(s), ${drawn.rivers.length} river(s), ${drawn.biomes.length} biome(s), ${drawn.seaFeatures.length} sea feature(s)`,
  );
  warnings.forEach(w => say(`  terrain: ${w}`));
  return drawn;
}

const withoutGenerated = world =>
  Object.fromEntries(Object.entries(world).filter(([k]) => !GENERATED.includes(k)));

/**
 * Returns ask(stage, instructions) -> answer text. Handles logging, progress, the transcript in
 * llm-log/, and turning a ManualStep into a ready-to-paste prompt file.
 */
function makeAsker(project, story, say) {
  const cfg = project.cfg.llm;
  const system = template('system.md');
  const storyBlock = `STORY:\n"""\n${story}\n"""`;
  const logDir = project.file('llm-log');
  mkdirSync(logDir, { recursive: true });

  return async (stage, instructions, { withStory = true } = {}) => {
    const manualFile = project.file('manual', `${stage}.prompt.md`);
    say(`  [${stage}] asking the model (${await detectProvider(cfg)}) ...`);
    let shown = 0;
    try {
      const { text } = await complete({
        system,
        user: instructions,
        prefix: withStory ? storyBlock : undefined,
        maxTokens: MAX_TOKENS[stage],
        cfg,
        manualFile,
        onToken: chars => {
          if (chars - shown > 4000) {
            shown = chars;
            process.stdout.write(`\r    ${chars} chars received `);
          }
        },
      });
      if (shown) process.stdout.write('\n');
      writeFileSync(resolve(logDir, `${stage}-${Date.now()}.txt`), text);
      return text;
    } catch (e) {
      if (!(e instanceof ManualStep)) throw e;
      mkdirSync(project.file('manual'), { recursive: true });
      const story = withStory ? storyBlock + '\n\n' : '';
      writeFileSync(manualFile, `# SYSTEM\n\n${system}\n\n# USER\n\n${story}${instructions}\n`);
      e.stage = stage;
      e.promptFile = manualFile;
      e.answerFile = project.file(OUTPUT_FILE[stage] ?? OUTPUT_FILE.world);
      throw e;
    }
  };
}

function finalize(world, aspect) {
  const out = normalize(world);
  out.meta.aspect = aspect;
  out.meta.seed = Number(out.meta.seed) || DEFAULT_SEED;
  return out;
}

function saveResult(project, world, report) {
  project.saveWorld(world);
  writeFileSync(project.file('validation.txt'), formatReport(report) || 'clean');
  return { world, report };
}

/** The bundled example world, minus its long rationale: shows the model the expected shape and density. */
let cachedExample = null;
function fewShotExample() {
  if (!cachedExample) {
    const path = resolve(ROOT, 'examples', 'vesper', 'world.json');
    cachedExample = JSON.parse(readFileSync(path, 'utf8'));
    delete cachedExample.rationale;
  }
  return cachedExample;
}
