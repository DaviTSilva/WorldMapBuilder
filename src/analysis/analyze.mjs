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
import { checkInvented } from './invented.mjs';
import { terrainText, validateTerrain } from '../terrain/plan.mjs';
import { generateTerrain } from '../terrain/generate.mjs';
import { geoExcerpt, EXCERPT } from './extract.mjs';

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
 * What the model may name. 'story' (the default): only what the story names; the land itself
 * (coast, relief, rivers, climate) is still shaped where the story is silent. 'cocreate': the model
 * may also add towns, landmarks and routes the geography justifies, each marked as a proposal and
 * drawn on the map with an asterisk.
 */
export const CREATIVITY = ['story', 'cocreate'];
const PLACES_RULES = {
  story: {
    SETTLEMENTS:
      'every city, town and settlement the story names, and no other: this map shows only what the story names, so do not invent a town to fill land.',
    FILL: 'Land the story says nothing about stays unnamed, however large: do not add towns, landmarks or routes the story does not name (the user has not asked for co-creation).',
    CHECK_INVENTED:
      'Check that every named city, landmark, region and route is named in the story; remove any that is not.',
    WORLD_PLACES:
      'Name only what the design (and so the story) names: no invented cities, landmarks, regions or routes. A validator rejects names that are not in the story.',
  },
  cocreate: {
    SETTLEMENTS:
      'every named city from the story plus the extra ones the geography needs (aim for 4-7 per major nation; none need be invented where nobody lives). Mark each invented one *(proposal)*.',
    FILL: 'The user asked for co-creation: on a political or regional map, fill large blank interiors with what the story and the geography justify (a secondary town, a landmark, a route) and mark each *(proposal)*.',
    CHECK_INVENTED: 'Mark everything you invented that the story did not state with *(proposal)*.',
    WORLD_PLACES:
      'The user asked for co-creation: on a political or regional map, leave no large blank interior (every point of land within about 9 units of a named feature: city, landmark, river, range, route; a validator reports the emptiest spot). Give every city, landmark and route you invented "proposal": true.',
  },
};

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
  {
    redo = null,
    aspect,
    docLang,
    maxRepairs = 3,
    terrain = true,
    fullStory = false,
    creativity,
    say = console.log,
  } = {},
) {
  const aspectKey = aspect || project.state().aspect || '16:9';
  if (!ASPECTS[aspectKey])
    throw new Error(`Unknown aspect "${aspectKey}". Use: ${Object.keys(ASPECTS).join(', ')}`);
  const previousMode = project.state().creativity || 'story';
  const mode = creativity || previousMode;
  if (!CREATIVITY.includes(mode))
    throw new Error(`Unknown creativity "${mode}". Use: ${CREATIVITY.join(', ')}`);
  project.update({ aspect: aspectKey, creativity: mode });
  const placesRules = PLACES_RULES[mode];
  const frame = frameOf({ meta: { aspect: aspectKey } });

  let story = project.story();
  const wholeStory = story;
  let candidates = '';
  if (story.length > EXCERPT.threshold && !fullStory) {
    ({ story, candidates } = excerptStory(project, story, say));
  } else if (story.length > MAX_STORY_CHARS) {
    say(`! story has ${story.length} characters; using the first ${MAX_STORY_CHARS}.`);
    story = story.slice(0, MAX_STORY_CHARS);
  }
  const styles = styleIds().join(' | ');
  const ask = makeAsker(project, story, say);
  let firstRedo = !redo ? Infinity : redo === 'all' ? 0 : STAGES.indexOf(redo);
  // what the model may name changed: the design and the world are redone
  if (mode !== previousMode && existsSync(project.file(OUTPUT_FILE.design))) {
    say(
      `  places: ${mode === 'story' ? 'only what the story names' : 'co-creation'} (was ${previousMode}): redoing design`,
    );
    firstRedo = Math.min(firstRedo, STAGES.indexOf('design'));
  }
  const storyCheck = world => {
    world.meta.creativity = mode;
    return checkInvented(world, wholeStory, { digest, creativity: mode });
  };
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
    digest = extractJson(
      await ask('digest', fill(template('digest.md'), { STYLES: styles }) + candidates),
    );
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
        ...placesRules,
      }),
    );
    writeFileSync(project.file(OUTPUT_FILE.design), design.trim() + '\n');
    say(`  design written: ${OUTPUT_FILE.design} (you can edit it and re-run with --redo world)`);
  }

  // ---- 3. geometry -------------------------------------------------------------------------------
  if (reuse('world')) {
    say('  world.json already exists (use --redo world to regenerate); re-checking it.');
    const { world } = autofix(project.world());
    if (digest.mapFocus) world.meta.mapFocus = digest.mapFocus;
    world.meta.creativity = mode;
    world.meta.coverage = schemaCoverage(digest, world);
    const report = validateWorld(world);
    report.errors.push(...storyCheck(world));
    return saveResult(project, world, report);
  }
  const worldPrompt = fill(template('world.md'), {
    H: frame.H,
    SCHEMA: SCHEMA_TEXT,
    BIOMES: Object.keys(BIOMES).join(', '),
    STYLES: styles,
    EXAMPLE: JSON.stringify(fewShotExample()),
    TERRAIN: terrain ? fill(template('terrain.md'), { PLAN: terrainText() }) : '',
    DESIGN: design,
    ...placesRules,
  });
  let world = drawTerrain(finalize(extractJson(await ask('world', worldPrompt)), aspectKey), say);
  // places the user decided to leave off the map survive a new world
  const offMap = previousOffMap(project);

  // ---- 4. validate -> autofix -> repair loop ------------------------------------------------------
  let best = null;
  for (let attempt = 0; ; attempt++) {
    const fixed = autofix(world);
    world = fixed.world;
    // what kind of map the story needs is the digest's call, not the geometry stage's
    if (digest.mapFocus) world.meta.mapFocus = digest.mapFocus;
    world.meta.creativity = mode;
    fixed.notes.forEach(note => say(`  autofix: ${note}`));
    const report = validateWorld(world);
    report.errors.push(...storyCheck(world));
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

/**
 * A long story is read through its geographic excerpt (analysis/extract.mjs): the passages that say
 * where things are, every short or world-describing document whole, and a list of the place-like
 * names the scan found, so the digest misses none. The excerpt and the names are kept in the project
 * (00-excerpt.md, 00-gazetteer.json) to be read or edited; an edited excerpt is used as it is while it
 * is newer than story.md.
 */
function excerptStory(project, story, say) {
  const file = project.file('00-excerpt.md'),
    names = project.file('00-gazetteer.json');
  const fresh =
    existsSync(file) &&
    existsSync(names) &&
    statSync(file).mtimeMs >= statSync(project.file(project.storyFile())).mtimeMs;
  let text, gazetteer;
  if (fresh) {
    text = readFileSync(file, 'utf8');
    gazetteer = JSON.parse(readFileSync(names, 'utf8'));
    say(`  long story: reusing 00-excerpt.md (${text.length} characters)`);
  } else {
    const sources = project.sources();
    const result = geoExcerpt(sources.length ? sources : [{ name: 'story', text: story }]);
    ({ text, gazetteer } = result);
    writeFileSync(file, text);
    writeFileSync(names, JSON.stringify(gazetteer, null, 1));
    const s = result.stats;
    say(
      `  long story: ${s.chars} characters -> geographic excerpt of ${s.excerpt} (${Math.round((100 * s.excerpt) / s.chars)}%), ` +
        `${s.kept} of ${s.paragraphs} passages, ${s.covered} of ${s.places} place-like names covered (00-excerpt.md)`,
    );
  }
  const places = gazetteer.filter(g => g.placeLike).slice(0, 600);
  const candidates = places.length
    ? `\n\nThe STORY above is a geographic excerpt of a longer text ("[…]" marks cuts). A scan of the whole text found these capitalised names that often stand next to terrain words or prepositions of place, with their number of mentions; most are places, some are people or ships. Check each against the excerpt and include the places:\n${places.map(p => `${p.name} (${p.count})`).join(', ')}\n`
    : '';
  return { story: text, candidates };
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
