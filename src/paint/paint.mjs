// Painting stage: sends the sketch to ComfyUI and collects the results.
//
//   paintDrafts  N variants (one per seed), queued together so the GPU never idles between them
//   refine       upscale + detail pass over the chosen variant
//   chooseArt    record which variant the final map should use
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { Comfy } from './comfy.mjs';
import { resolveStyle } from './styles.mjs';
import { draftGraph, refineGraph } from './workflows.mjs';

/** Progress printer for long GPU jobs: live on a terminal, every 15 s when piped (Studio, CI logs). */
function progress(label) {
  let lastPrinted = -10;
  return seconds => {
    if (process.stdout.isTTY) process.stdout.write(`\r  ${label} ... ${seconds}s `);
    else if (seconds - lastPrinted >= 15) {
      lastPrinted = seconds;
      console.log(`  ${label} ... ${seconds}s`);
    }
  };
}

const elapsed = since => ((Date.now() - since) / 1000).toFixed(0);

/** Uploads sketch/depth.png when the sketch has one (sketches made before depth guidance do not). */
async function uploadDepth(comfy, project) {
  const file = project.file('sketch', 'depth.png');
  return existsSync(file) ? comfy.upload(file, `wmb-${project.name}-depth.png`) : null;
}

/** Uploads the sketch's region masks (sketch/regions/) and returns [{ image, text }] for the graphs. */
async function uploadRegions(comfy, project, opts) {
  const list = project.file('sketch', 'regions', 'regions.json');
  if (opts.regionStrength === 0 || !existsSync(list)) return [];
  const regions = [];
  for (const { id, text, file } of JSON.parse(readFileSync(list, 'utf8')))
    regions.push({
      text,
      image: await comfy.upload(
        project.file('sketch', 'regions', file),
        `wmb-${project.name}-region-${id}.png`,
      ),
    });
  return regions;
}

/** The base image stored by `wmb import-base`. */
function baseImage(project, world) {
  const file = world.meta?.base?.image && project.file(...world.meta.base.image.split('/'));
  if (!file || !existsSync(file))
    throw new Error(
      `--from-base needs a base image: run wmb import-base ${project.name} <image> first`,
    );
  return file;
}

/** Runs `work(comfy)` against a reachable ComfyUI (starting one if configured), then releases it. */
async function withComfy(project, say, work) {
  const comfy = new Comfy(project.cfg.comfy);
  const startedHere = await comfy.ensure(say);
  try {
    return await work(comfy);
  } finally {
    if (startedHere) comfy.stop(); // no-op when keepAlive leaves the server running for the next step
  }
}

/**
 * Paints one variant per seed. Returns [{ seed, file }] in seed order.
 * @param {import('../core/project.mjs').Project} project
 */
export async function paintDrafts(
  project,
  { seeds = [1, 2, 3], style: styleId, extra, opts = {}, say = console.log } = {},
) {
  const cfg = project.cfg.comfy,
    world = project.world();
  const style = resolveStyle(world, styleId);
  return withComfy(project, say, async comfy => {
    // --from-base: start from the imported base painting (wmb import-base) instead of the sketch, so
    // the painter restyles an image that already looks natural; the guide still pins the coast.
    const initFile = opts.fromBase
      ? baseImage(project, world)
      : project.file('sketch', 'sketch.png');
    const sketchName = await comfy.upload(
      initFile,
      `wmb-${project.name}-${opts.fromBase ? 'base' : 'sketch'}.png`,
    );
    const guideName = await comfy.upload(
      project.file('sketch', 'guide.png'),
      `wmb-${project.name}-guide.png`,
    );
    const depthName = await uploadDepth(comfy, project);
    const regions = await uploadRegions(comfy, project, opts);
    mkdirSync(project.file('art'), { recursive: true });

    // Queue every variant up front: ComfyUI runs them back to back and reuses the loaded models,
    // the text encodings and the encoded sketch (only the sampler differs between seeds).
    const jobs = [];
    for (const seed of seeds)
      jobs.push({
        seed,
        id: await comfy.queue(
          draftGraph({
            cfg,
            style,
            world,
            sketchName,
            guideName,
            depthName,
            regions,
            seed,
            extra,
            opts,
          }),
        ),
      });

    const done = [];
    let since = Date.now();
    for (const { seed, id } of jobs) {
      const outputs = await comfy.wait(id, { onTick: progress(`painting seed ${seed}`) });
      const file = project.draftFile(seed);
      await comfy.download(outputs.save.images[0], file);
      say(`\r  seed ${seed} ok (${elapsed(since)}s)            `);
      since = Date.now();
      done.push({ seed, file });
    }
    project.update({
      style: style.id,
      extra: extra || '',
      drafts: done.map(d => d.seed),
      chosen: done[0]?.seed ?? null,
      refined: false,
    });
    return done;
  });
}

/** Upscales and details the chosen draft (or `seed`). Returns the path of art/refined.png. */
export async function refine(project, { seed, scale = 1.5, opts = {}, say = console.log } = {}) {
  const cfg = project.cfg.comfy,
    world = project.world(),
    state = project.state();
  const style = resolveStyle(world, state.style);
  const pick = seed ?? state.chosen ?? state.drafts?.[0];
  if (pick == null) throw new Error('No draft yet. Run "wmb art" first.');
  return withComfy(project, say, async comfy => {
    const draftName = await comfy.upload(project.draftFile(pick), `wmb-${project.name}-draft.png`);
    const guideName = await comfy.upload(
      project.file('sketch', 'guide.png'),
      `wmb-${project.name}-guide.png`,
    );
    const depthName = await uploadDepth(comfy, project);
    const regions = await uploadRegions(comfy, project, opts);
    const since = Date.now();
    const graph = refineGraph({
      cfg,
      style,
      world,
      draftName,
      guideName,
      depthName,
      regions,
      seed: pick,
      extra: state.extra,
      scale,
      opts,
    });
    const outputs = await comfy.run(graph, { onTick: progress('refining') });
    const file = project.file('art', 'refined.png');
    await comfy.download(outputs.save.images[0], file);
    say(`\r  refined ok (${elapsed(since)}s)            `);
    project.update({ chosen: pick, refined: true });
    return file;
  });
}

export function chooseArt(project, seed) {
  if (!existsSync(project.draftFile(seed))) throw new Error(`No draft with seed ${seed}.`);
  project.update({ chosen: seed, refined: false });
}
