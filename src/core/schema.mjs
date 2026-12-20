// The world.json contract: frame sizes, biome palette, defaults, and the schema text shown to the LLM.
//
// Coordinates are isotropic "map units": x runs 0..100 across the full width and y runs 0..H down the
// full height, where H = 100 / aspect ratio (56.25 for 16:9). One unit is the same distance on both axes,
// so circles stay round and distances mean the same thing everywhere.

/**
 * @typedef {[number, number]} Point
 * @typedef {{
 *   meta: { title: string, subtitle?: string, language: string, aspect: string, seed: number,
 *           suggestedStyle?: string, artDirection?: string, tintOpacity?: number,
 *           legendLabels?: Record<string, string> },
 *   land: { id?: string, name?: string, polygon: Point[], roughness?: number }[],
 *   islands: { name?: string, x: number, y: number, r?: number }[],
 *   biomes: { type: string, polygon: Point[] }[],
 *   mountains: { name?: string, path: Point[], width?: number, snow?: boolean, kind?: string, face?: string, rock?: 'dark', mist?: boolean }[],
 *   volcanoes: { name?: string, x: number, y: number }[],
 *   hills: { name?: string, x: number, y: number, rx?: number, ry?: number }[],
 *   rivers: { name?: string, path: Point[], major?: boolean }[],
 *   lakes: { name?: string, x: number, y: number, rx?: number, ry?: number, salt?: boolean }[],
 *   nations: { id: string, name: string, color: string, status?: string, polygon: Point[],
 *              labelAt?: Point }[],
 *   cities: { id?: string, name: string, x: number, y: number, capital?: boolean, nation?: string,
 *             side?: string, sub?: string, reason?: string }[],
 *   passes: { name?: string, x: number, y: number }[],
 *   seas: { name: string, x: number, y: number, size?: string, rotation?: number }[],
 *   regions: { name: string, x: number, y: number, rx?: number, ry?: number, rotation?: number }[],
 *   landmarks: { name?: string, x: number, y: number, kind?: string, side?: string, note?: string }[],
 *   routes: { name?: string, kind?: string, path: Point[] }[],
 *   seaFeatures: { type: string, name?: string, polygons?: Point[][], path?: Point[], width?: number }[],
 *   borders: Point[][],
 * }} World
 *
 * @typedef {{ key: string, PW: number, PH: number, W: number, H: number, k: number }} Frame
 *   PW x PH: pixel size of the painted image; W x H: size in map units; k: pixels per map unit.
 */

/** Supported aspect ratios -> SDXL-friendly pixel sizes (multiples of 8, ~1.5 megapixels). */
export const ASPECTS = {
  '16:9': [1664, 936],
  '3:2': [1536, 1024],
  '4:3': [1472, 1104],
  '1:1': [1280, 1280],
  '2:3': [1024, 1536],
  '9:16': [936, 1664],
};

/** @returns {Frame} */
export function frameOf(world) {
  const key = world.meta?.aspect in ASPECTS ? world.meta.aspect : '16:9';
  const [PW, PH] = ASPECTS[key];
  return { key, PW, PH, W: 100, H: +((100 * PH) / PW).toFixed(3), k: PW / 100 };
}

/** Flat colours painted into the sketch. The painter reads them as "what is here"; they are not final colours. */
export const BIOMES = {
  grassland: '#9bb264',
  farmland: '#b5b66c',
  temperate_forest: '#5f8a46',
  boreal_forest: '#38593f',
  tropical_forest: '#1f6a35',
  savanna: '#b8ad5c',
  mediterranean: '#8f9a56',
  semi_arid: '#c1ac72',
  desert: '#dcc48f',
  badlands: '#b8754a',
  wetland: '#587a5e',
  tundra: '#a5a899',
  ice: '#eef3f6',
  highland: '#8a7b5c',
  salt_flat: '#ece7dc',
};
export const LAND_BASE = '#a9ad6c';

export const STATUS = ['sovereign', 'protectorate', 'colony', 'disputed'];

/** Landmark kinds with their own map symbol; any other kind is drawn as a generic marker. */
export const LANDMARK_KINDS = [
  'fort',
  'ruin',
  'temple',
  'mine',
  'battle',
  'monument',
  'oasis',
  'tower',
  'cave',
  'port',
  'other',
];

/** Route kinds: roads, trails and railways on land; sea lanes on water. */
export const ROUTE_KINDS = ['road', 'trail', 'rail', 'sea', 'river'];
/** Sea features (world.json seaFeatures[].type): areas (reef, shoal) and lines (current, trench). */
export const SEA_FEATURE_KINDS = ['reef', 'shoal', 'current', 'trench'];

