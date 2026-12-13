// Deterministic repairs, applied before the validator's report is sent back to the language model.
// Small numeric slips (a vertex 0.2 units off, a port city a hair offshore) are common in LLM output;
// fixing them in code is free, instant and exact, and leaves the model only the problems that need judgement.
import { dist, pointInPoly } from '../core/geometry.mjs';
import { normalize } from '../core/schema.mjs';
import { makeLandTest } from './validate.mjs';

const SNAP_DISTANCE = 0.35; // nation vertices closer than this are treated as the same border point
const MAX_CITY_NUDGE = 3; // how far (map units) a city in the sea may be moved onto land

/** @returns {{ world: import('../core/schema.mjs').World, notes: string[] }} */
export function autofix(input) {
  const world = normalize(input);
  const notes = [];

  const snapped = snapSharedVertices(world.nations);
  if (snapped) notes.push(`snapped ${snapped} nation vertices to shared coordinates`);

  for (const city of moveCitiesOntoLand(world)) notes.push(`moved city "${city}" onto land`);

  for (const n of world.nations) if (!n.status) n.status = 'sovereign';
  for (const c of world.cities) if (!c.id) c.id = c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return { world, notes };
}

/** Neighbouring nations must share exact vertices, or borders leave slivers and overlaps. */
function snapSharedVertices(nations) {
  const seen = [];
  let snapped = 0;
  for (const nation of nations)
    for (const p of nation.polygon || []) {
      const near = seen.find(q => dist(p, q) < SNAP_DISTANCE && (p[0] !== q[0] || p[1] !== q[1]));
      if (near) {
        p[0] = near[0];
        p[1] = near[1];
        snapped++;
      } else if (!seen.some(q => q[0] === p[0] && q[1] === p[1])) seen.push(p);
    }
  return snapped;
}

/** Moves each city that sits in the sea to the nearest land point inside its own nation (spiral search). */
function moveCitiesOntoLand(world) {
  const land = makeLandTest(world);
  const moved = [];
  for (const city of world.cities) {
    if (land.inLand([city.x, city.y])) continue;
    const nation = world.nations.find(n => n.id === city.nation);
    const acceptable = q => land.inLand(q) && (!nation || pointInPoly(q, nation.polygon));
    let best = null;
    for (let r = 0.3; r <= MAX_CITY_NUDGE && !best; r += 0.3)
      for (let a = 0; a < 24; a++) {
        const q = [
          city.x + r * Math.cos((a * Math.PI) / 12),
          city.y + r * Math.sin((a * Math.PI) / 12),
        ];
        if (acceptable(q)) {
          best = q;
          break;
        }
      }
    if (best) {
      city.x = +best[0].toFixed(2);
      city.y = +best[1].toFixed(2);
      moved.push(city.name);
    }
  }
  return moved;
}
