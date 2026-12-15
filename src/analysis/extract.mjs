// Geographic excerpt of a long story, without a language model.
//
// A novel of a thousand pages says where things are in a small part of its text: arrivals,
// departures, descriptions of a landscape, the map a character reads. Sending all of it to the model
// costs tokens and time on every stage (and a hard cut would drop the later volumes). Instead:
//
//   1. split   each source into paragraphs (blocks of about 1 000 characters when the text has no
//              blank lines, as in text taken from a PDF), remembering the chapter each one is in
//   2. scan    candidate proper names: capitalised words and phrases ("Misty Mountains", "Rio do Sol")
//              seen away from the start of a sentence; a name is "place-like" when it often stands next
//              to a terrain word, a direction or a preposition of place
//   3. score   each paragraph by its terrain words, directions, travel and distance words and
//              place-like names, per square root of its length (dense short passages first)
//   4. pick    coverage first: the best one or two paragraphs for every place-like name, then the
//              best of the rest, until the budget is spent; kept in reading order with chapter marks
//
// Short sources (a world bible, notes) are kept whole: only the long ones are excerpted. The scan is
// deterministic, so the excerpt is the same on every run and stages can be resumed.

/**
 * Stories up to `threshold` characters are sent whole. Longer ones are excerpted to a budget that grows
 * with the work: `share` of it, between `budget` and `maxBudget` (a 10-million-character saga of a
 * dozen volumes gets ~300 000 characters, about 75 000 tokens).
 */
export const EXCERPT = {
  threshold: 120_000,
  budget: 110_000,
  share: 0.03,
  maxBudget: 300_000,
  keepWhole: 30_000,
};

/** The excerpt budget for a story of `chars` characters. */
export const excerptBudget = chars =>
  Math.round(Math.min(EXCERPT.maxBudget, Math.max(EXCERPT.budget, chars * EXCERPT.share)));

