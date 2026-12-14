// Regional prompts: one text per biome family, applied only where that biome is (ConditioningSetMask).
//
// A single prompt for the whole map makes the painter average everything: the rainforest comes out as
// pale dotted savanna next to the desert. Masked conditioning tells it "dense dark canopy *here*",
// "red dunes *there*". Masks are drawn from world.json biomes, blurred so regions blend.
import { normalize, frameOf, BIOMES } from '../core/schema.mjs';
import { polyD, polyArea } from '../core/geometry.mjs';

/** Biome families worth their own prompt (English: CLIP reads English). */
export const REGION_PROMPTS = {
  rainforest: {
    biomes: ['tropical_forest'],
    text: 'dense tropical jungle drawn as countless small hand-drawn broadleaf trees with ink outlines, dark green crowns packed together, no clearings',
  },
  taiga: {
    biomes: ['boreal_forest'],
    text: 'taiga drawn as many small hand-drawn conifer trees with ink outlines, dark evergreen forest',
  },
  desert: {
    biomes: ['desert', 'badlands', 'salt_flat'],
    text: 'arid red and ochre desert seen from above, sand dunes, dry rocky plateaus',
  },
  ice: { biomes: ['ice'], text: 'white glacier and snowfield seen from above, ice' },
  tundra: {
    biomes: ['tundra'],
    text: 'cold pale grey-green tundra, mossy moorland with sparse low shrubs and frost',
  },
  wetland: {
    biomes: ['wetland'],
    text: 'flooded river plain seen from above, swamp channels, oxbow lakes, mangroves',
  },
};

/**
 * Regional prompts. `strength`: weight inside the mask (the style prompt still applies everywhere).
 * Each region costs one more model pass per step, so they are released early: measured on a 5-region
 * map (RTX 3060 Ti), a draft took 42 s without regions, 127 s with them on every step and 71 s
 * released at 60 % of the schedule, with no visible difference between the last two. In the refine
 * pass (1.5x the pixels, low denoise) they cost 236 s against 72 s and changed nothing visible, so
 * they are off there unless asked for (`--refine-regions`).
 */
export const REGION = { strength: 1.5, end: 0.6, refine: false };

/** Regions smaller than this share of the map get no prompt (too small to matter, costs a pass). */
const MIN_SHARE = 0.01;

/**
 * One mask per biome family present in the world: white where the family is, black elsewhere.
 * @returns {{ id: string, text: string, svg: string }[]}
 */
export function regionMasks(world) {
  const w = normalize(world);
  const F = frameOf(w);
  const out = [];
  for (const [id, { biomes, text }] of Object.entries(REGION_PROMPTS)) {
    const polys = w.biomes.filter(
      b =>
        biomes.includes(b.type) &&
        BIOMES[b.type] &&
        Array.isArray(b.polygon) &&
        b.polygon.length >= 3,
    );
    if (!polys.length) continue;
    const area = polys.reduce((s, b) => s + Math.abs(polyArea(b.polygon)), 0);
    if (area < MIN_SHARE * F.W * F.H) continue;
    const shapes = polys.map(b => `<path d="${polyD(b.polygon)}"/>`).join('');
    out.push({
      id,
      text,
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${F.PW}" height="${F.PH}" viewBox="0 0 ${F.W} ${F.H}"><defs><filter id="soft"><feGaussianBlur stdDeviation="0.8"/></filter></defs><rect width="${F.W}" height="${F.H}" fill="#000"/><g fill="#fff" filter="url(#soft)">${shapes}</g></svg>`,
    });
  }
  return out;
}
