# User guide

This guide takes one story from text to a finished map, first in the browser (Studio) and then on the command line. It assumes that `node wmb.mjs doctor` reports everything as OK. If it does not, see [SETUP.md](SETUP.md).

The screenshots use the bundled example [`examples/ember-reach-terrain`](../examples/ember-reach-terrain/). To follow along with the same world:

```bash
node wmb.mjs new ember-reach-terrain --story examples/ember-reach-terrain/story.md --aspect 16:9
```

---

## 1. Start Studio and add a story

```bash
node wmb.mjs studio          # opens http://127.0.0.1:8787
```

The left column has everything you need to start a map:

| Control | What it does |
|---|---|
| **Drop your story here** | Accepts `.md`, `.txt`, `.docx`, `.html` or `.pdf`, **one or many files at once**. A PDF needs a text layer: a scanned book must go through OCR first. A project named after the first file is created; the others are added to it as extra documents. |
| **Map name** | Optional. Overrides the project name. |
| **Format** | Aspect ratio of the map: 16:9, 3:2, 4:3, 1:1 and others. It fixes the coordinate frame the model draws in. |
| **Style** | Painting style. Each style is a prompt and sampler settings, defined in `styles/styles.json`. |
| **Places** | **Only what the story names** (the default): the model shapes the land where the story is silent, but every name on the map comes from the story. **Co-creation**: the model may also add towns, landmarks and routes the geography justifies; each is drawn with an asterisk, and the legend says "Proposed, not in the story". On the command line: `--cocreate` (and `--story-only` to go back). |
| **Projects** | Every map in `projects/`, with its stage. |
| **ComfyUI / LLM badges** | Green means ready. `LLM: manual` means that no model was found and the prompts will be written for you to paste. |

The steps across the top (**1 Analyse → 5 Final SVG**) run one stage each. A ✓ marks a stage that has an output. **▶ Build everything** runs whatever is missing. The log of the current job streams under the steps.

> **Tip:** each tab has its own address, such as `http://127.0.0.1:8787/#ember-reach-terrain/final`, so you can bookmark or share a view of a project.

### Worlds spread over many documents

A setting bible, a plot summary and a geography note can all feed the same map. In the *Story* tab, **+ Add documents** appends more files to an open project; each one is listed as a pill. The documents are kept in `projects/<name>/sources/` and joined into `story.md`, each under a `# [Source file: …]` heading so the model knows where every fact came from.

Adding a document makes the saved analysis stale. The next **Analyse** notices that `story.md` is newer than `01-digest.json` and redoes the stages that depend on it, like `make` does.

## 2. Check the analysis (tabs *Story*, *Geography*, *world.json*)

**Analyse** runs three short model calls. Each one is saved to a file and reused the next time:

1. **Digest** (`01-digest.json`): what the story *states*, meaning nations, places, hard constraints and contradictions.
2. **Geography design** (`02-geography.md`): a readable plan of tectonics, climate, rivers, biomes, borders and cities. Every invention the story did not state is marked *(proposal)*.
3. **Geometry** (`world.json`): the plan as coordinates.

![Geography tab](images/studio-design.jpg)

Read the **Geography** tab first. It is the cheapest place to catch a misunderstanding. If something is wrong, edit `projects/<name>/02-geography.md` and run `node wmb.mjs analyze <name> --redo world`. The model then redraws only the geometry.

The **world.json** tab is an editor. **Save & validate** checks your edit at once and lists errors (which must be fixed) and warnings (which are advisory) under the text:

![world.json tab with validator report](images/studio-world.jpg)

The validator always checks these points:

- cities are on land and inside their nation
- nations tile the land and share exact vertices along their borders
- rivers end at the sea or at a lake
- polygons do not cross themselves
- ids are unique and cities do not sit on top of each other

Small mistakes, such as a city a few units offshore or two border vertices that almost meet, are fixed automatically. Larger errors go back to the model with a precise instruction, for up to three rounds.

## 3. Check the sketch (tab *Sketch*)

**Sketch** draws `world.json` without AI. It renders biome colours, synthetic hill-shading for mountains, and the rivers and lakes. It also draws a white-on-black **guide**, which ControlNet follows while painting.

![Sketch tab](images/studio-sketch.jpg)

If the geography is wrong here, it will be wrong in the painting. Fix it in `world.json` and run **2 Sketch** again, which takes about 1.5 s.

## 4. Paint and choose a variant (tab *Variants*)

**Paint variants** sends the sketch and guide to ComfyUI. SDXL repaints the sketch while ControlNet keeps the coastline, mountain chains and rivers in place. Each seed gives a different painting of the same geography. On an 8 GB GPU a variant takes about 40 s.

![Variants tab](images/studio-art.jpg)

Click **Use this one** on the variant you like best, then **4 Refine**. Refining upscales the chosen variant 1.5× and adds detail, which takes about 75 s.

If ComfyUI is not running, WorldMapBuilder starts it and keeps it warm for the next run. You can stop it with `node wmb.mjs comfy stop`.

## 5. The final map (tab *Final map*)

**Final SVG** draws the vector layers over the painting:

- the coast, rivers, lakes, mountains, trees and landmark symbols (the painting gives only texture and colour)
- territories and borders, with hatching for disputed zones and protectorates
- city symbols and labels
- river, range, lake, sea and region names
- the legend, compass and title

