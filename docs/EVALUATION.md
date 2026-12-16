# Evaluation

How WorldMapBuilder is checked, what it achieves on the bundled examples, and where it still falls short. Every number below can be reproduced: `npm test`, `npm run eval`, and the GPU timings with `wmb art` / `wmb refine` on your machine.

## 1. Deterministic stages (`npm run eval`)

Measured with 0.3.1.

| Example | Aspect | Nations | Cities | Landmarks | Routes | Empty land | Derived borders | Errors | Warnings | Labels | Collision-free | Nation names wider than land | Validate | Sketch + hillshade | Compose |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ember-reach | 3:2 | 6 | 14 | 2 | 2 | 7 % | 9 | 0 | 6 | 38 | 100 % | 3 | 54 ms | 2373 ms | 259 ms |
| ember-reach-terrain | 16:9 | 6 | 18 | 10 | 10 | 0 % | 10 | 0 | 7 | 52 | 100 % | 1 | 462 ms | 3133 ms | 1554 ms |
| treasure-island | 3:2 | 0 | 0 | 29 | 9 | 0 % | 0 | 0 | 7 | 73 | 100 % | 0 | 116 ms | 2490 ms | 633 ms |
| vesper | 16:9 | 4 | 11 | 2 | 4 | 4 % | 5 | 0 | 5 | 32 | 100 % | 3 | 22 ms | 2261 ms | 145 ms |

- **Errors / warnings**: validator output. Most warnings now come from the shape metrics (next section). On ember-reach, the 2.6 % of unclaimed land is intentional: the story says the Reedmouth marsh "paid tribute to nobody". The second warning is the density check pointing at the empty northern steppe around (53,7). The story says nothing about that area, so it stays empty.
- **Empty land**: share of land farther than 9 units from any named feature (city, landmark, region, lake, volcano, pass, river, range or route). It measures how "empty" a map will read.
- **Collision-free**: share of labels placed without touching any symbol, label or map furniture placed before them. Both examples are now at 100 %: a crowded range name tries smaller sizes before colliding, and region names try tighter letter-spacing. Timings were measured on an HDD machine.
- **Nation names wider than land**: names whose box is not fully inside their territory (long names such as "Califado de Qasr-Ibar" on narrow land). They remain legible thanks to the halo, but a cartographer would curve them; see *Limitations*.

## 2. Shape metrics (`wmb metrics`, second table of `npm run eval`)

The checks above are about topology and labels. A product review of the first real map (a 140,000-character game bible) found that they all passed while the map still did not *look like a place*. The landmasses looked like jagged rectangles, the islands like discs, the rivers like rulers and the rainforest like polka dots. `src/analysis/shape.mjs` measures those defects so that a fix can be judged by a number:

| Metric | How it is measured | Limit |
|---|---|---|
| Island circularity | 4πA/P² of each island of 2 units² or more (smaller islets are round at any resolution); `islands[]` discs count as 1.0 | < 0.75 |
| Coast running H/V | share of coast length whose 2-unit chords are within ±8° of horizontal or vertical (edges on the map frame are not coast). A coast with no bias measures 17.8 % | < 22 % |
| Longest straight coast | longest run whose points stay within 0.25 units of a straight chord | < 7 units |
| River sinuosity | path length / straight distance, rivers ≥ 12 units | ≥ 1.3 |
| Rectangular biomes | biomes that fill ≥ 90 % of their bounding box with ≥ 80 % axis-aligned edges | 0 |
| Canopy cover | share of `tropical_forest` land covered by canopy marks in the sketch | ≥ 70 % |

Failed criteria are also reported as `check` warnings with the element and a hint, so the repair loop and the user see them. They never block a build.

Baseline before any fix (13/12/2026):

