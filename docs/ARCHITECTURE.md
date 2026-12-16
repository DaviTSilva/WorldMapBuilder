# Architecture

WorldMapBuilder is a pipeline of five file-based stages. Each stage reads files and writes files inside `projects/<name>/`, so any stage can be re-run on its own, edited by hand, or replaced.

```mermaid
flowchart LR
    S[story .md / .docx / .html / .pdf] --> A
    subgraph A[1 · Analyse — language model]
        D[digest<br/>01-digest.json] --> G[geography design<br/>02-geography.md] --> W[geometry<br/>world.json]
        W --> V{validate}
        V -- errors --> F[autofix] --> R[repair prompt] --> W
    end
    V -- clean --> K
    subgraph K[2 · Sketch — deterministic]
        SK[sketch.png<br/>colour + hillshade]
        GU[guide.png<br/>line art]
        DP[depth.png<br/>height]
    end
    K --> P
    subgraph P[3-4 · Paint — ComfyUI]
        P1[SDXL img2img<br/>+ ControlNet Union] --> P2[N variants] --> P3[refine x1.5]
    end
    P --> C
    W --> C
    subgraph C[5 · Compose — deterministic]
        C1[layered SVG<br/>territories · borders · labels · legend]
    end
```

The single most important design decision is in that diagram: **`world.json` is the only source of truth**. The painting never contains text or borders; everything a reader must trust is vector, drawn later from the same geometry the painting was conditioned on. That is why the AI art can be swapped, re-rolled or restyled without ever breaking the map ([ADR 0001](adr/0001-world-json-single-source-of-truth.md)).

## Project folder

```
projects/<name>/
  story.md                  normalised plain-text story
  01-digest.json            1a  what the story states: nations, places, hard constraints, contradictions, gaps
  02-geography.md           1b  human-readable geography design (edit it, then --redo world)
  world.json                1c  map geometry (docs/WORLD_FORMAT.md)          <- single source of truth
  validation.txt            last validator report
  sketch/sketch.png|svg     2   colour layout with synthetic relief
  sketch/guide.png          2   white-on-black line art for ControlNet (lineart)
  sketch/depth.png          2   greyscale height for ControlNet (depth)
  sketch/regions/           2   one soft mask per biome family + regions.json (prompt for each)
  art/draft-s<seed>.png     3   painted variants
  art/refined.png           4   upscaled + detailed chosen variant
  final/map.svg|png         5   labelled map (+ map-overlay-only.svg)
  llm-log/  manual/         raw model answers · prompts for manual mode
  project.json              state: aspect, style, painted seeds, chosen seed, refined?
```

## Source layout

```
wmb.mjs                 entry point
src/
  cli.mjs               command table; heavy modules are imported lazily
  pipeline.mjs          buildMap() and selftest(): sequencing only
  core/                 no network, no knowledge of the stages
    schema.mjs          world.json contract, frame sizes, biome palette, schema text for the LLM
    geometry.mjs        pure 2-D geometry (point-in-polygon, roughening, border derivation...)
    contour.mjs         grid components, majority filter, marching squares, ring smoothing
    project.mjs         project folder + state
    config.mjs          defaults < wmb.config.json < environment
    story.mjs           .md/.txt/.html/.docx -> text (dependency-free zip reader); .pdf via pdf.mjs
    pdf.mjs             PDF text layer (pdf.js) -> paragraphs, chapter headings, no running heads
    biome-names.mjs     the biome a place name implies ("Grey Woods" -> forest), for terrain and QA
  analysis/             story -> world.json
    analyze.mjs         stage orchestration, resumable, validate/repair loop
    llm.mjs             provider abstraction (Anthropic, OpenAI-compatible, Ollama, claude CLI, manual), text + images
    validate.mjs        geometric + consistency checks, messages written for an LLM to act on
    autofix.mjs         deterministic repairs applied before asking the model
    shape.mjs           shape metrics: does world.json look like a place (wmb metrics)
    base-image.mjs      coastline traced from an image (wmb import-base)
    critique.mjs        vision critic of the painting + repair from its findings (wmb critique)
    coverage.mjs        is every place of the digest on the map (meta.coverage)
    extract.mjs         geographic excerpt of a long story, without a model (names, scores, budget)
    prompts/*.md        system, digest, design, world, terrain, repair, critique, critique-repair
  terrain/              terrain plan -> world.json geometry (wmb terrain, docs/design/terrain-first.md)
    plan.mjs            plan schema and validation (masses, ranges, rivers, typed features, climate)
    height.mjs          heightfield: warped distance fields + rotated fbm; ranges
    features.mjs        isthmus, peninsula, archipelago, bay, lake, volcanoes
    rivers.mjs          routing over the heightfield, meanders, deltas
    climate.mjs         temperature, winds, rain shadow -> biomes; regions get the biome their name says
    sea.mjs             reefs, shoals, currents, trenches -> seaFeatures[]
    generate.mjs        runs the steps, keeps nations, cities and labels
  render/               world.json (+ painting) -> images
    sketch.mjs          sketch + guide
    relief.mjs          height field + hillshade
    compose.mjs         final SVG assembly
    labels.mjs          label placement engine
    furniture.mjs       title, legend, compass
    qa.mjs              composition QA of the finished map
    svg.mjs  i18n.mjs   helpers, symbols, legend translations
    raster.mjs          resvg rasterisation + minimal PNG encoder
  paint/                ComfyUI
    workflows.mjs       draft and refine graphs (API format), built in code
    regions.mjs         biome-family masks + prompts for regional conditioning
    paint.mjs           queue variants, refine, choose
    comfy.mjs           HTTP client + server lifecycle (keep-alive)
    styles.mjs          styles/styles.json loader
  setup/                installation and diagnostics
    install.mjs         `wmb setup` (uv -> Python -> comfy-cli -> ComfyUI, parallel model download)
    doctor.mjs  detect.mjs  download.mjs  disk.mjs
  studio/               local web UI (node:http + one HTML file, SSE job logs)
```

