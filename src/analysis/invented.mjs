// Names the story does not give. By default a map shows only what the story names (the land itself,
// its coast, relief and climate, is still shaped where the story is silent): a city, landmark, region,
// route or other named feature that is not in the story is an error the repair round removes. In
// co-creation mode the model may add them; they are marked `proposal: true` and drawn with an asterisk.

/** Features whose names are checked, with the word used in reports. */
const NAMED = [
  ['nations', 'nation'],
  ['cities', 'city'],
  ['landmarks', 'landmark'],
  ['regions', 'region'],
  ['routes', 'route'],
  ['rivers', 'river'],
  ['lakes', 'lake'],
  ['mountains', 'range'],
  ['hills', 'hill'],
  ['volcanoes', 'volcano'],
  ['passes', 'pass'],
  ['seas', 'sea'],
  ['seaFeatures', 'sea feature'],
  ['land', 'land'],
];
/** Places a co-created map marks as proposals (the line and water features are only checked). */
const MARKED = new Set(['cities', 'landmarks', 'regions', 'routes']);

// Words that say what a thing is, not which one it is: "Old Kurgans" is not named by "old".
const GENERIC = new Set(
  `the a an of and or in on at to by for from with de do da dos das del la le les el los las des du di
  of the north south east west northern southern eastern western upper lower old new great little
  high low far near grand`.split(/\s+/),
);

const words = text =>
  text
    .toLowerCase()
    .normalize('NFC')
    .split(/[^\p{L}\p{N}']+/u)
    .map(w => w.replace(/'s$|^'|'$/g, ''))
    .filter(Boolean);

/**
 * A test "is this name in the story?". A name is in the story when the story contains it (case and
 * a leading article aside), when the digest lists it, or when at least half of its distinctive words
 * occur in the story ("Corrin's Rock Lighthouse": the story has Corrin's Rock and a lighthouse).
 */
export function storyNameTest(story, digest = null) {
  const text = ` ${words(story).join(' ')} `;
  const vocabulary = new Set(words(story));
  const listed = new Set(
    [...(digest?.places ?? []), ...(digest?.nations ?? [])]
      .map(p => p?.name)
      .filter(Boolean)
      .map(n => words(n).join(' ')),
  );
  return name => {
    const w = words(name);
    while (w.length > 1 && GENERIC.has(w[0])) w.shift();
    if (!w.length) return true;
    const phrase = w.join(' ');
    if (listed.has(phrase) || text.includes(` ${phrase} `)) return true;
    const distinctive = w.filter(x => !GENERIC.has(x) && x.length > 2);
    if (!distinctive.length) return true;
    return distinctive.filter(x => vocabulary.has(x)).length * 2 >= distinctive.length;
  };
}

/**
 * The named features of a world that the story does not name.
 * @returns {{ key: string, kind: string, index: number, name: string }[]}
 */
export function inventedNames(world, story, digest = null) {
  const inStory = storyNameTest(story, digest);
  const out = [];
  for (const [key, kind] of NAMED)
    (world[key] ?? []).forEach((f, index) => {
      if (typeof f?.name === 'string' && f.name.trim() && !inStory(f.name))
        out.push({ key, kind, index, name: f.name });
    });
  return out;
}

/**
 * Applies the creativity mode to a world: in 'story' mode, returns the errors for names the story
 * does not give; in 'cocreate' mode, marks the invented cities, landmarks, regions and routes as
 * proposals (and clears the mark on the ones the story does name). The world is changed in place.
 * @returns {string[]} errors
 */
export function checkInvented(world, story, { digest = null, creativity = 'story' } = {}) {
  const invented = inventedNames(world, story, digest);
  if (creativity === 'cocreate') {
    for (const key of MARKED) for (const f of world[key] ?? []) delete f.proposal;
    for (const f of invented) if (MARKED.has(f.key)) world[f.key][f.index].proposal = true;
    return [];
  }
  return invented.map(
    f =>
      `${f.kind} "${f.name}" is not named in the story. This map shows only what the story names: ` +
      (MARKED.has(f.key) || f.key === 'nations'
        ? 'remove it (or use the name the story gives it).'
        : 'leave it unnamed (remove its "name") or use the name the story gives it.'),
  );
}
