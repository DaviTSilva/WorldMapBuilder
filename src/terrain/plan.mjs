// Terrain plan: the `terrain` key of world.json. The language model describes the land in a few typed
// words (masses with a spine and a width, ranges, features such as an isthmus or a delta, rivers by
// source, climate) and src/terrain/generate.mjs draws it: heightmap, coast as a level curve, rivers by
// flow, biomes by climate. See docs/design/terrain-first.md.
//
// Every feature has a type from FEATURE_TYPES. A type the schema does not know is an error, never
// silently dropped: that is how "the story names a reef and the map has none" is caught.
import { frameOf, normalize, BIOMES } from '../core/schema.mjs';
import { distToPolyline } from '../core/geometry.mjs';

/** Feature types, the fields each one needs, and what it is for. */
export const FEATURE_TYPES = {
  isthmus: { needs: ['from', 'to'], doc: 'narrow land bridge; minWidth, maxWidth, bends' },
  bay: { needs: ['at'], doc: 'bite of sea into a coast; size (radius, units)' },
  peninsula: {
    needs: ['at', 'direction'],
    doc: 'land tongue; length, width, direction (deg, 0 = east, 90 = south)',
  },
  archipelago: { needs: ['path'], doc: 'chain of islands along a path; count, size, ageGradient' },
  lake: {
    needs: ['at'],
    doc: 'lake carved into the land; size (radius), or rx and ry (half-lengths east-west and north-south: a long lake running north-south has ry 2-4 times rx), name, salt',
  },
  peak: {
    needs: ['at'],
    doc: 'one mountain standing alone over open land (a volcano, an inselberg, a mountain the story calls lone or solitary): name, size (radius, 1.5-4), height (0.5-1.2), snow',
  },
  valley: {
    needs: ['path'],
    doc: 'a valley floor sunk between walls of high ground (a hidden valley, a dale, a gorge the story names or puts a place in): name, width (3-6), height of the walls (0.3-0.8)',
  },
  delta: { needs: ['river'], doc: 'river mouth split into channels; channels, width' },
  reef_belt: {
    needs: [],
    doc: 'reefs around a mass (around) or along a path; distance, width, name; channel (path of the one passage, channelWidth) and gaps: false for an unbroken belt',
  },
  shoal: { needs: ['at'], doc: 'shallow sandbank; size, name' },
  current: {
    needs: ['path'],
    doc: 'sea current drawn as flow lines; name, width, temperature (cold: dries the coast it passes, warm: wets it)',
  },
  trench: { needs: ['path'], doc: 'deep trench drawn as dark water; name, width' },
  biome: {
    needs: ['biome'],
    doc: 'forces a biome type in an area: farmland, salt_flat...; a disc (at, size), a polygon, or a coastal band (coast: path along the coast, width)',
  },
};

/** Sea features carried into world.json `seaFeatures[]` for the sketch, the map and the legend. */
export const SEA_FEATURE_TYPES = ['reef_belt', 'shoal', 'current', 'trench'];

/** The terrain plan format, as shown to the language model in the world prompt. */
export function terrainText() {
  const features = Object.entries(FEATURE_TYPES)
    .map(
      ([type, f]) =>
        `    ${type.padEnd(12)} needs ${f.needs.length ? f.needs.join(', ') : 'around or path'}: ${f.doc}`,
    )
    .join('\n');
  return `"terrain": {
  "masses":   [ { "id": "kebab-id", "name": "string", "spine": [[x,y],...], "width": 12 | [w per spine point], "rough": 0.5, "beyondFrame": true? } ],
  "ranges":   [ { "name": "string", "spine": [[x,y],...], "height": 0.9, "width": 3, "kind": "range|volcanic|old|escarpment", "face": "s", "snow": true, "rock": "dark", "mist": false, "straight": false } ],
  "rivers":   [ { "name": "string", "source": [x,y], "via": [[x,y],...]?, "mouth": [x,y]?, "into": "parent river or lake name"?, "major": true } ],
  "features": [ { "type": "<type>", "name": "string?", ... } ],
  "climate":  { "latTop": 66, "latBottom": -5 },
  "coast":    "keep"?   (only when the world already has an approved land[]: draw on it, do not redraw the coast)
}
feature types (points are [x,y], paths [[x,y],...], sizes in map units):
${features}`;
}

