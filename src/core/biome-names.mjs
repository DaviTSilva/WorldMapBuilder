// The biome a place name implies: "Grey Woods" grows trees, "The Marsh" is wet. Read by the terrain
// generator (a region gets the biome its name says) and by the composition QA (a name over another
// biome is reported).

const normalizeName = s =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

/**
 * Words in a region's name that say what grows there, in the legend languages, and the biomes that
 * agree with each. A name with none of them is not checked.
 */
export const NAME_BIOMES = [
  {
    words:
      /\b(forest|woods?|jungle|rainforest|floresta|mata|selva|bosque|foret|wald|foresta|giungla)\b/,
    biomes: ['temperate_forest', 'boreal_forest', 'tropical_forest', 'wetland'],
  },
  {
    words: /\b(desert|deserto|desierto|wuste|sands|areias|arenas|dunes|dunas|erg)\b/,
    biomes: ['desert', 'semi_arid', 'badlands', 'salt_flat'],
  },
  {
    words: /\b(steppe|estepe|estepa|prairie|pradaria|pampas?)\b/,
    biomes: ['grassland', 'semi_arid', 'savanna', 'farmland'],
  },
  { words: /\b(savanna|savana|sabana|savane)\b/, biomes: ['savanna', 'grassland', 'semi_arid'] },
  {
    words:
      /\b(marsh|swamp|fen|bog|pantano|brejo|pantanal|varzea|marais|sumpf|palude|mangroves?|mangue)\b/,
    biomes: ['wetland', 'tropical_forest'],
  },
  {
    words: /\b(desolation|desolacao|desolacion|wastes?|wasteland|badlands|devastacao)\b/,
    biomes: ['badlands', 'semi_arid', 'desert', 'highland', 'tundra'],
  },
  {
    words: /\b(heath|moors?|moorland|charnecas?|brejais|landes?|heide|brughiera)\b/,
    biomes: ['grassland', 'highland', 'tundra', 'semi_arid', 'badlands'],
  },
  {
    words: /\b(fields|meadows?|prados?|campos|campinas|pastures?|pastos|champs|wiesen|prati)\b/,
    biomes: ['farmland', 'grassland', 'savanna', 'mediterranean'],
  },
  { words: /\b(tundra)\b/, biomes: ['tundra', 'ice', 'boreal_forest'] },
  { words: /\b(ice|glaciers?|gelo|geleiras?|hielo|glaciar)\b/, biomes: ['ice', 'tundra'] },
];

/** The biomes a name implies, or null. */
export function impliedBiomes(name) {
  const n = normalizeName(name);
  return NAME_BIOMES.find(e => e.words.test(n))?.biomes ?? null;
}
