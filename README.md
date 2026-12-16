# WorldMapBuilder

**Drop in a story. Get a map.**

[![CI](https://github.com/DaviTSilva/WorldMapBuilder/actions/workflows/ci.yml/badge.svg)](https://github.com/DaviTSilva/WorldMapBuilder/actions/workflows/ci.yml)
![Node ≥20.16](https://img.shields.io/badge/node-%E2%89%A520.16-339933)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)

WorldMapBuilder reads any text that describes a world (a game bible, a novel, RPG notes) and turns it into a finished fantasy map. A language model works out the politics and the physical geography. The tool then paints the land with a local Stable Diffusion model and draws borders, cities, rivers, labels, a legend and a compass on top as an editable, layered **SVG**.

![Treasure Island: a map generated from Stevenson's whole novel](docs/images/hero-treasure-island.jpg)

<sub>*Treasure Island*, mapped from [the whole novel](examples/treasure-island/) (Stevenson, 1883, public domain) with version 0.3.1. Claude read the book through the Claude Code CLI and wrote the geography. The island, its rivers and its woods were drawn from that plan by code. The painting and every name, route and symbol are this tool's. The few hand edits are listed in the [example's README](examples/treasure-island/README.md).</sub>

---

## How it works

Asking an image model for "a fantasy map of my world" fails in predictable ways: the coastline changes every time, the text is gibberish, and nothing guarantees that the capital is on the river the story says it is on. WorldMapBuilder treats the problem as **structured generation plus deterministic rendering**:

- **The language model writes data, not pictures.** It reads the story, reasons out a geography design in prose, and writes a **terrain plan** (land masses, ranges, rivers, lakes, valleys, climate) plus `world.json` (nations, cities, routes, landmarks, regions), with a reason for each. A **validator** checks the result against the geometry and against the story (cities on land, rivers ending at the sea, a town the story puts in a valley actually in one). An **autofix** pass repairs small slips, and the remaining errors go back to the model as concrete repair instructions.
- **Code draws the land.** A heightmap whose level curve is the coast, rivers routed downhill with meanders and deltas, and biomes from latitude, winds, rain shadows and ocean currents. The model never draws a coastline.
- **The image model is fenced in.** The land is rendered as a shaded-relief sketch and a line-art guide, and **SDXL + ControlNet** paints texture and colour *over* it, so the painting keeps the coast and relief of the data.
- **Everything readers must trust is vector.** Coast, rivers, mountains, trees, borders, names and symbols are drawn from the same `world.json` on top of the painting, with a label placer that never lets text overlap, so the art can be re-rolled or restyled without breaking the map.
- **Long books fit.** A scan with no model picks the passages that say where things are, so a 372 000-character novel or a saga of millions of characters is read in one excerpt.

![Pipeline: sketch, guide, painting, final map](docs/images/pipeline-ember-reach.jpg)

<sub>From left to right: the shaded-relief sketch drawn from the terrain plan, the ControlNet guide, the painting, and the final map. *The Ember Reach*, from [a two-page story](examples/ember-reach-terrain/story.md).</sub>

![The Ember Reach: a map generated from a two-page story](docs/images/hero-ember-reach.jpg)

<sub>*The Ember Reach* (0.3.1). Every nation, city, river and border comes from the text, or is flagged in the [design document](examples/ember-reach-terrain/02-geography.md) as a proposal with a reason.</sub>

## Results

| | treasure-island | ember-reach-terrain | vesper |
|---|---|---|---|
| Source | a 372 000-character novel | a two-page story | a hand-written `world.json` |
| Story → validated world | 0 errors | 0 errors | 0 errors |
| Labels placed / collision-free | 73 / **100 %** | 52 / **100 %** | 32 / **100 %** |
| Composition QA issues | 2 | 7 | 5 |
| Sketch + hillshade (CPU) | 2.5 s | 3.1 s | 2.3 s |
| Compose SVG | 0.6 s | 1.6 s | 0.1 s |
| Paint one variant (RTX 3060 Ti, warm) | ~40 s | ~40 s | ~40 s |

These numbers come from `npm run eval`, which CI reruns on every push, from the composition QA that every `compose` runs, and from real GPU runs. The method, a story-fidelity checklist and the known limitations are in **[docs/EVALUATION.md](docs/EVALUATION.md)**.

<table>
<tr>
<td width="50%"><img src="docs/images/detail-treasure-island.jpg" alt="Full-resolution detail: Captain Kidd's Anchorage and Skeleton Island"><br><sub>Full-resolution crop of <i>Treasure Island</i>: the anchorage's name sits in the anchorage, the shoal is named beside its stipple, and the stockade, the White Rock and Skeleton Island's hill are where the book puts them.</sub></td>
<td width="50%"><img src="docs/images/detail-ember-reach.jpg" alt="Label placement detail at full resolution"><br><sub>Full-resolution crop of <i>The Ember Reach</i>: the city-state of Brask in its pass under Mount Kesh, with the road, mine, waterfall and river names placed around one another.</sub></td>
</tr>
</table>

![Vesper example map, Portuguese labels](docs/images/hero-vesper.jpg)

<sub>*Vesper*: a 16:9 map in Portuguese, rendered from a hand-written `world.json`. Legend and labels follow the world's language.</sub>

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

- **171 offline tests** cover geometry, the validator and autofix, and the full analysis loop against a **mock LLM server** whose answer is deliberately broken. The test checks that autofix, repair and resume all happen as designed, with no new model calls on resume. Other tests cover rendering, label quality thresholds, i18n and Studio path traversal.
- **Golden-output snapshots** (SHA-256) of the sketch, guide, heightfield and overlay catch any unintended change in rendering. `UPDATE_SNAPSHOTS=1` refreshes them and writes a diff for review.
- **CI** runs lint, format and tests on Ubuntu and Windows with Node 20 and 22, and posts the eval table to the job summary.

## Limitations and roadmap

- **Label layout is greedy.** Names never overlap, but on a crowded spot a name may still cross a line or be left out. The QA reports each case. On the Treasure Island example, one trail's name is left out.
- **The world stage varies between runs.** In four runs of the world stage on *Treasure Island*, two drew a bad island: one cut by the frame, one with Skeleton Island joined to the main island. Re-running the stage (`analyze --redo world`) and keeping the best run works around it.
- **Coverage matches names strictly.** A story place shown under a longer name ("stockade" as "Stockade & log-house") is still listed as missing.
- Nation names are set straight. Curving them along the territory's medial axis would fix the four that overflow narrow land.
- The painter sometimes invents an islet or turns a river into a lake. Painting several seeds and picking one mitigates this, and the vector layer is never affected.
- The quality of the analysis depends on the model. In the 0.2 Ember Reach run, Claude needed three repair rounds to reach zero errors, and the coverage check still lists three story places that are not on the map. Small local models may need hand fixes in `world.json`.
- **The older mode where the model draws the coast** (`analyze --no-terrain`) gives rectangular land. 0.3.2 will fix it.
- **Next:** 0.3.2 for that mode, then 0.4 with better-looking, more varied symbols and themed packs (users can bring their own), then new visual styles, one or two per release. See [What comes next](docs/EVOLUTION.md#what-comes-next).

## Releases

What each version changed, with before-and-after maps and the trade-offs, is in the **[release notes](docs/EVOLUTION.md)**. The line-by-line list is in the [CHANGELOG](CHANGELOG.md).

- **[0.3.1](docs/EVOLUTION.md#031-maps-that-follow-the-story-2026-12-16): maps that follow the story.** Corrections and improvements found by mapping published novels: lone peaks, valleys and long lakes drawn as the text describes them, region names sized to the area they name, PDF input.
- **[0.3.0](docs/EVOLUTION.md#030-an-illustrated-readable-final-map-2026-12-15): a whole novel, a readable map.** Long books read through a geographic excerpt; crisp vector rivers, mountains and trees over a texture-only painting; labels that never overlap; a composition QA.
- **[0.2.0](docs/EVOLUTION.md#020-terrain-first-2026-12-13): terrain first.** The model writes a terrain plan and code draws the coast, rivers and climate.
- **[0.1.0](docs/EVOLUTION.md#010-a-story-becomes-a-map-2026-12-13): a story becomes a map.** The five-stage pipeline, the validator and repair loop, five model providers, the one-command installer.

## How this project was built

I designed and directed this project and developed it with **Claude Code** as a pair-programmer. AI-assisted engineering is part of what the project demonstrates. The decisions, trade-offs and verification are mine and are written down: the ADRs record the reasoning, the tests and snapshots pin behaviour, and the numbers in [EVALUATION.md](docs/EVALUATION.md) come from real runs. The [release notes](docs/EVOLUTION.md) tell, version by version, what changed, what got in the way and how it was solved. [`examples/ember-reach/`](examples/ember-reach/) keeps every intermediate answer of an analysis run so the model's reasoning can be inspected.

## Credits and licences

The code is MIT-licensed. The models are **not** redistributed: setup downloads them from Hugging Face under their own licences, *Stable Diffusion XL base 1.0* (CreativeML Open RAIL++-M) and *ControlNet-Union-SDXL 1.0 ProMax* by xinsir (Apache-2.0). ComfyUI (GPL-3.0) is installed as a separate program. The maps you generate are yours, but check the model licences for commercial terms.

*Leia em [português](README.pt-BR.md).*
