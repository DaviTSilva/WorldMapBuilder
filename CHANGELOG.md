# Changelog

All notable changes to this project. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Fixed
- **An island of the story stays an island.** A named terrain mass that the generator fuses with another land (a delta or a wide spine reaching across the strait) is a validation error the repair round fixes, unless an `isthmus` joins them on purpose. Lobes of one land (unnamed masses, or masses with the same name) may fuse.
- **Land shown whole stays inside the map.** Land that runs off the frame is an error unless its mass sets `"beyondFrame": true` (a map cut out of a larger continent). The terrain prompt asks for 3 units of sea to the frame and between islands.
- **Currents never cross land.** A sea feature that runs mostly over land is an error naming its terrain feature, and the map masks currents, reefs, shoals and trenches to the sea.
### Changed
- **The story is the source of truth for names.** By default a map names only what the story names: the design and world prompts no longer ask for 4-7 towns per nation or for filled interiors, and `analyze` (and `check`) report every city, landmark, region, route, river, range, lake or sea the story does not name as an error the repair round removes. The land itself is still shaped where the story is silent. The "large empty area" warning is only given to co-created maps.

### Added
- **Co-creation** (`--cocreate` on `new`, `build` and `analyze`; "Places" in the Studio): the model may add towns, landmarks and routes the geography justifies. They are marked `proposal: true`, drawn with an asterisk, and the legend explains it (six languages). Switching mode redoes the design.

## [0.3.1] — 2026-12-16

Corrections and improvements found by testing published novels: maps that follow what the story says (map focus, place settings, lone peaks, valleys, long lakes), region names sized to their area, PDF input, and rivers on maps cut out of a continent.

