# WorldMapBuilder

**Drop in a story. Get a map.**

[![CI](https://github.com/DaviTSilva/WorldMapBuilder/actions/workflows/ci.yml/badge.svg)](https://github.com/DaviTSilva/WorldMapBuilder/actions/workflows/ci.yml)
![Node ≥20.16](https://img.shields.io/badge/node-%E2%89%A520.16-339933)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)

WorldMapBuilder reads any text that describes a world (a game bible, a novel chapter, RPG notes) and turns it into a finished fantasy map. A language model works out the politics and the physical geography. The tool then paints the land with a local Stable Diffusion model and draws borders, cities, rivers, labels, a legend and a compass on top as an editable, layered **SVG**.

![Treasure Island: a map generated from Stevenson's whole novel](docs/images/hero-treasure-island.jpg)

<sub>*Treasure Island*, mapped from [the whole novel](examples/treasure-island/) (Stevenson, 1883, public domain). Claude read the book through the Claude Code CLI and wrote the geography. The island, its rivers and its woods were drawn from that plan by code. The painting and every name, route and symbol are this tool's. The few hand edits are listed in the [example's README](examples/treasure-island/README.md).</sub>

---

## New in 0.3: a whole novel, a readable map

**A whole novel.** Earlier releases mapped short world descriptions. *Treasure Island* is a 372 000-character novel. Most of it is dialogue and adventure, not geography. `analyze` no longer sends the whole book to every stage. A scan with no model picks the passages that say where things are, and the model reads only those:

- the excerpt is **28 %** of the text and keeps **35 of the 36** place-like names;
- a saga of several million characters is excerpted in under a second.

**A readable map.** The final map was rebuilt so it can be read at full size:

- **Painting and vectors split the work.** The painting gives texture and colour only. Rivers, lakes, mountains, trees and the coast are crisp vectors drawn over it.
- **Labels never overlap.** A name with no free side moves to the nearest free spot and gets a leader line. A name that fits nowhere is left out and reported.
- **Composition QA.** Every `compose` measures what a reader would see wrong.

![First run (left) and the 0.3 release (right) of the same story](docs/images/treasure-island-first-vs-final.jpg)

<sub>Left: the first run, before this release's fixes. Right: the release. The first run had several problems, each now fixed in the tool:
- it invented a placeholder state, "Treasure Island (unclaimed)", hatched as disputed;
- it drew six dashed sea lanes;
- names were crossed by lines;
- it showed "Woods" on desert.</sub>

The composition QA on the same story:

| Composition QA | First run | 0.3 |
|---|---|---|
| Issues in all | 18 | **2** |
| Lines through sea, region or nation names | 8 | 1 |
| Route ends away from their place | 6 | **0** |
| Region names outside the biome they name ("Woods" on desert) | 3 | **0** |

On the 0.2 Ember Reach terrain example, the labels placed with a collision dropped from 17 to 1.

![Full-resolution detail: Captain Kidd's Anchorage, the stockade and Skeleton Island](docs/images/detail-treasure-island.jpg)

<sub>Full-resolution crop. The anchorage's name sits in the anchorage, the shoal is named beside its stipple, and Skeleton Island's hill is drawn and named. The stockade, the White Rock and the jolly-boat are marked where the book puts them.</sub>

What the test of a real book changed in the tool:

- **No invented states.** A map where nobody rules the land draws no nation, and its islands are named on the island.
- **Woods grow where the story says.** The climate model put the island in the desert belt. A region named for what grows there now gets that biome.
- **Fewer, cleaner lines.** The prompts allow 3-4 sea lanes. Routes stay clear of the title and legend. Rivers are faint under names. Route ends reach their place or the map edge.
- **Hills are kept.** A hill the coast generator left at sea is moved onto land and drawn as a named peak.

**How we got here.** [docs/EVOLUTION.md](docs/EVOLUTION.md) covers every version: what changed, what got in the way, the limits we hit and how we worked around them, and the bugs found by testing on real maps.

## In 0.2: terrain first

The language model no longer draws coastlines. It writes a **terrain plan** (land masses, mountain ranges, rivers, features such as isthmuses, deltas and reefs, and the climate), and deterministic code draws the land from it: a heightmap whose level curve is the coast, rivers routed downhill with meanders and deltas, a drainage network, and biomes from latitude, winds, rain shadows and ocean currents.

![The same story, analysed by Claude and drawn from a terrain plan: sketch (left) and painting (right)](docs/images/terrain-ember-reach-sketch-paint.jpg)

<sub>The Ember Reach story again, this time analysed end to end by a real model (Claude, through the Claude Code CLI, no API key) into a terrain plan. Left: the sketch drawn from the plan. Right: the painting. The full run is kept in [`examples/ember-reach-terrain/`](examples/ember-reach-terrain/).</sub>

![Painted terrain of the Ember Reach, version 0.2](docs/images/terrain-ember-reach-painted.jpg)

Measured on the same story with `wmb metrics` (shape criteria from the [evaluation](docs/EVALUATION.md)):

| Criterion | 0.1 (model draws polygons) | 0.2 (terrain plan) | Limit |
|---|---|---|---|
| Island circularity (max) | 1.00 | 0.83 | < 0.75 |
| Longest straight stretch of coast | 18 u | **6.4 u** | < 7 u |
| River sinuosity (min) | 1.01 | 1.26 | ≥ 1.3 |
| Rectangular biomes | 2 | **0** | 0 |
| Delta channels / largest river island | – | **5 / 13.4 u²** | ≥ 4 / ≥ 6 u² |

The painter changed too: a closed forest canopy in the sketch, a depth ControlNet for relief instead of drawn peaks, and regional prompts per biome family (released at 60 % of the schedule, so they cost about 30 s per variant). A vision critic (`wmb critique`) reviews the painted map.

## Why it is interesting

Asking an image model for "a fantasy map of my world" fails in predictable ways: the coastline changes every time, the text is gibberish, and nothing guarantees that the capital is on the river the story says it is on. WorldMapBuilder treats the problem as **structured generation plus deterministic rendering**:

- **The language model writes data, not pictures.** It produces `world.json`: polygons, chains of peaks, river paths and cities, with a reason for each. A **validator** checks the geometry (cities on land, rivers ending at the sea, neighbouring nations sharing exact vertices). An **autofix** pass repairs small slips, and the remaining errors go back to the model as concrete repair instructions.
- **The image model is fenced in.** The geometry is rendered as a shaded-relief sketch and a line-art guide. **SDXL + ControlNet** paints *over* that guide, so the painting keeps the coastline and mountain chains of the data.
- **Everything readers must trust is vector.** Borders, names and symbols are never painted. They are drawn afterwards from the same `world.json`, with a collision-aware label placer, so the art can be re-rolled or restyled without breaking the map.

![The Ember Reach: a map generated from a two-page story](docs/images/hero-ember-reach.jpg)

<sub>*The Ember Reach* (0.1), generated from [a two-page story](examples/ember-reach/story.md). Every nation, city, river and border comes from the text, or is flagged in the [design document](examples/ember-reach/02-geography.md) as a proposal with a reason.</sub>

![Pipeline: sketch, guide, paint, refine, compose](docs/images/pipeline-ember-reach.jpg)

## Results

| | ember-reach | vesper |
|---|---|---|
| Story → validated world | 0 errors, 1 intentional warning | 0 errors |
| Labels placed / collision-free | 35 / **100 %** | 28 / **93 %** |
| Sketch + hillshade (CPU) | 1.6 s | 1.4 s |
| Compose SVG | < 0.1 s | < 0.1 s |
| Paint one variant (RTX 3060 Ti, warm) | ~40 s | ~38 s |
| Refine ×1.5 | 77 s | 77 s |

These numbers come from `npm run eval`, which CI reruns on every push, and from real GPU runs. The method, a story-fidelity checklist and the known limitations are in **[docs/EVALUATION.md](docs/EVALUATION.md)**.

<table>
<tr>
<td width="50%"><img src="docs/images/detail-ember-reach.jpg" alt="Label placement detail at full resolution"><br><sub>Full-resolution crop: the city-state of Brask in its pass beneath a volcano, with the Gate Road, river, range and sea labels placed around one another.</sub></td>
<td width="50%"><img src="docs/images/hero-vesper.jpg" alt="Vesper example map, Portuguese labels"><br><sub><i>Vesper</i>: a 16:9 map in Portuguese, built from the reference example. Legend and labels follow the world's language.</sub></td>
</tr>
</table>

## Quick start

**Requirements:** Node.js 20+, Git, ~25 GB of free disk, and an NVIDIA GPU with ≥ 8 GB of VRAM. You can also point `COMFY_URL` at a remote ComfyUI. Without a GPU, every stage except painting still works and the map uses the shaded-relief sketch as its art.

```bash
git clone https://github.com/DaviTSilva/WorldMapBuilder.git
cd WorldMapBuilder
./setup.sh                    # Windows: double-click setup.cmd
node wmb.mjs doctor           # checks every dependency and tells you how to fix what is missing
node wmb.mjs studio           # browser UI at http://127.0.0.1:8787
```

`setup` installs uv → Python 3.12 → comfy-cli → ComfyUI with the right PyTorch for your GPU. While that installs, it downloads the two models (9.4 GB) in parallel. On a ~150 Mbit/s connection it takes 12–15 minutes, and you can rerun it if it is interrupted. If you already have ComfyUI or ComfyUI Desktop, `doctor --write` detects and reuses it.

**Language model:** use whichever you have, as long as it is one of these:

| You have | Set |
|---|---|
| Anthropic API key | `ANTHROPIC_API_KEY` |
| OpenAI, OpenRouter, Gemini (compatible API) or LM Studio | `OPENAI_API_KEY`, `WMB_LLM_MODEL`, optionally `WMB_LLM_BASE_URL` |
| Ollama (fully local) | `WMB_LLM_PROVIDER=ollama WMB_LLM_MODEL=qwen2.5:32b` |
| Claude Code | nothing: it is detected and used as `claude -p` |
| Only a chat app | **manual mode**: the tool writes the prompts, and you paste the answers back |

The **[User guide](docs/USER_GUIDE.md)** walks through a full run with screenshots. **[docs/SETUP.md](docs/SETUP.md)** covers offline, cloud and manual installs and troubleshooting.

## Using it

**Studio (browser UI).** Drop a story and press *Build everything*. You can then review and edit each stage: the story, the geography design, `world.json`, the sketch, the painted variants and the final map.

![Studio: final map tab](docs/images/studio-final.jpg)

**Command line.** Each step can be rerun on its own, and its output is a file you can edit:

```bash
node wmb.mjs build my-world.md --style dark-fantasy        # everything in one command
node wmb.mjs new my-world bible.md plot.md lore/ --aspect 16:9   # many files or folders
node wmb.mjs new my-book my-novel.pdf --aspect 3:2              # .md .txt .docx .html .pdf
node wmb.mjs add my-world new-chapter.md                   # later: analysis is redone
node wmb.mjs import-base my-world approved.png              # optional: coast from an image you like
node wmb.mjs analyze my-world                              # story → terrain plan + world.json (validated)
node wmb.mjs terrain my-world                              # redraw land, rivers and biomes after editing the plan
node wmb.mjs metrics my-world                              # shape metrics: coast, islands, rivers, biomes, forest
node wmb.mjs sketch  my-world
node wmb.mjs art     my-world --seeds 1,2,3,4              # several painted variants
node wmb.mjs pick    my-world 3
node wmb.mjs refine  my-world
node wmb.mjs compose my-world --width 4800                 # final/map.svg + map.png
node wmb.mjs critique my-world                             # a vision model reviews the painting
```

**Output.** You get `map.svg` with named layers (art, territories, borders, labels, cities, legend) that opens in Inkscape, Illustrator or Figma, plus `map.png` and `map-overlay-only.svg`, which has the borders and labels without the painting.

There are five built-in styles (`fantasy-parchment`, `dark-fantasy`, `classic-atlas`, `watercolor`, `ink-sepia`), and you can add your own in [`styles/styles.json`](styles/styles.json).

## Architecture

```mermaid
flowchart LR
    S[story] --> A[Analyse<br/>LLM, 3 stages] --> W[(world.json)]
    W --> V{validate} -- errors --> F[autofix + repair prompt] --> W
    A --> T[Terrain plan] --> G[Terrain<br/>heightmap, rivers, climate] --> W
    V -- clean --> K[Sketch + guide<br/>deterministic]
    K --> P[Paint<br/>SDXL + ControlNet] --> R[Refine]
    R --> C[Compose<br/>vector overlay]
    W --> C --> O[map.svg / map.png]
```

- **A file-based pipeline.** Every stage reads and writes files in `projects/<name>/`. Finished stages are reused, so you can rerun, edit or replace any one stage without paying for the others again, LLM calls included.
- **A small footprint.** It is plain Node ESM with **two runtime dependencies**: `@resvg/resvg-js` for SVG→PNG and `pdfjs-dist` to read PDF stories. The HTTP server, PNG encoder, relief generator, geometry and label layout are about 5,000 lines of readable code.
- **Interchangeable providers.** Anthropic (with prompt caching), OpenAI-compatible APIs, Ollama, Claude Code and a manual paste-by-hand mode all sit behind one `ask()` function.
- **Operations are part of the product.** The installer, `doctor`, HDD detection and a ComfyUI that is started on demand and kept warm (which cut the first-variant time from 220 s to 40 s) come from real failures documented in [SETUP.md](docs/SETUP.md#troubleshooting).

Read more:

- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**: the stages, source layout, performance work, and how to extend it.
- **[Architecture Decision Records](docs/adr/README.md)**: why `world.json` is the single source of truth, why the analysis is staged with the validator in the loop, how the painter is conditioned, why Node has so few dependencies (and why PDF is the exception), the provider abstraction, and why ComfyUI is managed locally.
- **[docs/WORLD_FORMAT.md](docs/WORLD_FORMAT.md)**: the `world.json` contract.

## Quality

```bash
npm run check     # eslint + prettier --check + node --test
npm run eval      # metrics table for the bundled examples
```

- **156 offline tests** cover geometry, the validator and autofix, and the full analysis loop against a **mock LLM server** whose answer is deliberately broken. The test checks that autofix, repair and resume all happen as designed, with no new model calls on resume. Other tests cover rendering, label quality thresholds, i18n and Studio path traversal.
- **Golden-output snapshots** (SHA-256) of the sketch, guide, heightfield and overlay catch any unintended change in rendering. `UPDATE_SNAPSHOTS=1` refreshes them and writes a diff for review.
- **CI** runs lint, format and tests on Ubuntu and Windows with Node 20 and 22, and posts the eval table to the job summary.

## Limitations and roadmap

- **Label layout is greedy.** Names never overlap, but on a crowded spot a name may still cross a line or be left out. The QA reports each case. On the Treasure Island example, a trail crosses "The Marsh" and one trail's name is left out.
- **The world stage varies between runs.** In four runs of the world stage on *Treasure Island*, two drew a bad island: one cut by the frame, one with Skeleton Island joined to the main island. Re-running the stage (`analyze --redo world`) and keeping the best run works around it.
- **Coverage matches names strictly.** A story place shown under a longer name ("stockade" as "Stockade & log-house") is still listed as missing.
- Nation names are set straight. Curving them along the territory's medial axis would fix the four that overflow narrow land.
- The painter sometimes invents an islet or turns a river into a lake. Painting several seeds and picking one mitigates this, and the vector layer is never affected.
- The quality of the analysis depends on the model. In the 0.2 Ember Reach run, Claude needed three repair rounds to reach zero errors, and the coverage check still lists three story places that are not on the map. Small local models may need hand fixes in `world.json`.
- **Next:** hand-drawn icons and themed symbol packs (users can bring their own), then new visual styles, one or two per release. See [What comes next](docs/EVOLUTION.md#what-comes-next).

## How this project was built

I designed and directed this project and developed it with **Claude Code** as a pair-programmer. AI-assisted engineering is part of what the project demonstrates. The decisions, trade-offs and verification are mine and are written down: the ADRs record the reasoning, the tests and snapshots pin behaviour, and the numbers in [EVALUATION.md](docs/EVALUATION.md) come from real runs. [EVOLUTION.md](docs/EVOLUTION.md) tells, version by version, what changed, what got in the way and how it was solved. [`examples/ember-reach/`](examples/ember-reach/) keeps every intermediate answer of an analysis run so the model's reasoning can be inspected.

## Credits and licences

The code is MIT-licensed. The models are **not** redistributed: setup downloads them from Hugging Face under their own licences, *Stable Diffusion XL base 1.0* (CreativeML Open RAIL++-M) and *ControlNet-Union-SDXL 1.0 ProMax* by xinsir (Apache-2.0). ComfyUI (GPL-3.0) is installed as a separate program. The maps you generate are yours, but check the model licences for commercial terms.

*Leia em [português](README.pt-BR.md).*