| World | Island circularity | Coast H/V | Longest straight coast | River sinuosity (min) | Rectangular biomes | Canopy cover |
|---|---|---|---|---|---|---|
| ember-reach | ✘ 1.00 | ✘ 21 % | ✘ 18.0 u | ✘ 1.01 | ✘ 2 | – |
| vesper | ✘ 1.00 | ✘ 21 % | ✘ 14.9 u | ✘ 1.00 | ✘ 6 | ✘ 22 % |
| O Mundo em 2215 (game bible, 3 documents) | ✘ 1.00 | ✘ 23 % | ✘ 12.9 u | ✘ 1.00 | ✘ 12 | ✘ 14 % |

Progress since the baseline:

| Change | Criterion | Before → after |
|---|---|---|
| Canopy texture: crown clusters on a jittered grid, no fixed cap, darker tone for tropical forest | Canopy cover | vesper 22 % → 76 %, game map 14 % → 78 % |
| Biome outlines domain-warped in the sketch | Rectangular biomes *as painted* | straight edges no longer reach the painter (the metric still measures `world.json`, so it keeps counting them) |

Every criterion of the review is now measurable. Schema coverage is measured as the story places missing from the map; a place the author decided to leave out (a sea beyond the frame) goes in `meta.offMap`, so the metric is green by decision and not by oversight, and `check` warns when such a place turns up on the map after all. Each place and nation of the digest is looked up by name in every named list of the world and of its terrain plan (`meta.coverage`, written by `wmb analyze`). It is `n/a` for a world without a digest. On the game world, it found a range that a hand-written terrain plan had left out, and a sea that the story names and no version of the map labels. Sea hazards are measured since `seaFeatures[]` exists: every reef, shoal, current or trench the terrain plan asks for must be drawn (each kind gets a legend row). Without a plan, drawn sea features pass, and a world with none is `n/a`: the map cannot know whether the story isolates a place. The isthmus and delta criteria are measured on worlds with a terrain plan: width ratio and inflections of an `isthmus`, channels and largest river island of a `delta`.

### Quality gate (`npm run quality`, checked by `npm test` in CI)

The examples do not meet the criteria yet. The gate makes sure they never get *worse*: `tests/quality-baseline.json` holds, per example, the validator's errors and warnings, labels that found no free spot, the number of shape criteria met and each shape value. `npm test` fails when any of them moves the wrong way beyond a small tolerance, or when a measured criterion stops being measurable. Improvements always pass; lock them in with `npm run quality -- --write` and say why in the PR.

`npm run quality -- path/to/world.json` (or `WMB_ACCEPTANCE_WORLD=path`) checks any world against the absolute limits above and exits 1 if one fails. That is how a private reference world, such as the game map of the review, can be tested locally without committing it.

### Composition QA (`wmb compose`, `final/qa.json`)

The shape metrics measure the world, not the map someone looks at. A second product review found a map that passed 7 of 8 criteria with more than a dozen visible defects: river names broken on their bends, the legend over a named sea, a name written twice, lines through nation names. `src/render/qa.mjs` measures the composed map from the label layout that `compose` records. Every check should be 0:

| Check | What counts |
|---|---|
| broken | text on a path that turns more than 22° between neighbouring glyphs or 70° under the whole name (`LABEL_BEND`) |
| duplicates | the same name written twice (case and accents ignored) |
| underFurniture | a label under the legend, compass or title |
| overlapping | a label on top of another label |
| crossed | a border, current or route through a nation, sea or region name (borders only on land) |
| routeEnds | a route end more than 0.3 units from the nearest city or landmark (ends at the map edge are exempt) |
| regionBiome | a region named for a biome ("forest", "desert", "steppe", "marsh"... in the legend languages) whose label sits on another one |
| invisible | a named lake the painting does not show as water, or whose shore is water (it reads as sea); needs the painting |

## 3. Analysis loop (mock LLM, `npm test`)

`tests/analysis.test.mjs` runs the full analysis against a local fake OpenAI-compatible server whose geometry answer is deliberately broken: a capital moved into the sea, a city placed 4 units offshore, a river whose mouth is moved inland. The test asserts that:

