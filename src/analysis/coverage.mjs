// Schema coverage: is every place the story names on the map?
//
// The review found features the story names (a delta, reefs, an ocean trench) that vanished because
// world.json had no field for them. Every place of the digest (01-digest.json) is looked up by name in
// every named list of the world and of its terrain plan; what is not found is listed, with its kind,
// in meta.coverage. The `schemaCoverage` shape metric reads it.
//
// A place can be left off the map on purpose (a sea beyond the frame, a city the story removed):
// `meta.offMap` lists those decisions, as names or { name, reason }. Coverage reports them apart
// (`offMap`) instead of as missing, so the metric is green by decision, not by oversight.

/** Lower case, no accents, single spaces: "Río  Grande" and "rio grande" are the same name. */
export const normName = s =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const LISTS = [
  'land',
  'nations',
  'cities',
  'rivers',
  'lakes',
  'mountains',
  'volcanoes',
  'hills',
  'passes',
  'seas',
  'regions',
  'landmarks',
  'routes',
  'seaFeatures',
];

/** Every name on the map, plus the names of the terrain plan's masses, ranges, rivers and features. */
function mapNames(world) {
  const names = [];
  for (const key of LISTS)
    for (const item of world[key] ?? []) {
      if (item?.name) names.push(normName(item.name));
      if (item?.sub) names.push(normName(item.sub)); // a monument named under its city
    }
  const t = world.terrain ?? {};
  for (const item of [
    ...(t.masses ?? []),
    ...(t.ranges ?? []),
    ...(t.rivers ?? []),
    ...(t.features ?? []),
  ])
    if (item?.name) names.push(normName(item.name));
  // a delta is named after its river: "Delta of the Great River" is on the map when the Great River has a delta
  for (const f of t.features ?? [])
    if (f.type === 'delta' && f.river) names.push(`delta ${normName(f.river)}`);
  return names.filter(Boolean);
}

/**
 * A place is on the map when a map name equals its name, or a long enough map name covers most of it
 * ("Great River" for "Great River (the Old One)", "Norland" for "Kingdom of Norland").
 */
function found(place, names) {
  const n = normName(place);
  if (!n) return true;
  const words = new Set(n.split(' '));
  return names.some(m => {
    if (m === n) return true;
    if (m.length < 5) return false;
    // whole words only, so "mar" never matches "marcoverde"
    const inside = (a, b) => ` ${b} `.includes(` ${a} `);
    if (inside(m, n) && m.length >= n.length * 0.4) return true;
    if (inside(n, m) && n.length >= m.length * 0.6) return true;
    // "Delta of the Great River" vs "delta great river": every word of the shorter one, minus little words
    const mw = m.split(' ').filter(w => w.length > 2);
    return mw.length >= 2 && mw.every(w => words.has(w));
  });
}

/** meta.offMap as [{ name, reason }]: places left off the map on purpose. */
export function offMapList(world) {
  const list = world?.meta?.offMap;
  return (Array.isArray(list) ? list : [])
    .map(e => (typeof e === 'string' ? { name: e } : e))
    .filter(e => e && typeof e.name === 'string' && e.name.trim());
}

/** Entries of meta.offMap that are on the map after all (a stale decision). */
export const offMapButDrawn = world => {
  const names = mapNames(world);
  return offMapList(world).filter(e => found(e.name, names));
};

/** The off-map decision for a place, or undefined. */
export const offMapEntry = (world, name) =>
  offMapList(world).find(e => normName(e.name) === normName(name));

/**
 * @param {object} digest  01-digest.json
 * @param {object} world
 * @returns {{ places: number, onMap: number, missing: { name: string, kind: string }[],
 *   offMap: { name: string, kind: string, reason?: string }[] }}
 *   offMap: places the world leaves off the map on purpose (meta.offMap); they are not missing
 */
export function schemaCoverage(digest, world) {
  const names = mapNames(world);
  const wanted = [
    ...(digest?.nations ?? []).map(n => ({ name: n.name, kind: 'nation' })),
    ...(digest?.places ?? []).map(p => ({ name: p.name, kind: p.kind ?? 'other' })),
  ].filter(p => p.name);
  const absent = wanted.filter(p => !found(p.name, names));
  const offMap = [],
    missing = [];
  for (const p of absent) {
    const decision = offMapEntry(world, p.name);
    if (decision) offMap.push({ ...p, ...(decision.reason ? { reason: decision.reason } : {}) });
    else missing.push(p);
  }
  return { places: wanted.length, onMap: wanted.length - absent.length, missing, offMap };
}