const isPt = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const isPath = (p, min = 2) => Array.isArray(p) && p.length >= min && p.every(isPt);

/**
 * Checks a terrain plan against the frame and the rest of the world.
 * @returns {{ errors: string[], warnings: string[] }} messages written for a model to act on
 */
export function validateTerrain(world) {
  const errors = [],
    warnings = [];
  const t = world?.terrain;
  if (!t) return { errors, warnings };
  const F = frameOf(normalize(world));
  const inFrame = ([x, y]) => x >= -5 && x <= F.W + 5 && y >= -5 && y <= F.H + 5;
  const where = (label, p) => {
    if (!isPt(p)) errors.push(`${label}: needs a point [x, y].`);
    else if (!inFrame(p)) errors.push(`${label}: [${p}] is outside the map (${F.W} x ${F.H}).`);
  };
  const path = (label, p) => {
    if (!isPath(p)) errors.push(`${label}: needs a path of at least 2 points [[x, y], ...].`);
    else if (!p.every(inFrame)) errors.push(`${label}: has points outside the map.`);
  };

  const masses = Array.isArray(t.masses) ? t.masses : [];
  const keep = t.coast === 'keep';
  if (t.coast !== undefined && !keep)
    errors.push('terrain.coast: "keep" is the only value (omit it to draw the coast).');
  const landIds = new Set((world.land ?? []).map(l => l.id).filter(Boolean));
  if (keep && !(world.land ?? []).length)
    errors.push('terrain.coast is "keep" but the world has no land[] to keep.');
  if (!masses.length && !keep)
    errors.push('terrain.masses is empty: describe at least one landmass.');
  const massIds = new Set();
  masses.forEach((m, i) => {
    const label = `terrain.masses[${i}] "${m.id ?? ''}"`;
    if (!m.id || massIds.has(m.id)) errors.push(`${label}: missing or duplicate id.`);
    massIds.add(m.id);
    path(label + '.spine', m.spine?.length === 1 ? [m.spine[0], m.spine[0]] : m.spine);
    const widths = [m.width].flat();
    if (!widths.length || !widths.every(v => Number.isFinite(v) && v > 0))
      errors.push(`${label}.width: a positive number, or one per spine point.`);
    else if (Array.isArray(m.width) && isPath(m.spine) && m.width.length !== m.spine.length)
      errors.push(
        `${label}.width has ${m.width.length} values for ${m.spine.length} spine points.`,
      );
    if (m.beyondFrame !== undefined && typeof m.beyondFrame !== 'boolean')
      errors.push(`${label}.beyondFrame: true (the land goes on past the map) or false.`);
    if (m.rough !== undefined && !(m.rough >= 0 && m.rough <= 1))
      errors.push(`${label}.rough: between 0 (smooth) and 1 (very broken).`);
  });

  (t.ranges ?? []).forEach((r, i) => {
    const label = `terrain.ranges[${i}] "${r.name ?? ''}"`;
    path(label + '.spine', r.spine);
    if (r.height !== undefined && !(r.height > 0 && r.height <= 1))
      errors.push(`${label}.height: between 0 and 1.`);
    if (r.straight !== undefined && typeof r.straight !== 'boolean')
      errors.push(`${label}.straight: true or false.`);
  });

  const riverNames = new Set();
  (t.rivers ?? []).forEach((r, i) => {
    const label = `terrain.rivers[${i}] "${r.name ?? ''}"`;
    if (!r.name) errors.push(`${label}: needs a name.`);
    riverNames.add(r.name);
    where(label + '.source', r.source);
    if (r.mouth !== undefined) where(label + '.mouth', r.mouth);
    if (r.via !== undefined) {
      if (!Array.isArray(r.via)) errors.push(`${label}.via: a list of points [[x, y], ...].`);
      else r.via.forEach((v, k) => where(`${label}.via[${k}]`, v));
    }
  });
  const lakeNames = new Set(
    (t.features ?? []).filter(f => f.type === 'lake' && f.name).map(f => f.name),
  );
  (t.rivers ?? []).forEach((r, i) => {
    if (r.into && !riverNames.has(r.into) && !lakeNames.has(r.into))
      errors.push(
        `terrain.rivers[${i}] "${r.name}": flows into "${r.into}", which is neither in terrain.rivers nor a named lake feature.`,
      );
  });

  (t.features ?? []).forEach((f, i) => {
    const label = `terrain.features[${i}] (${f.type})`;
    const spec = FEATURE_TYPES[f.type];
    if (!spec)
      return errors.push(
        `${label}: unknown feature type. Use one of: ${Object.keys(FEATURE_TYPES).join(', ')}. If the story needs something else, describe it with the closest type.`,
      );
    for (const key of spec.needs)
      if (f[key] === undefined) errors.push(`${label}: needs "${key}".`);
    for (const key of ['at', 'from', 'to'])
      if (f[key] !== undefined) where(`${label}.${key}`, f[key]);
    if (f.path !== undefined) path(`${label}.path`, f.path);
    if (f.type === 'biome' && f.at === undefined && !f.polygon && !f.coast)
      errors.push(`${label}: give "at" (and size), a "polygon" or a "coast" path (and width).`);
    if (f.type === 'biome' && f.polygon !== undefined) path(`${label}.polygon`, f.polygon);
    if (f.type === 'biome' && f.coast !== undefined) path(`${label}.coast`, f.coast);
    if (f.type === 'biome' && f.biome && !BIOMES[f.biome])
      errors.push(
        `${label}: unknown biome "${f.biome}". Use one of: ${Object.keys(BIOMES).join(', ')}.`,
      );
    if (f.type === 'delta' && f.river && !riverNames.has(f.river))
      errors.push(`${label}: river "${f.river}" is not in terrain.rivers.`);
    if (
      f.type === 'current' &&
      f.temperature !== undefined &&
      !['cold', 'warm'].includes(f.temperature)
    )
      errors.push(`${label}: temperature is "cold" or "warm".`);
    if (f.type === 'reef_belt' && !f.around && !f.path)
      errors.push(`${label}: give "around" (a mass id) or a "path".`);
    if (f.channel !== undefined && !isPath(f.channel))
      errors.push(`${label}: "channel" is a path of >= 2 points [x, y].`);
    if (f.around && !massIds.has(f.around) && !(keep && landIds.has(f.around)))
      errors.push(`${label}: "around" names no mass ("${f.around}").`);
  });

  // what the story's names say about shape: a "Lonely Mountain" stands alone, a "Long Lake" is long
  const LONE = /\b(lonely|lone|solitary|solit[aá]ri[ao]|solitaire|einsam|aislad[ao])\b/i;
  const LONG = /\b(long|longo|longa|comprid[ao]|larg[oa]|narrow|estreit[ao]|lungo|lago largo)\b/i;
  for (const r of t.ranges ?? [])
    if (r.name && LONE.test(r.name))
      errors.push(
        `range "${r.name}": the name says it stands alone. Draw it as one "peak" feature, with no range within a few units of it.`,
      );
  const ranges = (t.ranges ?? []).filter(r => isPath(r.spine));
  for (const f of t.features ?? []) {
    if (f.type === 'peak' && isPt(f.at)) {
      const clear = (f.size ?? 2.5) * 2 + 2;
      const near = ranges.find(r => distToPolyline(f.at, r.spine) < clear);
      if (near && LONE.test(f.name ?? ''))
        errors.push(
          `peak "${f.name}" is meant to stand alone, but range "${near.name ?? ''}" comes within ${clear.toFixed(1)} units of it: move the range away or make it lower and farther.`,
        );
    }
    if (f.type === 'lake' && f.name && LONG.test(f.name)) {
      const [a, b] = [f.rx ?? f.size ?? 1.5, f.ry ?? f.size ?? 1.5];
      if (Math.max(a, b) < 1.8 * Math.min(a, b))
        errors.push(
          `lake "${f.name}": the name says it is long. Give rx and ry (half-lengths east-west and north-south), the long one at least twice the short one, along the way the story says it runs.`,
        );
    }
  }

  const c = t.climate;
  if (c && !(Number.isFinite(c.latTop) && Number.isFinite(c.latBottom)))
    errors.push(
      'terrain.climate: needs latTop and latBottom (degrees of latitude at the top and bottom edges).',
    );
  if (!c)
    warnings.push(
      'terrain.climate is missing: biomes will assume latitude 60 at the top and 0 at the bottom.',
    );
  return { errors, warnings };
}
