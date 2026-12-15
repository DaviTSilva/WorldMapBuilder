# Terrain first: the model describes, the code draws

Status: in progress (stage 4 of the product review of v1). This document is the plan and the record of each task.

## Problem

Until now the language model wrote `world.json` geometry directly: 25–60 vertices per landmass, a handful of points per river, rectangles for biomes. Models are good at deciding *where* a peninsula, a delta or a rain shadow goes, and bad at drawing it as numbers. The product review of the first real map measured the result:

- 37 % of the coastline ran horizontal or vertical;
- rivers had a sinuosity of 1.00–1.17;
- 9 of 23 biomes were rectangles;
- features with no schema field (deltas, reefs, the ocean trench) disappeared without a warning.

`wmb import-base` sidesteps this when an approved image exists. Terrain first is the general fix, for any story.

## Idea

The model writes a **terrain plan**: a small, typed description of the land. A deterministic generator turns it into a heightmap. The coastline is a level curve of that heightmap, rivers follow its slopes and biomes follow its climate. The output is the usual `world.json`, so the validator, sketch, painter, composer and Studio do not change.

```
terrain plan ──► heightmap ──► coast (level curve) ──► rivers (flow) ──► biomes (climate) ──► world.json
     ▲                                                                                          │
     └────────────── metrics / visual critic: corrections go back into the plan ◄───────────────┘
```

`world.json` stays the single source of truth. The plan lives in it, under `terrain`, and `wmb terrain <name>` regenerates the derived keys from it. A world without a plan is handled exactly as before.

**What the generator owns** (replaced on every run): `land`, `mountains`, `rivers`, `lakes`, `biomes` and `seaFeatures`. **What it leaves alone**: `nations`, `cities`, `landmarks`, `routes` and every label. Territories may already extend past the coast, and autofix moves a city that ends up in the sea back onto the nearest land, so the political layer survives a coast that moves a little.

## The plan (`terrain` key of world.json)

```jsonc
"terrain": {
  "masses": [            // landmasses as a spine with a width profile, not as outlines
    { "id": "north", "spine": [[30,10],[55,8],[80,12]], "width": [9, 12, 8], "rough": 0.5 },
    { "id": "westland", "spine": [[14,29]], "width": 16 }            // one point: a round core, made irregular by noise
  ],
  "ranges": [ { "name": "Spine Range", "spine": [[62,1],[62,20]], "height": 0.9, "width": 3, "kind": "range", "snow": true, "rock": "dark", "mist": true } ],
  "rivers": [ { "name": "Great River", "source": [50,38], "mouth": [96,44], "major": true },
              { "name": "Sun River", "source": [76,53], "into": "Great River" } ],
  "features": [          // typed, so nothing the story names can fall through
    { "type": "isthmus",     "from": [46,23], "to": [50,36], "minWidth": 0.8, "maxWidth": 4, "bends": 2 },
    { "type": "bay",         "at": [70,30], "size": 4 },
    { "type": "peninsula",   "at": [88,20], "direction": 0, "length": 6, "width": 2 },
    { "type": "archipelago", "path": [[91,6],[96,28]], "count": 10, "size": 1.2, "ageGradient": "north-old" },
    { "type": "lake",        "at": [8,31], "size": 1.2, "name": "Still Lake" },
    { "type": "delta",       "river": "Great River", "channels": 6, "width": 3 },
    { "type": "reef_belt",   "around": "westland", "distance": 2, "width": 1, "name": "Outer Reefs" },
    { "type": "shoal",       "at": [30,30], "size": 2 },
    { "type": "current",     "path": [[26,20],[30,40]], "name": "Western Drift" },
    { "type": "trench",      "path": [[20,10],[22,50]], "name": "Fossa" },
    { "type": "biome",       "biome": "farmland", "at": [60,30], "size": 3 }
  ],
  "climate": { "latTop": 66, "latBottom": -5 }
}
```

Units are map units, as everywhere else in `world.json`. A feature type that is not in the table is a validation **error**, with the list of known types, so a story feature can never vanish quietly (`src/terrain/plan.mjs`, `FEATURE_TYPES`).