1. the stages are called in order (`digest → design → world`);
2. autofix moves the capital back onto land without asking the model;
3. the remaining errors trigger a **repair** round and the result validates with **0 errors**;
4. running `analyze` again makes **no new model calls** (every finished stage is reused).

## 4. End-to-end runs with a real painter

Both examples were run through the complete pipeline on an RTX 3060 Ti (8 GB) with the models on a SATA SSD, SDXL base 1.0 + ControlNet Union ProMax, 30 sampling steps:

| Step | vesper (16:9, 1664×936) | ember-reach (3:2, 1536×1024) |
|---|---|---|
| First variant (includes model load) | 83 s | 41 s (models already loaded) |
| Each further variant | 38 s | 39–40 s |
| Refine ×1.5 (2496×1408 / 2304×1536) | 77 s | 77 s |
| Compose + 3840 px PNG | ~4 s | ~4 s |

On a completely cold machine (ComfyUI not running, file cache empty) the first variant took 220 s; with the models on a spinning hard disk it took more than 10 minutes, which is why `setup` and `doctor` now detect HDDs.

**How the examples were analysed.** `vesper` was hand-authored as the reference world (it is also the few-shot example in the prompt). `ember-reach` was produced with the tool's **manual provider**: the prompts generated by `wmb analyze` were answered by Claude acting as the language model (the workflow in `skill/world-map-builder/SKILL.md`), and the answers are committed in `examples/ember-reach/` (`01-digest.json`, `02-geography.md`, `world.json`) so the reasoning can be inspected. The resulting world validated with 0 errors on the first check.

## 5. Fidelity checklist (ember-reach)

Every hard constraint the digest extracted from the story, and where the map satisfies it:

| Story statement | On the map |
|---|---|
| Storms come from the east; the east is green, the west dry | Rainforest east of the Cinder Teeth, semi-arid steppe in their lee |
| The Teeth run "down the eastern side of the continent" | Continuous N–S volcanic chain 9–13 units from the east coast |
| The Cinder Gate is the only road through the Teeth | Single pass symbol, the only gap in the chain |
| Brask is built into the pass, beneath Mount Kesh | City-state territory around the pass; volcano beside it |
| Harrowmere: sheltered bay where the Senn falls from the highlands | Capital in a bay at the mouth of a short, steep river |
| Gullhaven is further north on the same coast | East coast, north of Harrowmere |
| The Ulm runs from the northern hills to the southern marshes; Qarakum Ford is halfway | River from the northern hills to the Reedmouth delta; the capital sits at its midpoint |
| The strip between the Stone Hills and the Ulm's headwaters is claimed by both Hollin and Oruun | Hatched "Disputed Strip" exactly there |
| Kellgrim stands at the head of a long fjord | Capital at the head of a fjord on the north coast |
| Tessaly lies beyond the Reedmouth across the Amber Shallows; vassal of Vael | Southern island, hatched as protectorate, sea label between |

Creative liberties (marked *(proposal)* in the design): the western ocean and northern sea names, the minor rivers (Gull, Kell, Sallow), the Rime Fells, the salt lake Bitter Mere, and eight secondary towns, each with a stated reason.

## 6. Limitations

- **Label layout is greedy.** It is fast and predictable, but a crowded valley can still force a collision (vesper's range label). A simulated-annealing pass over the label set would fix the remaining cases.
- **Nation names are straight.** Long names on narrow territories overflow slightly; curving them along the territory's medial axis is the cartographic answer.
- **The painter occasionally adds artefacts** (a phantom islet, a river painted as a lake). Mitigation: several seeds per run and `wmb pick`. The vector layer is unaffected.
- **8 GB of VRAM is the floor** for SDXL + ControlNet at these sizes; smaller cards need `--lowvram` (via `comfy.extraArgs`) or a remote ComfyUI.
- **LLM geometry quality varies by model.** Strong models usually validate within one repair round; small local models may exhaust the three rounds. The best attempt is kept and the report says what is wrong.
