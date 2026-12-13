# WorldMapBuilder

**Drop in a story. Get a map.**

[![CI](https://github.com/DaviTSilva/WorldMapBuilder/actions/workflows/ci.yml/badge.svg)](https://github.com/DaviTSilva/WorldMapBuilder/actions/workflows/ci.yml)
![Node ≥20](https://img.shields.io/badge/node-%E2%89%A520-339933)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)

WorldMapBuilder reads any text that describes a world (a game bible, a novel chapter, RPG notes) and turns it into a finished fantasy map. A language model works out the politics and the physical geography. The tool then paints the land with a local Stable Diffusion model and draws borders, cities, rivers, labels, a legend and a compass on top as an editable, layered **SVG**.

![The Ember Reach: a map generated from a two-page story](docs/images/hero-ember-reach.jpg)

<sub>*The Ember Reach*, generated from [a two-page story](examples/ember-reach/story.md). Every nation, city, river and border comes from the text, or is flagged in the [design document](examples/ember-reach/02-geography.md) as a proposal with a reason.</sub>

---

## Why it is interesting

Asking an image model for "a fantasy map of my world" fails in predictable ways: the coastline changes every time, the text is gibberish, and nothing guarantees that the capital is on the river the story says it is on. WorldMapBuilder treats the problem as **structured generation plus deterministic rendering**:

- **The language model writes data, not pictures.** It produces `world.json`: polygons, chains of peaks, river paths and cities, with a reason for each. A **validator** checks the geometry (cities on land, rivers ending at the sea, neighbouring nations sharing exact vertices). An **autofix** pass repairs small slips, and the remaining errors go back to the model as concrete repair instructions.
- **The image model is fenced in.** The geometry is rendered as a shaded-relief sketch and a line-art guide. **SDXL + ControlNet** paints *over* that guide, so the painting keeps the coastline and mountain chains of the data.
- **Everything readers must trust is vector.** Borders, names and symbols are never painted. They are drawn afterwards from the same `world.json`, with a collision-aware label placer, so the art can be re-rolled or restyled without breaking the map.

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
node wmb.mjs add my-world new-chapter.md                   # later: analysis is redone
node wmb.mjs import-base my-world approved.png              # optional: coast from an image you like
node wmb.mjs analyze my-world                              # story → world.json (validated)
node wmb.mjs sketch  my-world
node wmb.mjs art     my-world --seeds 1,2,3,4              # several painted variants
node wmb.mjs pick    my-world 3
node wmb.mjs refine  my-world
node wmb.mjs compose my-world --width 4800                 # final/map.svg + map.png
```

**Output.** You get `map.svg` with named layers (art, territories, borders, labels, cities, legend) that opens in Inkscape, Illustrator or Figma, plus `map.png` and `map-overlay-only.svg`, which has the borders and labels without the painting.

There are five built-in styles (`fantasy-parchment`, `dark-fantasy`, `classic-atlas`, `watercolor`, `ink-sepia`), and you can add your own in [`styles/styles.json`](styles/styles.json).

## Architecture

```mermaid
flowchart LR
    S[story] --> A[Analyse<br/>LLM, 3 stages] --> W[(world.json)]
    W --> V{validate} -- errors --> F[autofix + repair prompt] --> W
    V -- clean --> K[Sketch + guide<br/>deterministic]
    K --> P[Paint<br/>SDXL + ControlNet] --> R[Refine]
    R --> C[Compose<br/>vector overlay]
    W --> C --> O[map.svg / map.png]
```

- **A file-based pipeline.** Every stage reads and writes files in `projects/<name>/`. Finished stages are reused, so you can rerun, edit or replace any one stage without paying for the others again, LLM calls included.
- **A small footprint.** It is plain Node ESM with **one runtime dependency** (`@resvg/resvg-js` for SVG→PNG). The HTTP server, PNG encoder, relief generator, geometry and label layout are about 5,000 lines of readable code.
- **Interchangeable providers.** Anthropic (with prompt caching), OpenAI-compatible APIs, Ollama, Claude Code and a manual paste-by-hand mode all sit behind one `ask()` function.
- **Operations are part of the product.** The installer, `doctor`, HDD detection and a ComfyUI that is started on demand and kept warm (which cut the first-variant time from 220 s to 40 s) come from real failures documented in [SETUP.md](docs/SETUP.md#troubleshooting).

Read more:

- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**: the stages, source layout, performance work, and how to extend it.
- **[Architecture Decision Records](docs/adr/README.md)**: why `world.json` is the single source of truth, why the analysis is staged with the validator in the loop, how the painter is conditioned, why Node has a single dependency, the provider abstraction, and why ComfyUI is managed locally.
- **[docs/WORLD_FORMAT.md](docs/WORLD_FORMAT.md)**: the `world.json` contract.

## Quality

```bash
npm run check     # eslint + prettier --check + node --test
npm run eval      # metrics table for the bundled examples
```

- **33 offline tests** cover geometry, the validator and autofix, and the full analysis loop against a **mock LLM server** whose answer is deliberately broken. The test checks that autofix, repair and resume all happen as designed, with no new model calls on resume. Other tests cover rendering, label quality thresholds, i18n and Studio path traversal.
- **Golden-output snapshots** (SHA-256) of the sketch, guide, heightfield and overlay catch any unintended change in rendering. `UPDATE_SNAPSHOTS=1` refreshes them and writes a diff for review.
- **CI** runs lint, format and tests on Ubuntu and Windows with Node 20 and 22, and posts the eval table to the job summary.

## Limitations and roadmap

- Label layout is greedy: one crowded valley on *vesper* still forces a collision. A simulated-annealing pass is the next step.
- Nation names are set straight. Curving them along the territory's medial axis would fix the four that overflow narrow land.
- The painter sometimes invents an islet or turns a river into a lake. Painting several seeds and picking one mitigates this, and the vector layer is never affected.
- The quality of the analysis depends on the model. Strong models validate within one repair round, while small local models may need hand fixes in `world.json`.

## How this project was built

I designed and directed this project and developed it with **Claude Code** as a pair-programmer. AI-assisted engineering is part of what the project demonstrates. The decisions, trade-offs and verification are mine and are written down: the ADRs record the reasoning, the tests and snapshots pin behaviour, and the numbers in [EVALUATION.md](docs/EVALUATION.md) come from real runs. [`examples/ember-reach/`](examples/ember-reach/) keeps every intermediate answer of an analysis run so the model's reasoning can be inspected.

## Credits and licences

The code is MIT-licensed. The models are **not** redistributed: setup downloads them from Hugging Face under their own licences, *Stable Diffusion XL base 1.0* (CreativeML Open RAIL++-M) and *ControlNet-Union-SDXL 1.0 ProMax* by xinsir (Apache-2.0). ComfyUI (GPL-3.0) is installed as a separate program. The maps you generate are yours, but check the model licences for commercial terms.

*Leia em [português](README.pt-BR.md).*