## Tasks

Each task is one branch and one PR, stacked in this order. A task is done when its tests pass and its effect is measured with `wmb metrics`.

| # | Task | Output | Measured by |
|---|---|---|---|
| T1 | Plan schema, validation and this document | `terrain` key, `validateTerrain()`, docs | unit tests |
| T2 | Heightmap from masses and ranges (distance fields, domain warp, noise) and the coastline as a level curve | `land[]`, `mountains[]` derived from the plan; `wmb terrain` | coast H/V share, longest straight run, island circularity |
| T3 | Typed coastal features: isthmus, bay, peninsula, archipelago, lake | shapes carved into the heightmap | isthmus width ratio ≥ 3 and ≥ 2 inflections, island circularity |
| T4 | Rivers by flow over the heightmap, with meanders and deltas | `rivers[]` derived; `delta` feature | sinuosity ≥ 1.3, delta ≥ 4 channels |
| T5 | Biomes by climate (latitude, winds, rain shadow, distance to the sea, altitude) | `biomes[]` derived | rectangular biomes = 0 |
| T6 | Sea features: shelf and depth in the sketch; `reef_belt`, `shoal`, `current`, `trench` in sketch, map and legend | `seaFeatures[]`, new layers and legend rows | sea-hazard criterion |
| T7 | Model prompt for the plan, and schema coverage: every digest feature maps to a field, or it is reported | analysis asks for `terrain`; `meta.coverage` | schema-coverage criterion |
| T8 | Drainage network and gallery forest; river `via` points | `stream` rivers; forest along rivers | review of the game map: forest must follow rivers |
| T9 | Ocean and wind in the climate: wet windward coasts in the trades, cold and warm currents | `current.temperature`; warm/cold legend rows | review of the game map: coastal deserts and monsoon coasts of the story |
| T11 | Curved ranges: every range bows and wanders between its planned ends | `ranges[].straight` | PO decision: ranges read as ruler lines |
| T10 | Keep the coast: draw relief, rivers, streams, climate and sea features on an existing `land[]` | `terrain.coast: "keep"` | review of the game map: the approved coast must not be redrawn |

The isthmus, delta, sea-hazard and schema-coverage metrics, `n/a` today, become measurable in T3, T4, T6 and T7.

## Task log

Each task appends what was done, what was measured and what is left.

### T1: plan schema and validation

- `src/terrain/plan.mjs`: `FEATURE_TYPES` (10 types with their required fields), `SEA_FEATURE_TYPES`, `validateTerrain(world)`.
- Checks: at least one mass; unique mass ids; spines inside the map; one width per spine point (or one width for all); ranges, rivers (name, source) and features with their required fields; a delta names a river of the plan; a reef belt names a mass or has a path; climate latitudes. An unknown feature type is an error that lists the known types.
- `validateWorld` reports plan errors and warnings; worlds without `terrain` are unchanged.
- Tests: `tests/terrain-plan.test.mjs`.
- Left: nothing; the generator starts in T2.

### T2: heightmap and coastline

- `src/terrain/height.mjs`: `heightField(plan, frame, { res, seed })` on a grid of `res` cells per unit (4 by default: 400 × 225 for 16:9, ~0.15 s).
  - Each mass is a distance field around its spine, scaled by the width profile: 1 on the spine, 0 at half the width. The sample point is domain-warped first, so the spine bends.
  - Two noises shape the coast. Relative fractal noise (persistence 0.62, 7 octaves) gives the large bays and capes. A detail noise in map units gives coves and headlands of 1–3 units, whatever the size of the mass. A one-point mass becomes a short spine in a seeded direction, so it is never a disc.
  - Every noise octave is rotated by a different angle. Value noise sits on a square lattice and would otherwise line features up with x and y.
  - Ranges add ridged height along their spine, highest at the crest. They do not move the coast: an early version pushed land out around coastal ranges, and the coast came out parallel to the crest, which is a straight line.