// terrain, settlement and water nouns (en, pt, es, fr)
const TERRAIN = new Set(
  (
    'river rivers stream brook creek lake lakes pool sea seas ocean bay gulf cove harbour harbor port strait ' +
    'island islands isle coast shore beach cliff cliffs mountain mountains mount hill hills peak peaks ridge range ' +
    'valley vale pass gorge canyon plain plains marsh marshes swamp bog fen forest forests wood woods ' +
    'desert waste wastes heath moor road roads path track trail bridge ford ferry town towns city cities ' +
    'village villages hamlet castle fort fortress tower keep gate gates wall walls ruin ruins cave caves ' +
    'kingdom realm land lands country province border frontier mine mines temple shrine well spring falls ' +
    'rio rios riacho córrego lago lagos lagoa mar mares oceano baía golfo enseada porto estreito ilha ilhas ' +
    'costa litoral praia penhasco montanha montanhas monte morro morros colina colinas pico serra serras ' +
    'cordilheira vale desfiladeiro passo planície planícies pântano charco brejo floresta florestas bosque mata ' +
    'deserto charneca estrada estradas caminho trilha ponte vau balsa cidade cidades vila vilas aldeia aldeias ' +
    'povoado castelo forte fortaleza torre portão muralha muralhas ruína ruínas caverna cavernas gruta reino ' +
    'terra terras país província fronteira mina minas templo santuário poço nascente cachoeira cascata ' +
    'río ríos lago mar bahía golfo isla islas costa playa montaña montañas cerro sierra valle paso llanura ' +
    'pantano bosque selva desierto camino puente ciudad pueblo aldea castillo fortaleza torre cueva reino ' +
    'rivière fleuve lac mer baie golfe île îles côte montagne montagnes colline vallée col plaine marais ' +
    'forêt bois désert route chemin pont ville village château forteresse tour grotte royaume'
  ).split(' '),
);
const DIRECTION = new Set(
  (
    'north south east west northern southern eastern western northward southward eastward westward ' +
    'northeast northwest southeast southwest upstream downstream uphill downhill beyond across ' +
    'norte sul leste oeste nordeste noroeste sudeste sudoeste setentrional meridional oriental ocidental ' +
    'além através rio-acima rio-abaixo ' +
    'sur este oeste nord sud est ouest'
  ).split(' '),
);
const TRAVEL = new Set(
  (
    'miles mile leagues league days day journey travelled traveled crossed rode sailed marched climbed ' +
    'descended reached arrived left far near distance map maps ' +
    'milhas milha léguas légua dias dia jornada viagem viajaram atravessaram atravessou cavalgaram navegaram ' +
    'marcharam subiram desceram chegaram chegou partiram longe perto distância mapa mapas ' +
    'millas leguas días viaje cruzaron llegaron lejos cerca mapa ' +
    'lieues jours voyage traversèrent arrivèrent loin près carte'
  ).split(' '),
);
// prepositions of place: a name right after one of these is probably a place
const PLACE_PREP = new Set(
  (
    'to from at in into near towards toward across beyond past through by of ' +
    'para de do da em no na até perto rumo através pelo pela ' +
    'a en hacia desde cerca por à au aux vers depuis'
  ).split(' '),
);
// words that join the parts of a name ("Bay of Pigs", "Rio do Sol")
const JOIN = new Set('of the de do da dos das del la le los las von van y e'.split(' '));
// capitalised words that are not names
const STOP = new Set(
  (
    'I A The An And But Or If So Then When Where What Who Why How This That These Those There Here It He She ' +
    'They We You His Her Their Our My Your Its Mr Mrs Miss Sir Lady Lord Chapter Part Book Volume Yes No Oh ' +
    'O Os As Um Uma E Mas Ou Se Então Quando Onde Que Quem Por Como Este Esta Isso Aquele Ele Ela Eles Elas ' +
    'Nós Você Seu Sua Meu Minha Capítulo Parte Livro Volume Sim Não Senhor Senhora Dom ' +
    'El La Los Las Un Una Y Pero Si Cuando Donde Qué Él Ella Capítulo ' +
    'Le Les Une Et Mais Quand Où Il Elle Chapitre ' +
    'Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April May June July ' +
    'August September October November December'
  ).split(' '),
);
const CHAPTER =
  /^\s*(?:#{1,3}\s+.+|(?:chapter|cap[ií]tulo|chapitre|part|parte|book|livro|libro)\b[^\n]{0,80}|[IVXLC]{1,7}\.?\s*$|\d{1,3}\.?\s*$)/i;

const words = text => text.toLowerCase().match(/[\p{L}-]+/gu) ?? [];

/** Paragraphs of a source with the chapter each sits in: [{ text, chapter }]. */
export function paragraphs(text) {
  let blocks = text.split(/\n\s*\n/).map(b => b.trim());
  // text from a PDF or a hard-wrapped file has few blank lines: cut it into ~1 000-character blocks
  // at sentence ends instead
  const long = blocks.filter(b => b.length > 4000).length;
  if (long > blocks.length * 0.2 || blocks.length < text.length / 5000) {
    blocks = [];
    for (const chunk of text.split(/\n\s*\n/)) {
      let current = '';
      for (const line of chunk.split('\n')) {
        if (CHAPTER.test(line) && line.trim().length < 90) {
          if (current.trim()) blocks.push(current.trim());
          blocks.push(line.trim());
          current = '';
          continue;
        }
        current += (current ? ' ' : '') + line.trim();
        if (current.length > 1000 && /[.!?…»"”]\s*$/.test(current)) {
          blocks.push(current.trim());
          current = '';
        }
      }
      if (current.trim()) blocks.push(current.trim());
    }
  }
  const out = [];
  let chapter = '';
  for (const b of blocks) {
    if (!b) continue;
    if (b.length < 90 && CHAPTER.test(b)) {
      chapter = b.replace(/^#+\s*/, '').slice(0, 60);
      continue;
    }
    out.push({ text: b, chapter });
  }
  return out;
}

/**
 * Candidate proper names in a text: { name, count, placeLike, near } sorted by count. `near` counts
 * the times the name stands within three words of a terrain word or a direction, or right after a
 * preposition of place; `placeLike` is near / count >= 0.25, or a terrain word inside the name itself.
 */
export function gazetteer(text) {
  const found = new Map();
  const tokens = (text.match(/[\p{L}'’-]+|[.!?…:;"“”«»—–\n]/gu) ?? []).map(t =>
    t.replace(/['’]s$/i, ''),
  );
  let sentenceStart = true;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (/^[.!?…:;"“”«»—–\n]$/.test(t)) {
      sentenceStart = true;
      continue;
    }
    // contractions (I'll, Don't) are not names
    // a capitalised preposition or article opening a sentence ("At", "North of") is not a name
    const opener = sentenceStart && (PLACE_PREP.has(t.toLowerCase()) || JOIN.has(t.toLowerCase()));
    if (!/^\p{Lu}/u.test(t) || STOP.has(t) || opener || /['’](?:ll|m|ve|d|re)$|n['’]t$/i.test(t)) {
      sentenceStart = false;
      continue;
    }
    // the longest run of capitalised words, joined by small words
    const parts = [t];
    let j = i + 1;
    while (j < tokens.length) {
      if (/^\p{Lu}/u.test(tokens[j]) && !STOP.has(tokens[j])) parts.push(tokens[j++]);
      else if (
        // "North of Bristol" opening a sentence is two things; "Bay of Pigs" inside one is a name
        !(sentenceStart && DIRECTION.has(t.toLowerCase())) &&
        JOIN.has(tokens[j]) &&
        j + 1 < tokens.length &&
        /^\p{Lu}/u.test(tokens[j + 1]) &&
        !STOP.has(tokens[j + 1])
      ) {
        parts.push(tokens[j], tokens[j + 1]);
        j += 2;
      } else break;
    }
    const name = parts.join(' ');
    if (name.length >= 3) {
      const entry = found.get(name) ?? { name, count: 0, inner: 0, near: 0 };
      entry.count++;
      if (!sentenceStart) entry.inner++;
      const before = tokens.slice(Math.max(0, i - 3), i).map(x => x.toLowerCase());
      const after = tokens.slice(j, j + 3).map(x => x.toLowerCase());
      if (
        PLACE_PREP.has(before.at(-1)) ||
        [...before, ...after].some(w => TERRAIN.has(w) || DIRECTION.has(w))
      )
        entry.near++;
      found.set(name, entry);
    }
    sentenceStart = false;
    i = j - 1;
  }
  return [...found.values()]
    .filter(e => e.inner >= 1 && e.count >= 2)
    .map(e => ({
      name: e.name,
      count: e.count,
      near: e.near,
      placeLike: e.near / e.count >= 0.25 || words(e.name).some(w => TERRAIN.has(w)),
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/**
 * The names of `index` that occur in a text. The index maps a name's first word to the names that
 * start with it, so a paragraph is only checked for names whose first word it contains (a saga has
 * thousands of names and tens of thousands of paragraphs).
 */
export function namesIn(text, index) {
  const out = [];
  const seen = new Set();
  for (const w of text.match(/\p{Lu}[\p{L}'’-]+/gu) ?? []) {
    if (seen.has(w)) continue;
    seen.add(w);
    for (const name of index.get(w) ?? []) if (text.includes(name)) out.push(name);
  }
  return out;
}

const nameIndex = names => {
  const index = new Map();
  for (const name of names) {
    const first = name.split(' ')[0];
    if (!index.has(first)) index.set(first, []);
    index.get(first).push(name);
  }
  return index;
};

/** How much a paragraph says about geography, per square root of its length. */
export function geoScore(text, placeCount = 0) {
  let score = 0;
  for (const w of words(text)) {
    if (TERRAIN.has(w)) score += 1;
    else if (DIRECTION.has(w)) score += 1.5;
    else if (TRAVEL.has(w)) score += 0.7;
  }
  score += 2 * placeCount;
  return score / Math.sqrt(Math.max(200, text.length) / 500);
}

// a document about the world itself rather than a narrative: a bible, an atlas, a geography
const WORLD_DOC =
  /geogra|world|mundo|atlas|terrain|terreno|lore|bible|b[ií]blia|gazetteer|map[as]?\b|setting|cen[aá]rio|reinos?|kingdoms?/i;

/**
 * Whether a source goes in whole: a short one, or a world description (by its name, or because
 * geography words make up more than 2.5 % of its words) up to the whole-story threshold.
 */
export function keptWhole(source, keepWhole = EXCERPT.keepWhole) {
  if (source.text.length <= keepWhole) return true;
  if (source.text.length > EXCERPT.threshold) return false;
  if (WORLD_DOC.test(source.name)) return true;
  const ws = words(source.text.slice(0, 60_000));
  const geo = ws.filter(w => TERRAIN.has(w) || DIRECTION.has(w)).length;
  return geo / Math.max(1, ws.length) > 0.025;
}

/**
 * The geographic excerpt of a story given as sources [{ name, text }].
 * @returns {{ text: string, stats: { chars: number, excerpt: number, paragraphs: number, kept: number,
 *   names: number, places: number, covered: number }, gazetteer: object[] }}
 */
export function geoExcerpt(sources, { budget, keepWhole = EXCERPT.keepWhole } = {}) {
  const whole = sources.filter(s => keptWhole(s, keepWhole));
  const long = sources.filter(s => !keptWhole(s, keepWhole));
  const all = sources.map(s => s.text).join('\n\n');
  const names = gazetteer(all);
  const places = names.filter(n => n.placeLike).map(n => n.name);
  budget ??= excerptBudget(all.length);
  const index = nameIndex(places);

  let left = budget - whole.reduce((n, s) => n + s.text.length + s.name.length + 8, 0);
  const paras = [];
  long.forEach((s, si) =>
    paragraphs(s.text).forEach((p, k) =>
      paras.push({ ...p, source: si, order: paras.length, k, score: 0 }),
    ),
  );
  // which place names each paragraph holds, and the paragraphs of each name (in reading order)
  const byName = new Map(places.map(n => [n, []]));
  for (const p of paras) {
    const found = namesIn(p.text, index);
    found.forEach(n => byName.get(n).push(p));
    p.score = geoScore(p.text, found.length);
  }

  const chosen = new Set();
  const take = p => {
    // each passage also costs its separator and, often, a chapter mark or "[…]"
    const cost = p.text.length + 2 + Math.min(64, p.chapter.length + 6);
    if (chosen.has(p.order) || cost > left) return false;
    chosen.add(p.order);
    left -= cost;
    return true;
  };
  // 1. coverage: the best paragraph of every place-like name, most frequent first, and its first
  // mention too while the budget is roomy (a saga with thousands of names keeps only the best)
  let covered = 0;
  const roomy = places.length * 2000 < budget;
  for (const name of places) {
    const withName = byName.get(name);
    if (!withName.length) continue;
    if (withName.some(p => chosen.has(p.order))) {
      covered++;
      continue;
    }
    const best = withName.reduce((a, b) => (b.score > a.score ? b : a));
    const first = withName[0];
    if (take(best) | (roomy && first !== best && take(first))) covered++;
    if (left <= 0) break;
  }
  // 2. the best of the rest
  for (const p of [...paras].sort((a, b) => b.score - a.score)) {
    if (left < 300) break;
    if (p.score > 0) take(p);
  }

  const out = whole.map(s => `## ${s.name}\n\n${s.text.trim()}`);
  let lastSource = -1,
    lastOrder = -2,
    lastChapter = null;
  for (const p of paras.filter(q => chosen.has(q.order))) {
    if (p.source !== lastSource) {
      out.push(`## ${long[p.source].name} (excerpt)`);
      lastChapter = null;
    }
    if (p.chapter && p.chapter !== lastChapter) out.push(`### ${p.chapter}`);
    else if (p.order !== lastOrder + 1) out.push('[…]');
    out.push(p.text);
    [lastSource, lastOrder, lastChapter] = [p.source, p.order, p.chapter];
  }
  const text = out.join('\n\n');
  return {
    text,
    gazetteer: names,
    stats: {
      chars: all.length,
      excerpt: text.length,
      paragraphs: paras.length,
      kept: chosen.size,
      names: names.length,
      places: places.length,
      covered,
    },
  };
}