### Added
- PDF stories: `wmb new`, `add`, `build` and the Studio read `.pdf` files (and folders pick them up). The text layer is read with pdf.js; lines are rebuilt from glyph positions, running heads and page numbers dropped, wrapped lines joined into paragraphs, hyphenated words rejoined (keeping clitics such as `disse-lhe`) and chapter headings marked for the excerpt. Scanned and password-protected PDFs fail with advice. See [ADR 0007](docs/adr/0007-pdf-input-with-pdfjs.md).
- Map focus: the digest says whether the story needs a political, a journey or a regional map (`meta.mapFocus`). On a journey or regional map, a "nation" with one town or none is a validation error (a people, a hall or a lair is a place or a region label), and the design and world prompts draw realms without a stated frontier as region labels, with no borders.
- Place settings: the digest records where the story puts each place (`setting`: valley, lake, lakeshore, river, coast, mountain, forest, plain, marsh) and its shape. Cities and landmarks carry it; `check` reports, as an error the repair loop acts on, a town "in a valley" on open land, a town "on the lake" on dry ground, and so on.
- Terrain features `peak` (one mountain standing alone: a lone volcano, a "Lonely Mountain"; drawn as one great peak with its name) and `valley` (a floor sunk between two walls of high ground). Lake features take `rx` and `ry`, so a long lake runs the way the story says (it was a random ellipse). Names are checked too: a range named lone or solitary, a lone peak with a range close by, and a lake named long that is not are plan errors.
- Settled land is farmed: forest round every town becomes fields, unless the story sets the town in the forest (or a marsh, a mountain, a lake).
- Region names that say desolation, heath or fields imply badlands, heath or farmland (generator and QA).
- Autofix moves landmarks heaped on a town (or on each other) just far enough out for the town's name, before route ends are joined to them, and runs a road that stops in open land on to the named river ahead of it (a ford, a ferry); the QA accepts a route that ends on a river.
- Labels: a town built on a lake may be named over its own water; a lone peak is named before the landmarks on its slopes and they go round its glyph; a name set above or below a place at the map's edge slides to stay on the map.
- Route kind `river`: a voyage by boat, raft or barrel on a river or across a lake. Autofix lays each leg whose two ends are on one river along that river's drawn course; `check` warns when under 60 % of a river route is on a river or a lake. Drawn as fine dark dashes over the river, labelled in blue, with its own legend row (six languages).
- Region names are set as large as the area they name. A region may carry `rx` and `ry` (the half-width and half-height of its land); without them the area is the terrain feature of the same name (a valley, a peak, a lake), the stretch of the biome the name names ("... Forest"), or, last, the land between the other names' points. A large area is named in wide spaced capitals on a gentle arc (up to 1.9 units tall; 1.5 on a political map, under the nations' names), a medium one in spaced capitals, a small one in a plain italic name. The name stays over its own area, and route names are placed after area names.
- `check` errors when two regions name much the same land (one centre inside the other's area, more than a quarter of its size); a small region inside a large one is fine.

### Fixed
- Names on the map start with a capital ("vau" is written "Vau"); a name and the same name with a leading article ("O Ermo", "Ermo") are written once; land that runs off two sides of the frame (a continent cut by the map) is no longer named across the whole map as if it were an island.
- The design and world prompts no longer ask for region names to fill blank land: wild land the story leaves unnamed stays unnamed. Invented region names crowded journey maps.
- Maps cut out of a continent (land past every edge, no sea in the frame): a river whose mouth lies past the frame runs off the map there, a river with no sea within reach leaves at the cheapest edge, and unnamed streams drain off the frame too. Before, every such river was dropped with "no way to the sea".

### Changed
- New runtime dependency `pdfjs-dist` 5.4 (loaded only when a PDF is read); Node ≥ 20.16 is now required. `doctor` checks both.
- Documentation: every map and Studio screenshot was redone with 0.3.1. The README now opens with what the tool does and lists the versions; `docs/EVOLUTION.md` is the release notes, with the maps each version made. The `ember-reach-terrain` example was re-analysed with 0.3.1 (7 composition QA issues instead of 23).

## [0.3.0] — 2026-12-15

### Added
- Example `treasure-island`: Stevenson's novel (public domain) mapped end to end, the first full book: geographic excerpt, digest, design and world, with the hand edits listed in its README. README, EVOLUTION and the quality baseline include it.
- [docs/EVOLUTION.md](docs/EVOLUTION.md): how each version was built: what changed, what got in the way, limits and workarounds, bugs fixed.
- Maps without states: when nobody rules the mapped land (an uninhabited island, a wilderness), the design and world prompts draw no nation instead of a placeholder one, and a named island that no nation covers is named on the island.
- Named hills: autofix moves a hill the coast left at sea onto land (`wmb check` warns when it cannot), and a named hill is drawn as a worn peak with its name beside it.
- Long stories: over 120 000 characters, `analyze` reads a geographic excerpt instead of the whole text (and no longer cuts it at 400 000 characters). Passages are chosen without a model (place-like names, terrain, direction and travel words), every place-like name keeps its best passage, short and world-describing documents go in whole, and the budget grows with the work up to 300 000 characters; the digest prompt lists the names found. `00-excerpt.md` and `00-gazetteer.json` are kept in the project; `--full-story` sends everything.
- Reef belts take a `channel` (the path of one navigable passage, `channelWidth`) and `gaps: false` (no other passages), for a coast that has a single way in.
- Autofix joins route ends to the place they stop short of: an end within 3.5 units of a city or landmark is moved onto it (under 1 unit) or given a last leg, keeping the drawn course. Ends at the map edge are left alone; an end within 3 units of the edge, with no place near, is carried on to the edge along its course.
- A region named for what grows there ("Grey Woods", "The Marsh", "Red Sands") gets that biome around its name when the climate model gave something else: the story names the land, and the climate does not read the story. Forests take the kind the temperature grows.
- Validation warns about a volcano drawn on a named city or landmark (two symbols on one place).
- Climate of inland seas ([design T12](docs/design/terrain-first.md)): a sea closed by land is detected by rays; in the trades, air that crossed a warm inland sea rains on the shore downwind (NE/SE trades, not just zonal wind), and the shores of inland seas at 30-42° are mediterranean. `biome` features also take a `polygon` or a coastal band (`coast` path, `width`).
- `meta.offMap`: story places left off the map on purpose (names or `{name, reason}`). Coverage lists them apart from the missing ones, the `schemaCoverage` metric accepts them, `wmb check` warns when one is on the map after all, and `wmb analyze` keeps the list across runs.
- Endorheic lakes: a plan river may flow `into` a named lake; a river bound for a lake ends in it and never falls back to the sea. `wmb check` reports a salt lake that touches the coast (error) or lies within 3 % of the map's width of it (warning). The sketch paints a salt lake as water inside a salt crust instead of a pale disc that vanished on desert.
- Composition QA (`src/render/qa.mjs`): `wmb compose` prints and writes `final/qa.json` with labels bent past the limit, names written twice, labels under the legend, compass, title or another label, borders, currents and routes through nation, sea or region names, route ends more than 0.3 units from a place, region names outside the biome they name, and named lakes the painting does not show.
- `wmb check` warns when two features share a name.
- `meta.legend: "full"` keeps the larger legend; the default is now compact.
- Final map information layer (`compose`, `symbols: false` to leave it out): over the painting, the map's own rivers, lakes, mountains, trees, open-ground marks (grass tufts, dunes) and an ink coastline are drawn as vectors with a paper grain, so they stay sharp at any zoom instead of the painter's blur. A band of sea colour along the coast reopens fjords and inlets the painter closed, and tundra gets a moss wash instead of a blue-grey fog.
- Ranges take `rock: "dark"` (dark stone instead of warm sandstone) and `mist: true` (low cloud in the valleys between the peaks) in the terrain plan and in `mountains[]`.
- Escarpments: `kind: "escarpment"` with a `face` compass point, in `mountains[]` and terrain-plan ranges. The final map draws a plateau edge as an ink cliff line with a pale rim, hachures and a shadow band toward the face, instead of peaks; the legend has an Escarpment row.
- Leader lines: a point label with no free side is moved to the nearest free spot (up to 9 units away) and tied to its place by a thin line that may pass over symbols but never over text. The QA counts names left out (`omitted`).
- Coastal echo lines: four fading lines repeat the coast out at sea, as on engraved maps (`meta.ripples: false` turns them off).
- A graduated frame (outer rule, dark and light segments, inner rule) replaces the faint edge line.
- Scale bar in kilometres when `meta.widthKm` gives the map's width.

### Changed
- Sea lanes: the prompts ask for at most 3-4, only the voyages a reader must follow; routes and currents are masked out under the title, legend and compass, and the title avoids them.
- The texture-only sketch no longer strokes the coast: the painted coastline sat slightly off the vector one and showed as a double line.
- A sea name is placed only where every point along its edges is at sea, and an island's name stays on the island; a sea label that repeats a shoal's name gives way to the shoal's own label.
- Label placement: a sea name that only fits over a line or another name tries tighter spacing, then a slightly smaller size, near the same spot; reefs and shoals are kept clear of sea names; small names (lakes, hills, shoals) also try the four corners around their feature; an area name placed end to end with another level name (two names reading as one) costs like a crossing line.
- The painting is texture only: rivers, lakes, mountains and trees are left out of the sketch and the ControlNet guide (`symbols: false`), so they are drawn once, by the information layer, instead of painted and drawn twice. Relief noise is softened and range bands blurred so the texture has no cell pattern.
- Lakes have irregular shores (several harmonics), shallows, deep water, dashed water lines and an ink shore; salt lakes a stippled crust. Territory fills stop at lake shores.
- More variety: four peak silhouettes, snow caps cut at a per-peak snow line with a lit and a shaded side, three conifer and three broadleaf builds, per-tree size and lean, mixed stands, grass tufts.
- Volcanoes are dark cones with a glowing crater, lava streaks and smoke; on small islands mountains and trees shrink to fit, and a volcano is never dropped.
- Landmark icons are drawn as illustrated pictograms with a white outline: a pickaxe striking an ore rock for a mine, crossed swords (pointed blades, red guard and pommel) for a battle.
- Text on a path may turn at most 10° between glyphs and 40° in all, less for a short name; flatter stretches are tried first. Labels keep a minimum gap from each other and never overlap.
- Painter: the map carries its symbols again. Ranges, hills and volcanoes are drawn as illustrated mountains (oblique peaks with a lit and a shaded face, hachures, ink outline, snow on high crests; worn ranges as low broad peaks) and forests as small trees (broad crowns, conifers in the taiga), in colour in the sketch and as ink lines in the ControlNet guide, so the painting restyles them but no longer erases small ranges or turns forests into haze (`src/render/symbols.mjs`). The default style asks for an illustrated, hand-drawn fantasy map instead of a terrain painting, the rainforest and taiga regional prompts ask for drawn trees, and tundra has its own prompt (it was painted as glacier).
- Map symbols are muted: tree greens are mixed towards an earthy olive, and mountain faces fade into the land at their foot instead of standing on a flat base.
- Trenches are drawn as a soft gradient on the map and in the sketch: stacked faint strokes that fade to the sides and towards both ends, instead of a dark band with round caps.

### Fixed
- Rivers end at the coast: they are clipped to the land and the coastline opens at their mouths instead of crossing the sea.
- Symbols are drawn over the coastline, never cut by it; a peak whose body sits on a river or lake is left out.
- Rivers stay visible under labels: they are drawn again over the label halos, faintly (30 %), so they can be followed without crossing the letters.
- A model answer with an extra closing brace after the JSON is read (the first complete object is taken).
- River and range names are written on a smoothed copy of their stretch, turned upright, and set straight beside a tight meander instead of breaking on its bends; a crowded name tries smaller sizes before colliding.
- A name is written once: a region, sea, lake, nation, city or landmark keeps it over a range, river, route or current with the same name.
- The legend, compass and title are placed where they cover the least (named seas, cities, sea features, named rivers and ranges, land), and the legend is compact; sea names are never left under them.
- Sea, region and nation names keep clear of borders, currents and routes (regions also of named rivers) when they can, and a diagonal region or sea name no longer claims its whole bounding box.


## [0.2.0] — 2026-12-13

### Added
- Example `ember-reach-terrain`: the Ember Reach story analysed end to end by Claude through the Claude Code CLI (no API key) into a terrain plan, with its digest, design and world; README and the quality baseline include it.
- Terrain plan (`terrain` key, stage 4 of the review, [design](docs/design/terrain-first.md)): schema with masses, ranges, rivers, 11 typed features and climate, validated by `wmb check`; unknown feature types are errors.
- `wmb terrain`: draws the land (heightmap, coast as its level curve, fractal and rotation-free noise) and the ranges from the terrain plan.
- Terrain features: winding isthmus, peninsula, archipelago (age gradient, volcanic), bay and lake; new `isthmus` shape metric (width ratio and inflections).
- Terrain rivers: routed over the heightmap to the sea, a lake or a parent river, with wandering bends, irregular meanders (sinuosity ≥ 1.3 enforced) and deltas (lobe plus distributaries); new `delta` shape metric.
- Curved ranges: `wmb terrain` bows and wanders every range between its planned ends (relief, rain shadow and map symbols alike), staying on land; `ranges[].straight: true` keeps a straight one.
- Terrain on a kept coast: `terrain.coast: "keep"` draws relief, rivers, streams, biomes and sea features on the world's own `land[]` (an imported or approved coast) without redrawing it. Rivers stay on their `via` points (a city on the bank), and delta channels wind and end near the river's mouth.
- Ocean climate: trade-wind air still rains on windward coasts before drying out inland, and `current` features take a `temperature`: a cold current dries and cools the coast it passes (coastal desert), a warm one wets it. Warm currents are drawn in red, cold ones in blue, each with its legend row.
- Terrain drainage: `wmb terrain` adds the unnamed streams of every basin (priority-flood drainage weighted by rain, so a rainforest gets a dense network and a desert almost none), and gallery forest follows every river and stream where it is warm and wet enough for trees. Plan rivers take `via` points (a city on the bank, a confluence).
- Terrain-first analysis: the world prompt asks the model for a terrain plan, and the code draws land, rivers, biomes and sea features from it before validation. The repair round fixes the plan and never gets the generated geometry back. `--no-terrain` keeps the old behaviour.
- Schema coverage: `meta.coverage` lists the story's places (from the digest) that are not on the map, and the `schemaCoverage` metric fails when any is missing. The digest now has kinds for archipelagos, peninsulas, isthmuses, bays, straits, deltas, reefs, shoals, currents, trenches and volcanoes.
- Sea features (`seaFeatures[]`): reefs, shoals, currents and trenches, generated from the plan (a reef belt follows a coast at a distance, broken by passages), drawn in a `sea-features` layer with legend rows in every language, and painted as shallow or deep water in the sketch. The sea-hazard criterion is now measured.
- Terrain biomes by climate: latitude temperature, wind belts, moisture carried downwind with rain shadows behind ranges, altitude, river banks, mediterranean west coasts and wetlands; `biome` features force a type in an area. Edges follow the climate, never straight lines.
- Quality gate: `tests/quality-baseline.json` holds the examples' validator, label and shape numbers, and `npm test` fails when one gets worse. `npm run quality -- <world.json>` checks a (possibly private) world against the review's acceptance limits.
- `wmb critique`: a vision model reviews the painted map (coasts, rivers, relief, forest, sea, biomes, painting defects) and writes `critique/critique.md`; `--apply` turns its geometry findings into a repair that is kept only if the world gets no worse. Every provider can now send images (`complete({ images })`).
- `wmb import-base`: trace the coastline from an image (marching squares on a land/sea mask, no new dependency) and `wmb art --from-base` to paint from that image. Islands traced this way are polygons.
- Shape metrics (`wmb metrics`, `check` warnings, second `npm run eval` table): island circularity, axis-aligned and straight coast, river sinuosity, rectangular biomes, canopy cover.
- Stories spread over many documents: `wmb new`/`build` take several files and folders, `wmb add` appends documents, and Studio accepts multi-file drops plus an *Add documents* button. Sources live in `projects/<name>/sources/`.
- `landmarks[]` (forts, ruins, temples, mines, battles, monuments, oases, towers, caves, ports) and `routes[]` (roads, trails, railways, sea lanes) in `world.json`, with symbols, path labels and legend rows.
- Density metric `emptyLand` and a warning for large empty areas; prompts now ask for exhaustive extraction and a density check.
- Tributary rivers (a river may end on another river).
- Two-column legend when it has more than 8 rows.

### Changed
- Painter speed: regional prompts are released at 60 % of the schedule (`--region-end`) and left out of the refine pass (`--refine-regions` to keep them). Measured on a 5-region map: draft 127 s → 71 s, refine 236 s → 72 s, with no visible difference.
- Shape limits calibrated: coast H/V share < 22 % (a coast with no bias measures 17.8 %), longest straight coast < 7 units, and island circularity measured only for islands of 2 units² or more.
- Painter: regional prompts. The sketch writes one soft mask per biome family (`sketch/regions/`: rainforest, taiga, desert, ice, wetland) and the painter conditions each area on its own text (`ConditioningSetMask`), so a jungle is not averaged with the desert next to it (`--region-strength`, 0 to disable). `saturated green` left the common negative prompt (it fought dark jungle); a style may add its own `negative`.
- Painter: the guide no longer draws peaks (lineart turned them into rows of chevrons); mountains are guided by a second ControlNet pass in depth mode fed `sketch/depth.png` (`--depth-strength`, 0 to disable).
- Sketch: forests are drawn as a closed canopy (crown clusters, no cap, dark tone for tropical forest) and biome outlines are domain-warped, so neither polka dots nor straight biome edges reach the painter.
- Islands are drawn as small `land[]` polygons; `islands[]` discs are legacy (prompts no longer ask for them, `metrics` fails them).
- Analysis stages are reused only while their output is newer than their input, so editing or adding a document redoes the stale stages.
- Story size limit raised to 400,000 characters.

### Fixed
- Curved labels no longer get clipped when a river or range is shorter than its name.

## [0.1.0] — 2026-12-13

First public release.

### Added
- Five-stage pipeline: analyse (LLM) → sketch → paint (ComfyUI SDXL + ControlNet Union) → refine → compose (layered SVG/PNG).
- Staged analysis (digest → geography design → world.json) with validator, autofix and up to three repair rounds; finished stages are reused.
- Providers: Anthropic (prompt caching), OpenAI-compatible, Ollama, Claude Code CLI, manual paste-by-hand.
- Collision-aware label placement with layout statistics; legend translations (en, pt, es, fr, de, it) and per-world overrides.
- Studio browser UI with live job log, world.json editor with live validation, variant picker and deep links.
- One-command installer (uv → Python → comfy-cli → ComfyUI) with parallel resumable model downloads; `doctor` with HDD detection and ComfyUI Desktop reuse.
- ComfyUI kept warm between steps; all seeds queued at once.
- Examples `vesper` (hand-authored, Portuguese) and `ember-reach` (manual-provider run with every intermediate answer).
- Tests: geometry, validator, mock-LLM analysis loop, rendering thresholds, Studio security, golden-output snapshots. CI on Ubuntu and Windows.