- `src/core/contour.mjs`: `marchingSquares` takes an optional field and places each outline point where the field crosses 0, not half way between cells. This removed the 0°/45°/90° stair steps of a binary mask.
- `src/terrain/generate.mjs`: `generateTerrain(world)` traces the 0 level with the coast tracer of `import-base`. Polygons take the id and name of the mass whose spine they hold, and the rest are islets. Range spines become `mountains[]` with a slightly wandering crest. `wmb terrain <name>` runs it, autofixes, saves, and prints the validation and the shape metrics.
- **Measured** (test plan, seeds 1–8): coast H/V 16–26 %, longest straight run 4.4–6.3 u. The approved base image of the review measures 19 % and 5.6 u. Game-world plan: 18 % and 5.3 u.
- **Calibration note for the review limits.** A coast whose directions are spread at random measures 17.8 % on the H/V criterion, because ±8° around two axes is 32° of 180°. The limit of 15 % is therefore stricter than a coast with no bias at all. The approved base also fails the 4-unit straight-run limit, and islets under 1 u² are round at any resolution. Suggested limits: H/V < 22 %, straight run < 7 u, circularity only for islands ≥ 2 u². The PO approved them, and they are the limits now (`SHAPE_LIMITS`, docs/EVALUATION.md).
- Left: masses can still meet badly at the joins (the isthmus of the game world was cut off from the north continent); typed features in T3 fix that. Rivers and biomes are still the old ones until T4 and T5.

### T3: coastal features

- `src/terrain/features.mjs`. Isthmus, peninsula and archipelago become extra masses, so they get the same warped, noisy coast as the continents.
  - **isthmus**: a spine from `from` to `to` that swings sideways `bends` times. Its width is full at both ends, so it always joins the land, pinched in the middle, with one bulge. Defaults: 0.8–4 units, 3 bends.
  - **peninsula**: a tapering tongue of land from `at` towards `direction`.
  - **archipelago**: islands strung along a path, each a short spine with a seeded direction. Towards the old end of `ageGradient` (`north-old`, `east-old`...) they get smaller and more worn. `volcanic: true` puts a volcano on each young island.
  - **bay**: carved out of the field after the masses, with a noisy rim.
  - **lake**: a `lakes[]` ellipse.
- The detail noise in map units is capped by the width of the mass (`half / 2.5`), so it cannot cut an isthmus in two.
- New metric `isthmus` in `shape.mjs`, `n/a` until now. The land is cut across every half unit between the isthmus ends. The metric reports the widest/narrowest ratio and the inflections of the smoothed centre line, or where the sea cuts the isthmus.
- **Measured**: game-world plan, isthmus 12.8× / 10 inflections (limit 3× / 2). The test plan joins two masses into one landmass with ratio ≥ 3.
- Left: the circularity criterion still fails on islets under 1 u², which come from coastal noise (see the T2 calibration note).

### T4: rivers by flow, meanders and deltas