Dependencies point one way: `core` depends on nothing; `analysis`, `render` and `paint` depend on `core`; `cli`, `pipeline`, `studio` and `setup` sit on top.

## 1. Analysis

A single prompt ("draw me a map of this story") fails in predictable ways: the model skips named places, contradicts the story, draws impossible rivers and puts cities in the sea. So the work is split into steps that each have one job, and the output is checked by code ([ADR 0002](adr/0002-staged-analysis-with-validator-in-the-loop.md)):

0. **Long stories** (over 120 000 characters, up to sagas of dozens of volumes) are read through a **geographic excerpt** (`analysis/extract.mjs`, no model): a scan finds the capitalised names that stand next to terrain words, directions or prepositions of place, scores every passage by its geography words, and keeps, within a budget that grows with the work (110 000 to 300 000 characters), the best passage for every place-like name and then the best of the rest, in reading order with chapter marks. Short documents and world descriptions (a bible, an atlas) go in whole. The excerpt (`00-excerpt.md`, editable) replaces the story in every stage and the digest prompt gets the list of names found, so a 10-million-character saga costs about as much as one novel. `--full-story` turns it off.
1. **Digest** → `01-digest.json`. Pure extraction: nations and their relations, every named place with a short quote as evidence, *testable* constraints ("A reached B by land through a jungle"), contradictions and **gaps** the map will have to invent. Nothing is invented here.
2. **Geography design** → `02-geography.md`. The model reasons in the order causality runs: framing (latitude, winds) → tectonics → landmass outlines → climate and biomes (rain shadow) → water → resources → nations and *why* each border runs where it does → cities and *why* each one is there → narrative reading (chokepoints, invasion routes). Inventions are marked *(proposal)*. It is Markdown on purpose: a human can read it, argue with it and edit it.
3. **Geometry** → `world.json`. The model writes a **terrain plan**: masses as spines with widths, ranges, rivers by source, typed features (isthmus, delta, reef belt, current...) and climate. It also writes the political layer: nations, cities, routes and labels. The code draws land, rivers, biomes and sea features from the plan (`src/terrain/`, [design](design/terrain-first.md)). Models are good at deciding *where* a delta goes and bad at drawing it as numbers. With `--no-terrain`, the model draws the land itself, as before.
4. **Validate → autofix → repair.** When the world has a terrain plan, the repair round gets it without the generated geometry and fixes the plan, never the drawn coast. `validate.mjs` finds concrete problems (self-crossing polygons, sampled land coverage and overlap per nation, cities in the sea or outside their nation, rivers ending inland...). `autofix.mjs` repairs the mechanical ones in code (snapping near-identical vertices, pulling a port 2 units offshore back onto land, joining a route end to the city or landmark it stops short of). What remains goes back to the model *as a list of precise errors*; up to 3 rounds; the best attempt is kept.

Details that matter:

- **Isotropic coordinates** (x 0–100, y 0–H in the same unit) so the model never corrects for aspect ratio.
- **Prompt caching**: the story is sent as an identical first block in every stage and marked for caching (Anthropic), so stages 2 and 3 do not pay for it again.
- **Resumable**: each stage's output is a file; re-running reuses finished stages (`--redo design` re-runs from that stage on).
- **Providers are interchangeable**, including `manual`, which turns each call into a prompt file and waits for an answer file — the tool works with no API key at all ([ADR 0005](adr/0005-provider-abstraction-with-manual-fallback.md)).

## 2. Sketch

An image model paints what it is given, so the quality of the input decides the quality of the art ([ADR 0003](adr/0003-conditioning-the-painter.md)).

- **Information layer.** The painting is a raster at the painter's resolution, and models blur small things. So `compose` draws the map's information again as vectors over it (`symbols.mjs`, `mapSymbolsLayer`): rivers and lakes, illustrated mountains and trees, ground marks, the ink coastline, a sea band that reopens narrow inlets, and optional mist and dark rock per range. The painting gives texture and colour only (the sketch and guide leave the symbols out), and the vectors keep every range, river and coast exact and sharp at any zoom. Layer order, bottom to top: sea band and coastal echo lines, biome wash, ink coastline (opened at river mouths), rivers and lakes clipped to the land, ground marks, mist, escarpments, then mountains and trees, so a symbol at the shore is drawn over the coast. Labels are drawn in two passes, halos first, then the rivers again over the halos, then the letters, so a river never fades under a name.
- Coastlines are the design's polygons roughened by seeded midpoint displacement (edges on the frame stay straight), so the *same* coast is reproduced exactly at compose time for clipping.
- Biomes are flat colours blurred at the edges and clipped to land; forests and tundra get a light stipple. (Dune and wave textures were tried and removed: the painter read them as ridges and handwriting.)
- Ranges become rows of lit/shaded peaks along the crest.
- **Synthetic relief**: a height field from ranges, hills, volcanoes and value noise is hill-shaded from the north-west and multiplied into the sketch. This single step turns a flat, plastic result into painted shaded relief.
- **guide.png**: coast, rivers and lakes as white lines on black, fed to ControlNet in lineart mode. (A Canny edge map of the coloured sketch picks up texture noise instead.) The map symbols (`render/symbols.mjs`: illustrated mountains with ridge lines and hachures, tree crowns and conifers) are drawn here as ink lines too, so the painter restyles them but cannot erase a small range or dissolve a forest into haze. A first version drew bare Λ outlines, which lineart turned into rows of chevrons; full mountain drawings read as mountains.
- **depth.png**: the height field as greyscale (sea black, crests white), fed to a second ControlNet pass in depth mode. It says *where* the land is high and how it falls into foothills, without dictating how to draw it.
- **regions/**: one blurred white-on-black mask per biome family that has its own prompt (`src/paint/regions.mjs`: rainforest, taiga, desert, ice, wetland; families under 1 % of the map are skipped) and `regions.json` with the text for each.

## 3–4. Paint and refine

- SDXL img2img from the sketch (denoise 0.58–0.72 depending on the style) with **ControlNet Union ProMax in lineart mode** fed the guide (strength ~0.8 until 85–95 % of the steps), then the same model **in depth mode** fed the height map (strength 0.5, released at 60 % of the steps; `--depth-strength 0` turns it off). Before ControlNet, each region's text is encoded, masked with `ConditioningSetMask` (strength 1.5: at 0.8 the effect was barely visible in A/B) and combined with the style prompt, so the painter gets "dense dark canopy" over the jungle and "dunes" over the desert instead of one averaged prompt (`--region-strength 0` turns it off). Each region costs one more model pass per step, so the regional prompts are released at 60 % of the schedule (`--region-end`): on a 5-region map that is 71 s per draft instead of 127 s (42 s without regions), with no visible difference. The refine pass leaves them out (236 s against 72 s, nothing visible gained); `--refine-regions` puts them back. Low denoise keeps the biome colours and the relief lighting; ControlNet keeps every coastline and range in place.
- Style prompts describe *"an imaginary continent seen from above, empty open sea, no writing"* and avoid the words *map / atlas / cartography*, which make SDXL scribble pseudo-text and sprinkle mountains everywhere.
- All seeds are queued at once; ComfyUI runs them back to back, reusing loaded models and cached encodings.
- Refine: lanczos ×1.5, tiled VAE, denoise 0.36 with the same guide — more detail, same composition, within 8 GB of VRAM.

## 5. Compose

Pure string generation, no browser (resvg rasterises the PNG):

- **Territories** tinted at 18 % and hatched by status (protectorate, colony, disputed), clipped to land.
- **Borders derived** from the shared edges of neighbouring nation polygons and chained into polylines — never drawn separately, so they cannot disagree with the territories.
- **Label placement** (`labels.mjs`): a greedy, priority-ordered layout over a registry of reserved boxes. Furniture goes first, each piece at the candidate spot (corners, edge middles for the legend) that covers the least, priced by what is under it: named seas, cities and landmarks, sea features, named rivers and ranges, land. Then point symbols; city names (4 candidate sides, capitals first); names along ranges and rivers (curved `textPath` on a smoothed copy of the stretch, turned upright, rejected when it still bends past `LABEL_BEND`, a straight parallel label beside a tight meander, smaller sizes before a collision); lakes; seas (nudged within open water, clear of currents and sea lanes, never under furniture); nation names (hundreds of candidates ranked by clearance from borders and coast, sized to the available run of land, wrapped to two lines when that is larger; city-states are named by their city alone); regions. A name is written once (an area or place keeps it over a line feature). Labels that could not be placed without a collision are counted (`stats.forced`), and every label's boxes and line are recorded for the **composition QA** (`qa.mjs`, printed by `wmb compose` and written to `final/qa.json`), so layout quality is measurable — see [EVALUATION.md](EVALUATION.md).
- Curved text is emitted in a ×10 coordinate space inside `scale(0.1)`: resvg mis-spaces glyphs on paths at tiny font sizes.
- Output is layered (`#art`, `#territories`, `#borders`, `#geography-labels`, `#nation-labels`, `#cities`, `#legend`, `#compass`, `#title`) for Inkscape, Illustrator or Figma.

## Performance

Measured on an RTX 3060 Ti 8 GB with models on a SATA SSD (details in [EVALUATION.md](EVALUATION.md)):

| What | Time |
|---|---|
| All CPU stages (validate, sketch with hillshade, compose) | ~1.5 s |
| First variant on a cold ComfyUI (model load) | 80–220 s |
| Each further variant, warm | ~38 s |
| Refine ×1.5 | ~77 s |

Changes that got there:

- **Keep-alive ComfyUI** (`comfy.keepAlive`): an auto-started server survives between commands, so only the first step loads the 9 GB of models; `wmb comfy stop` ends it, and only a server WorldMapBuilder started is ever stopped ([ADR 0006](adr/0006-local-comfyui-managed-by-the-tool.md)).
- **Batch queueing** of all seeds.
- **SSD detection**: ComfyUI memory-maps weights; from a spinning disk the first painting took more than 10 minutes. `setup` and `doctor` now warn.
- **Downloader** on `node:https` with 6 range connections and resume: ~18 MB/s against ~1 MB/s for `fetch` on the same network; the installer runs its child processes asynchronously so the downloads keep flowing while pip works.
- **Relief field** with per-range bounding-box rejection (557 → 250 ms); PNG encoding with zlib's native CRC32.

## Testing

`npm test` runs offline in a few seconds:

- **Unit**: geometry (point-in-polygon, roughening, border derivation...), validator, autofix, JSON extraction.
- **Integration**: the full analysis loop against a **mock OpenAI-compatible server** whose first answer is deliberately broken, proving that autofix and the repair loop converge and that finished stages are not re-run; sketch → compose on the example world; the Studio API, including path-traversal attempts.
- **Golden output**: SHA-256 of the example's sketch, guide, height field and overlay SVG. Every refactor of this repository was checked against them byte for byte; an intentional visual change refreshes them with `UPDATE_SNAPSHOTS=1 npm test`.
- **Layout quality**: at least 90 % of the example's labels must be placed without collisions.
- `wmb selftest` exercises the real GPU path on a user's machine.

## Extending

- New art style: an entry in `styles/styles.json` (prompt, denoise/strength, label colours). It appears in the CLI and Studio.
- Other models: set `comfy.checkpoint` / `comfy.controlnet` (any SDXL checkpoint + a Union ControlNet). Other architectures (Flux, Qwen-Image...) need a new graph in `src/paint/workflows.mjs`.
- Other map types (city, region, star system): stages communicate through files; a different `world.json` producer and sketch renderer slot in.