/** Default seed for every deterministic random choice (coastline roughness, peaks, textures). */
export const DEFAULT_SEED = 7;
export const seedOf = world => Number(world.meta?.seed) || DEFAULT_SEED;

/** The schema as the language model sees it (kept next to the code that consumes it). */
export const SCHEMA_TEXT = `
{
  "meta": {
    "title": "string  (map title, in the story's language)",
    "subtitle": "string (optional)",
    "language": "BCP-47 code of the story language, e.g. pt-BR, en, es",
    "aspect": "16:9 | 3:2 | 4:3 | 1:1 | 2:3 | 9:16",
    "seed": 7,
    "suggestedStyle": "one of the available style ids",
    "artDirection": "English, <= 25 words: mood/climate cues for the painter (e.g. 'misty industrial mountains in the north, humid jungle in the south')"
  },
  "frame": { "latTop": 66, "latBottom": -14, "windNote": "short note on prevailing winds / currents used in the design" },
  "land": [ { "id": "string", "name": "string", "polygon": [[x,y],...], "roughness": 0.2 } ],   // continents AND islands (small, elongated polygons)
  "islands": [],   // legacy discs {x,y,r}: leave empty, they are painted as perfect circles
  "biomes": [ { "type": "<biome>", "polygon": [[x,y],...] } ],
  "mountains": [ { "name": "string", "path": [[x,y],...], "width": 1.6, "snow": true, "kind": "range|volcanic|old" } ],
  "volcanoes": [ { "name": "string?", "x": 0, "y": 0 } ],
  "hills": [ { "name": "string?", "x": 0, "y": 0, "rx": 2, "ry": 2 } ],
  "rivers": [ { "name": "string", "path": [[x,y],...], "major": false } ],
  "lakes": [ { "name": "string", "x": 0, "y": 0, "rx": 1, "ry": 0.6, "salt": false } ],
  "nations": [ { "id": "string", "name": "string", "color": "#RRGGBB", "status": "sovereign|protectorate|colony|disputed", "polygon": [[x,y],...] } ],
  "cities": [ { "id": "string", "name": "string", "x": 0, "y": 0, "capital": false, "nation": "nation id", "side": "right|left|above|below", "sub": "string?", "setting": "valley|lake|lakeshore|river|coast|mountain|forest|plain|marsh?", "reason": "why this city is HERE (water, port, pass, resource...)", "proposal": "true only for a city the story does not name (co-creation)" } ],
  "passes": [ { "name": "string?", "x": 0, "y": 0 } ],
  "seas": [ { "name": "string", "x": 0, "y": 0, "size": "large|medium|small", "rotation": 0 } ],
  "regions": [ { "name": "string", "x": 0, "y": 0, "rx": 0, "ry": 0, "rotation": 0 } ],
  "landmarks": [ { "name": "string", "x": 0, "y": 0, "kind": "fort|ruin|temple|mine|battle|monument|oasis|tower|cave|port|other", "side": "right|left|above|below", "setting": "valley|lake|lakeshore|river|coast|mountain|forest|plain|marsh?", "note": "why it matters in the story", "proposal": "true only for a landmark the story does not name (co-creation)" } ],
  "routes": [ { "name": "string?", "kind": "road|trail|rail|sea|river", "path": [[x,y],...], "proposal": "true only for a route the story does not mention (co-creation)" } ],
  "seaFeatures": [ { "type": "reef|shoal", "name": "string?", "polygons": [[[x,y],...]] }, { "type": "current|trench", "name": "string?", "path": [[x,y],...], "width": 1 } ],
  "rationale": "short markdown: the physical + political logic behind the map (plates, climate, rivers, borders)"
}`.trim();

/** Where the story says a place stands; validate checks the map agrees (see placeSettings). */
export const SETTINGS = [
  'valley',
  'lake',
  'lakeshore',
  'river',
  'coast',
  'mountain',
  'forest',
  'plain',
  'marsh',
];

export const isHex = c => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);

const LIST_KEYS = [
  'land',
  'islands',
  'biomes',
  'mountains',
  'volcanoes',
  'hills',
  'rivers',
  'lakes',
  'nations',
  'cities',
  'passes',
  'seas',
  'regions',
  'landmarks',
  'routes',
  'seaFeatures',
  'borders',
];

/**
 * Fills defaults so downstream code never has to check for missing arrays or meta fields.
 * Shallow: the returned object shares its arrays with the input.
 * @returns {World}
 */
export function normalize(world) {
  const out = { ...world };
  out.meta = {
    title: 'Untitled World',
    subtitle: '',
    language: 'en',
    aspect: '16:9',
    seed: DEFAULT_SEED,
    ...(world.meta || {}),
  };
  out.frame = world.frame || {};
  for (const key of LIST_KEYS) out[key] = Array.isArray(world[key]) ? world[key] : [];
  return out;
}