- `src/terrain/rivers.mjs`.
  - **Route.** Each river is the cheapest grid path from `source` to the sea, to the river named in `into` (a tributary, which ends exactly on its parent's line), or to a lake of the plan when `into` names it or `mouth` is inside it. A river bound for a lake never falls back to the sea: if no land path reaches the lake, it is skipped with a warning (an endorheic river that reaches the ocean would contradict the story). Climbing costs 60 times a flat step and height itself only a little. An early cost charged absolute height, and rivers hugged the coast, which is the lowest land there is.
  - **Mouth.** `mouth` is a wish, not a coordinate. The route aims at the coastal sea cell nearest to it, so a mouth written a little inland or offshore of the generated coast still works.
  - **Shape.** The routed line is smoothed. It then wanders: lateral noise of up to ~3 units at a 9-unit scale, because a grid route is straighter than any river. Last come the meanders, whose wavelength (3–5 units) and amplitude change every few units and are larger on flat land, for major rivers and downstream. A swing that would leave the land is pulled back.
  - **Sinuosity loop.** If a river longer than 6 units end to end comes out below 1.32, its meanders are drawn again with 25 % more amplitude, up to six times. The review's target is a parameter of the generator, not luck.
  - **Mouth fix.** The traced coast is smoothed, so a mouth can sit just inside it. The river is carried to the nearest water in the direction closest to its flow.
  - **Delta** (`delta` feature). Before the coast is traced, a lobe of land grows at the mouth and opens towards the open sea around it, so the river may arrive from any side. After tracing, the river forks 2 × width + 1 units upstream into `channels` distributaries that fan out over 100°. A channel that never reaches the sea is dropped. Distributaries are `rivers[]` with no name and `delta: <river>`.
- `terrain.rivers[].into` must name a river of the plan (validation).
- New metric `delta`: channels that reach the sea, plus the largest land area between two neighbouring channels.
- **Measured**: game-world plan, 8 rivers, minimum sinuosity 1.33 (limit 1.3); main delta with 6 channels and an 8.0 u² island (limits 4 and 6). No river validation errors.
- Left: the delta forks from a single point, like an asterisk. Real deltas fork again and again; recursive bifurcation would look better. The lobe is sometimes a blunt triangle.

### T5: biomes by climate

- `src/terrain/climate.mjs`, run by `wmb terrain` when the plan has a `climate`.
  - **Temperature.** Latitude runs from `climate.latTop` at the top edge to `latBottom` at the bottom. Sea-level temperature is `27 − 0.0072·lat²` °C (27 at the equator, ~9 at 50°, −8 at 70°), minus 6.5 °C per km of altitude. The field height maps to km so that plains stay under ~0.2 km and crests reach 3–4 km.
  - **Wind.** Trade winds blow from the east below 30°, westerlies from 30° to 60°, polar easterlies above.
  - **Moisture.** A row-by-row sweep downwind. The sea recharges the air. Land dries it (half in ~20 units), except in the tropics, where the forest recycles rain and the decay is ~4× slower. Only the ranges (`ridge`, their share of the height) lift the air. An early version used the whole height, and the small bumps of the land noise added up and dried every continent. A windward slope rains out what climbs it, so the lee is dry: a rain shadow.
  - **Rain.** Moisture times the latitude belt: wet at the equator, dry at 20–30°, wet at 40–60°, dry at the poles. The belts are bent by up to 4° of slow noise, and the rain is blurred over ~2.5 units. Without the blur, a shadow stopped dead on the row where its range ends.
  - **Biome.** A Whittaker-style table of temperature and rain. Highland and ice sit above 2.6 km, and the snow line is ragged. There are also these local rules:
    - rivers water their banks (+0.22 along major rivers, +0.12 along others);
    - west coasts at 30–42° are mediterranean (and, since T12, the shores of inland seas);
    - wetland follows the low third of major rivers where the land is wet;
    - `biome` features of the plan force a type in a noisy disc (`at`, `size`); since T12 also a polygon or a coastal band.
  - **Cleanup.** Strips under 0.8 units across merge into their neighbour. A straight range had given a ruled ice line. A majority filter runs three times, patches under ~1 u² are dropped, and the classes are traced with marching squares and Chaikin smoothing. The biggest polygons come first, so small ones are painted on top.
- New feature type `biome` (`biome`, `at`, `size`) in the plan schema.
- **Measured**: game-world plan, 70 biome polygons:
  - north: tundra, then taiga, temperate forest and mediterranean;
  - semi-arid east of the cordillera;
  - jungle in the south-east;
  - rectangular biomes 0, canopy cover 78 %.
- Left:
  - Some belt edges still run roughly east-west for 10–20 units. That is plausible but recognisable.
  - The ranges of the plan are drawn as their straight spines (mountain symbols follow the spine). A plan with bent spines looks better, and T7 should ask the model for them.

- **Fixed after review:** inside the ranges loop, the crest noise was named `ridge`, so it shadowed the `ridge` array, and the ranges' share of the height was never recorded. Every rain shadow measured above came from distance to the sea alone. A test now checks that the ridge field holds the ranges.

### T6: sea features

- `src/terrain/sea.mjs`. The plan's sea features become `seaFeatures[]` in world.json:
  - `reef_belt` becomes `reef` with `polygons`: sea cells at `distance` (± `width`/2) from the named mass, measured with a chamfer distance transform from the cells inside its land polygon, or along a `path`. Noise makes the edge ragged and opens passages, so the belt breaks into pieces and is not a ruled ring. A `channel` path cuts one navigable passage (`channelWidth`, default 1), and `gaps: false` closes the noise passages, so a coast reached by a single channel has exactly one way in.
  - `shoal` becomes `shoal`: a ragged blob of `size` at `at`. Only sea cells count.
  - `current` and `trench` keep their `path`, with slow bends added so they are not ruled lines, plus a `width`.
  - Reefs and shoals are traced with marching squares like the coast. A reef that finds no open sea is dropped, with a warning.
- **Schema and validation.** `seaFeatures[]` is a world.json list (`SEA_FEATURE_KINDS`: reef, shoal, current, trench). An unknown type is an error. A feature with more than 40 % of its points on land is a warning.
- **Map** (`compose`). A `sea-features` layer sits between the art and the territories:
  - reefs: pale band with crosses;
  - shoals: stipple with a dotted edge;
  - currents: dashed flow lines with arrowheads, two lines when wide;
  - trenches: a soft gradient of dark water, stacked faint strokes that fade to the sides and towards both ends (depth, not an object).
  - Currents and trenches are named along their line; reefs and shoals are named beside their largest piece.
  - Legend rows appear only for the kinds on the map, in all five languages.
  - A world without sea features renders byte-identical to before.
- **Sketch.** Reefs (pale turquoise) and shoals (light blue) are painted as shallow water and trenches as dark deep water, all blurred. Currents are map symbols only, because the painter would draw them as writing.
- **Metric `seaHazards`.** It checks that every sea feature the plan asks for was drawn, and each drawn kind has a legend row by construction. Without a plan, drawn features pass. With none, the metric is `n/a`.
- **Measured.** The game world: the story says one landmass is ringed by difficult seas and treacherous currents. Its plan got:
  - a reef belt at 2.2 units;
  - a shoal off its port;
  - two unnamed currents;
  - a trench to the west.
  - All 5 were drawn (5/5), and the reef breaks into pieces with passages.
- **Left:**
  - There is no continental shelf yet beyond the existing coast halo. A depth gradient from the heightfield's sea values would read better.
  - A current's path is not checked against the land, only warned about.
  - The names of these features in the game plan are left empty (the story names none). T7 should let the model name them, as proposals.

### T7: the model writes the plan; schema coverage

- **Prompt.** The world prompt gets a `TERRAIN PLAN` section (`prompts/terrain.md`). It holds:
  - the plan format, generated from `FEATURE_TYPES` (`terrainText()` in `plan.mjs`), so the prompt and the validator never disagree;
  - how to write a good plan: bent spines, one-point masses for islets, a typed feature for everything the story names, sea features for isolation;
  - an example.
  - The model leaves `land`, `mountains`, `rivers`, `lakes`, `volcanoes`, `biomes` and `seaFeatures` empty, and still writes nations, cities, routes and labels.
- **Analysis.** After the world answer, and after every repair answer, a valid plan is drawn (`generateTerrain`). A plan with errors is left as it is: the validator reports them and the repair round fixes the plan. Repair prompts carry the plan without the generated geometry (thousands of points that the model must not edit), with a note to fix land through the plan. `wmb analyze --no-terrain` (and `wmb build --no-terrain`) asks for drawn geometry as before.
- **Digest.** New place kinds: archipelago, peninsula, isthmus, bay, strait, delta, reef, shoal, current, trench and volcano. Before them, the digest had nowhere to put a reef either.
- **Coverage** (`src/analysis/coverage.mjs`). Every nation and place of the digest is looked up in every named list of the world, city subtitles included, and in the plan's masses, ranges, rivers and features. Names are compared without case or accents, and a map name covers a longer story name ("Great River" covers "Great River (the Old One)"). A delta counts for "Delta do <river>". The result is stored in `meta.coverage` by `wmb analyze` and by `wmb terrain` when the project has a digest. The `schemaCoverage` metric ("Story places missing from the map", limit 0) reads it.
- **Measured.** On the game world, with the digest of the first analysis, 2 places are missing from the generated map. One is a range that the hand-written terrain plan had left out, although the approved map has it. The other is a sea that the story names and no version of the map labels. (A first version of this log blamed the old map for both, which was wrong.)
- **Left:**
  - The analysis has only run against the mock LLM. A real run with a strong model is needed to see how good its plans are. No API key is configured here, so it waits for the joint test.
  - The few-shot example (`examples/vesper`) has no terrain plan. A real plan in the example would teach the format better than the text.
  - Studio has no `--no-terrain` switch.

### T8: drainage network, gallery forest and river `via` points

Why: on the game world, a rainforest basin ("dense tropical forest, rivers as wide as seas", like the Amazon) came out as savanna along its main river, with the forest far from any water. A real basin has hundreds of branches, and the forest follows them. Part of the cause was the plan: its latitudes were not those of the story's frame. Part was the generator, which had only the named rivers, and gave the forest no link to them.

- **Drainage** (`src/terrain/drainage.mjs`).
  - Water flows downhill by priority flood, so pits in the noise drain too. It runs to the sea, a lake or any drawn river, and collects the rain of every cell it crosses.
  - A stream is drawn where the collected rain passes a threshold (`DRAINAGE`: 9 units² × rain, at least 2.5 units long, at most 160). A wet basin gets a dense network and a desert almost none.
  - Streams are traced from the highest head down. The longest one owns the trunk, and the others join it. Each one is meandered lightly and ends exactly on the sea, a lake, a river or another stream.
  - Water bodies under 1 unit² are noise pits, not sea, so a stream never ends in one.
  - Streams are `rivers[]` with no name and `stream: true`. They are drawn thinner in the sketch and the guide. `terrain.drainage: false` turns them off, and an object overrides the tuning.
- **Gallery forest** (`climate.mjs`).
  - After the biome cleanup, open land along every river and stream turns to forest where it is warm and wet enough for trees. Open land means grassland, savanna, semi-arid or mediterranean.
  - The thresholds are tropical above 18 °C and rain 0.36, temperate above 4 °C and rain 0.28.
  - Each band runs ~1.5 units either side of a major river, 1 of a named river and 0.55 of a stream, with ragged edges.
  - Deserts keep bare banks, as the Nile does.
  - It replaces the earlier "rivers add rain" rule, which was too weak to show.
- **`via`** on plan rivers: points the river must pass, in order, such as a city on its bank or a confluence. The story often says this ("it passes the capital", "they meet below the old fort"). A via point in the sea is ignored, with a warning.
- **The climate is computed once** and shared by the drainage and the biomes.

### T9: ocean and wind in the climate

Why: the story's geography explains its climates by the ocean. There is a coastal desert where a cold current runs along a coast, and a wet monsoon coast where a warm current does. Trade winds bring rain to a mountain wall facing them, and the land behind it is dry. The T5 climate knew none of this: every coast inside the subtropical belt came out dry, whichever way it faced.

- **Trade-wind coasts.** Below 35°, in the trades, air fresh from the sea still rains on the windward coast: the belt factor rises by up to 45 % of what it lacks, scaled by the air's moisture. Inland the air dries out and the belt's dryness returns. Windward east coasts are wet (Brazil, Madagascar), while interiors and lee sides are dry (Sahara, Atacama).
- **Currents** (`current` feature, `temperature: "cold" | "warm"`). Land within 5 units of a cold current loses up to 65 % of its rain and 3 °C, as in the Atacama and the Namib. A warm current adds up to 0.2 rain and 1.5 °C, as on Brazil's east coast and in Florida. Both fade with distance. Any other temperature value is a validation error.
- **Map.** Warm currents are drawn in red and cold ones in blue, the atlas convention, each with its own legend row in five languages. Currents with no temperature keep the pale symbol and the generic row.

### T10: keep the coast

Why: a map whose coast was already approved (imported from a painting, or drawn by hand) still needs the rest of the terrain plan: relief, rivers with their tributaries, a climate and forests that follow the water. Redrawing the coast from masses changed the shape everyone had agreed on, and moved rivers away from the cities on their banks.

- **`coast: "keep"`.** The land mask is the world's own `land[]` (and legacy `islands[]`), rasterized. Masses are not needed. Height rises with the distance to the sea, with noise, under the ranges of the plan.
- **Landforms are ignored.** `isthmus`, `bay`, `peninsula` and `archipelago` would change the coast, so each one is skipped with a warning. Lakes are replaced only when the plan lists lakes.
- **Deltas.** A delta on a kept coast does not grow a lobe of land. Its fan opens the way the river flows over its last units, and a distributary must reach the sea near the river's own mouth. A channel that would cross a cape to another coast is dropped. When the kept mouth is an estuary (an inlet with islands, like the Amazon's), leave the delta out: the coast already shows it.
- **Via points stay on the river.** The large-scale drift that keeps a long river from running straight now fades within 2.5 units of each `via` point. A city the story puts on the bank stays on it (≤ 0.5 u in the review map, it was 3 u off before). The meanders themselves are unchanged.
- **Delta channels wind.** They swing around their heading instead of drifting off it, and they are at most 2.5 delta widths long.