Labels are placed so that they avoid one another and the map symbols. River and range names follow a smoothed line, so a meandering river is not written letter by letter around its bends. A name is written once: when a region and a range share it, the region keeps it. Region names are set as large as the area they name: a wide forest or plain in large spaced capitals on a gentle arc, a medium area in spaced capitals, a small one in a plain italic name, always over its own land. The legend, compass and title go where they cover the least (named seas, cities and sea features cost the most).

The terminal then prints the **composition QA** and writes it to `final/qa.json`: labels bent past the limit, names written twice, labels under the legend or another label, borders, currents or routes through a nation, sea or region name, route ends more than 0.3 units from the place they link, region names outside the biome they name ("... Forest" over desert), and named lakes that the painting does not show. Each line names the label or feature to fix.

![Final map tab](images/studio-final.jpg)

| Download | Use it for |
|---|---|
| **SVG** | Editing. Layers are named groups, so you can open the file in Inkscape, Illustrator or Figma to move a label or recolour a nation. |
| **PNG** | Sharing. It is 3840 px wide by default; use `compose --width` to change that. |
| **Labels-only SVG** | Placing borders and labels over your own art. |

![Full-resolution detail](images/detail-ember-reach.jpg)

---

## The same run on the command line

```bash
node wmb.mjs new ember-reach-terrain --story examples/ember-reach-terrain/story.md --aspect 16:9
# several documents: node wmb.mjs new my-world bible.md plot.md notes/ --aspect 16:9
# add more later:    node wmb.mjs add my-world new-chapter.md
node wmb.mjs analyze ember-reach-terrain             # 1 · digest → design → world.json (+ validation)
node wmb.mjs check   ember-reach-terrain             #   re-validate after hand edits
node wmb.mjs metrics ember-reach-terrain             #   shape metrics: does it look like a place?
# already have a shape you like? take the coast from it, then paint from it:
#   node wmb.mjs import-base my-world approved-base.png --columns 1600
#   node wmb.mjs art my-world --from-base --denoise 0.5
node wmb.mjs sketch  ember-reach-terrain             # 2 · sketch.png + guide.png
node wmb.mjs art     ember-reach-terrain --seeds 1,2,3 --style classic-atlas
node wmb.mjs pick    ember-reach-terrain 1           # 3 · choose a variant
node wmb.mjs refine  ember-reach-terrain             # 4 · upscale + detail
node wmb.mjs compose ember-reach-terrain             # 5 · final/map.svg, map.png, map-overlay-only.svg
node wmb.mjs critique ember-reach-terrain            #   a vision model reviews the painting (critique/critique.md)
```

You can also run all of it in one command with `node wmb.mjs build examples/ember-reach-terrain/story.md --aspect 16:9`. `new` and `build` accept any number of files and folders; folders are searched recursively for `.md`, `.txt`, `.docx`, `.html` and `.pdf`. To make a quicker draft, add `--draft --seeds 4`: this paints four variants and skips the refine pass.

## Visual critique

`wmb critique <name>` shows the painting to a model that can see images and asks why it does or does not look like a real place: coasts, rivers, relief, forest, sea, biomes and painting defects. It writes `critique/critique.md` (a table of findings, worst first) and `critique/critique.json`. It reviews `final/map.png` if there is one, else the chosen painting. `--image <file>` reviews any image, and `--reference <file>` adds an approved image for comparison.

Each finding says what should change:

- **world**: the geometry is wrong. `--apply` sends these findings back to the model as a repair. The answer is autofixed and validated, and it replaces `world.json` only if it has no more errors and meets no fewer shape criteria. The old file is kept as `world.before-critique.json`.
- **paint**: the painter rendered good geometry badly. Try another seed, `--depth-strength` or `--region-strength`.
- **compose**: labels, symbols or legend.

Vision works with the Anthropic API, OpenAI-compatible APIs (choose a model that accepts images; for Ollama, a vision model such as `llava` or `qwen2.5vl`) and `claude-cli`. In manual mode the prompt file lists the images to attach; save the answer as `critique/critique.json` and run `wmb critique <name> --saved`.

## Manual mode: no API key

When no model is configured, `analyze` writes each prompt to `projects/<name>/manual/<stage>.prompt.md` and tells you which answer file it expects:

1. Paste the prompt into any chat model.
2. Save the reply to the file named in the message, for example `01-digest.json`.
3. Run `analyze` again. It moves on to the next stage.

After the third answer, the world is validated exactly as with an API. [`examples/ember-reach/`](../examples/ember-reach/) was produced this way, and every answer is kept there.

From Claude Code, the bundled [skill](../skill/world-map-builder/SKILL.md) runs this loop for you.

## Fixing things by hand

| You want to… | Edit | Then run |
|---|---|---|
| rename a city or nation | `world.json` (`name`) | compose |
| move a label to the other side of its city | `world.json` (`side` on the city) | compose |
| move or add a city | `world.json` (`cities`) | check, then compose |
| change a coastline or mountain range | `world.json` | check, sketch, art, refine, compose |
| change the tone of the painting | `--style` or `styles/styles.json` | art, refine, compose |
| translate the legend | `meta.language`, or `meta.legendLabels` for custom text | compose |

The full format is in [WORLD_FORMAT.md](WORLD_FORMAT.md).
