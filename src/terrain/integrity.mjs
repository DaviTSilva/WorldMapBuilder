// Checks the land the code drew against what the terrain plan meant. Two plans that look fine on
// paper can still give the wrong land: two masses drawn so close (or a delta grown so far) that they
// fuse into one, so an island of the story is no longer an island; or a mass whose spine end plus half
// its width runs past the frame, so a continent meant to be shown whole is cut by the map edge.
import { frameOf, normalize, seedOf } from '../core/schema.mjs';
import { pointInPoly, distToPolyline } from '../core/geometry.mjs';
import { massSpine } from './height.mjs';

const EDGE = 0.3; // a coast vertex this close to the frame is on it
const SIDES = { w: 'west', e: 'east', n: 'north', s: 'south' };

/** The frame sides a polygon reaches, as 'w', 'e', 'n', 's'. */
export function sidesTouched(polygon, W, H) {
  const out = new Set();
  for (const [x, y] of polygon) {
    if (x <= EDGE) out.add('w');
    if (x >= W - EDGE) out.add('e');
    if (y <= EDGE) out.add('n');
    if (y >= H - EDGE) out.add('s');
  }
  return [...out];
}

/**
 * Errors for a terrain-first world whose generated land does not keep the plan's masses apart or
 * inside the frame. Worlds that keep their own coast (`coast: "keep"`) are not checked.
 * @returns {string[]}
 */
export function landIntegrity(world) {
  const w = normalize(world);
  const plan = w.terrain;
  if (!plan || plan.coast === 'keep' || !w.land.length) return [];
  const { W, H } = frameOf(w);
  const errors = [];
  const seed = seedOf(w);
  // each mass with the spine the generator drew it on (a one-point mass becomes a short spine)
  const masses = (plan.masses ?? [])
    .map((m, k) => ({ m, k }))
    .filter(({ m }) => Array.isArray(m.spine) && m.spine.length)
    .map(({ m, k }) => ({ ...m, drawn: massSpine(m, seed + k * 31) }));
  const byId = new Map(w.land.map(l => [l.id, l]));
  const isthmuses = (plan.features ?? []).filter(
    f => f.type === 'isthmus' && Array.isArray(f.from) && Array.isArray(f.to),
  );

  // 1. every named mass is its own land, unless an isthmus joins it on purpose
  for (const m of masses) {
    if (byId.has(m.id)) continue;
    // the land that swallowed it: it holds the spine, or its coast runs within half the mass's width
    const reach = Math.max(1, [m.width].flat()[0] / 2);
    const host =
      w.land.find(l => m.drawn.some(p => pointInPoly(p, l.polygon))) ??
      w.land.find(l => m.drawn.some(p => distToPolyline(p, [...l.polygon, l.polygon[0]]) < reach));
    // lobes of one land (unnamed masses, or masses sharing its name) are meant to fuse
    if (!host || !host.name || !m.name || m.name === host.name) continue;
    const bridged = isthmuses.some(
      f => pointInPoly(f.from, host.polygon) && pointInPoly(f.to, host.polygon),
    );
    if (bridged) continue;
    errors.push(
      `land "${m.name ?? m.id}" (terrain.masses "${m.id}") was drawn joined to "${host.name}": ` +
        'they fused into one land, so it is no longer an island of its own. Leave open sea between ' +
        'them (at least 3 units between their coasts): move the spines apart or narrow the widths, ' +
        'and keep deltas, peninsulas and other features from reaching across. Add an isthmus only ' +
        'if the story joins them.',
    );
  }

  // 2. land stays inside the frame unless the plan says it continues past it
  for (const m of masses) {
    const land = byId.get(m.id);
    if (!land || m.beyondFrame === true) continue;
    const sides = sidesTouched(land.polygon, W, H);
    if (!sides.length) continue;
    errors.push(
      `land "${m.name ?? m.id}" runs off the ${sides.map(s => SIDES[s]).join(' and ')} edge of ` +
        `the map. If the story's land goes on past the map, set "beyondFrame": true on ` +
        `terrain.masses "${m.id}". Otherwise keep it whole: leave at least 3 units of sea to the ` +
        'frame (each spine end plus half its width stays 3 units inside the edge).',
    );
  }
  return errors;
}