### T11: curved ranges

Why: ranges came out as straight as their plan spines, and hand-written spines are nearly straight. Real ranges bow (island arcs, fold belts such as the Andes and the Alps) and wander. The PO asked for curvature everywhere unless something says a range must be straight.

- **`curveSpine`** (`height.mjs`) bends each spine by one broad bow, up to 7 % of its length (at most 4 units), with a seeded side, plus a slower wander (up to 3 units, fading at the ends). Both are zero at the two ends, so a range still runs between the places the plan gives.
- **It stays on land.** The bend is applied after the land is known. Where it would carry the crest into the sea (a narrow isthmus), it is halved until it fits.
- **One spine for both.** The relief and rain shadows, and the mountain symbols on the map, use the same curved spine.
- **`straight: true`** keeps the planned line, for a fault scarp or a rift wall.

### T12: inland seas in the climate

Why: a product review found six forced `biome` features on one map, each a hole in the climate model. A rainy isthmus whose story says "trade winds loaded with moisture from the inner sea", a jungle that should reach the coast of that sea, and a mediterranean coast on an inner sea at 33–38° were all forced by hand. A user with another story would have nobody to force them.

- **Inland seas** (`inlandSeas`, on a 1-unit grid). A sea cell is inland when 80 % of 32 rays from it reach land within 30 units and the widest run of open rays spans at most 45°. Rays that leave the map find open sea. On the reference map the inner sea scores 29–31 of 32 with openings of 1–2 rays; a gulf open to the ocean on one side scores 21–24 with openings of 5–8. An inland sea whose latitude gives water above 18 °C (about 35° and nearer the equator) is warm.
- **Rule 1: trade-wind rain off a warm inland sea.** Below 30°, a land cell looks upwind along the east, east-by-pole and pole-side diagonal (the north-east trades in the north, the south-east trades in the south). If, within 12 units of land, the air crossed warm inland sea, it gains up to 0.45 rain: full after 8 units of fetch, fading with the land travelled since (e-folding 6 units). The row sweep alone missed this: its wind is purely zonal, so a coast running east-west never saw the sea to its north.
- **Rule 2: mediterranean shores.** At 30–42°, grassland, semi-arid or savanna within 2.5 units of an inland sea becomes mediterranean, and so does desert within 2 units (the sea's winter storms). West coasts keep their 6-unit rule. The interior behind the shore keeps its steppe or desert.
- **Forced biomes take shapes.** A `biome` feature is a noisy disc (`at`, `size`), a `polygon`, or a band `width` units each side of a `coast` path. A mediterranean coast is a band, not three discs in the middle of a plain.
- **Measured** on the reference map, with the forced isthmus jungle, the three mediterranean discs and the north-strip question removed from the plan: the isthmus slopes are tropical forest, the jungle reaches the inner sea's south coast, the inner sea's north coast is mediterranean, and the rain-shadow steppe behind it stays semi-arid. The desert island west of the isthmus stays desert (its bay is a gulf, not an inland sea). Shape metrics unchanged (8/8 with the coverage decision of `meta.offMap`).
- Left: the seasonality rule for savanna (rain in summer, drought in winter between ~8° and 20°) is still a forced `biome` on the reference map.
