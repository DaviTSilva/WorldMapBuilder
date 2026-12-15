# How WorldMapBuilder evolved

This file is for anyone who wants to see **how** the project was built, not only what it does: what each version changed, what got in the way, which limits we hit and how we got around them. The line-by-line list of changes is in the [CHANGELOG](../CHANGELOG.md); the design decisions are in [docs/adr](adr/) and [docs/design](design/).

**How we work.**
- **Branches:**
  - every change lives on its own feature branch, reviewed in a pull request into `develop`;
  - larger rounds are gathered on a release branch first and tested there together;
  - `main` only receives tested releases.
- **Checks before merging:** every PR passes `npm run check` (format, lint, unit and snapshot tests) and the quality gate (`npm run quality`).
- **Reviews and measurements:** visual changes are reviewed on real maps at full size and zoomed in, and each one is measured: label collisions, shape metrics, QA issue counts.

---

## 0.1.0: a story becomes a map (2026-12-13)

**What it does.** A five-stage pipeline:
1. A language model reads the story and writes a digest of facts and constraints.
2. The model reasons out a geography design, in prose.
3. The model writes `world.json`.
4. A local Stable Diffusion model (SDXL + ControlNet) paints the land from a sketch.
5. The tool composes a layered SVG with borders, cities, labels, a legend and a compass.

**Challenges and how we met them**
- **Models produce broken geometry**: cities in the sea, rivers that end inland, overlapping nations. We added three defences:
  - a validator and a deterministic autofix that snaps borders and pulls cities onto land;
  - up to three repair rounds, where the model gets only the validator's report;
  - the best attempt is kept, never the last one.
- **Long, fragile prompts.** We split reading, reasoning and drawing into three stages, so each stage is focused, can be re-run on its own, and leaves a human-editable design document in between.
- **No API key, no problem.** There are five providers, including the Claude Code CLI and a manual mode that writes prompts to paste into any chat.
- **Installing ComfyUI is hard.** We wrote a one-command installer with resumable model downloads, and a `doctor` command that detects slow HDDs and reuses an existing ComfyUI Desktop.

**Limits found:** the model drew coastlines as polygons, so islands came out round, coasts straight and biomes rectangular.

---

## 0.2.0: terrain first (2026-12-13)

**What changed.** The model no longer draws land. It writes a **terrain plan**: masses, ranges, rivers, typed features and climate. Deterministic code then builds everything else:
- a heightmap, whose level curve is the coast;
- rivers routed downhill, with meanders and deltas;
- a drainage network;
- biomes from latitude, winds, rain shadows and ocean currents.

**Measured on the same story:**
- longest straight stretch of coast: 18 → 6.4 units;
- rectangular biomes: 2 → 0;
- river sinuosity: 1.01 → 1.26.

**Challenges and how we met them**
- **The painter averaged neighbouring biomes**: jungle next to desert came out as a brown-green mush. The fix is regional prompts: one soft mask per biome family, each conditioned on its own text. They are released at 60 % of the schedule, which cut the painting time from 127 s to 71 s per draft.
- **Drawn peaks became rows of chevrons in the painting.** Relief now goes through a depth ControlNet instead.
- **We needed regressions to be visible.** A quality baseline makes `npm test` fail when a metric gets worse, and a vision critic (`wmb critique`) reviews the painted map.
- **Users trace from their own maps.** `wmb import-base` takes the coastline from an image (marching squares, no new dependency).

**Limits found:** the painting blurred small things when zoomed in, such as rivers, small ranges and fjords. Labels could still collide.

---

## 0.3.0: an illustrated, readable final map (2026-12-15)

A review of the full-size map listed 15 problems. Each one went to its own PR into a release branch (`release_map-final`, PRs #32–#48), and the branch was tested as a whole before it went to `develop`. Then the release was tested on a real book, *Treasure Island* (PRs #50–#52, [below](#the-treasure-island-test)).

**What changed**
- **The painting is texture only.** Rivers, lakes, mountains, trees and the coast are drawn as crisp vectors on top. Before, they were both painted and drawn, which doubled them and blurred them.
- **Water behaves.** Rivers end at the coast: they are clipped to the land, and the coastline opens at each mouth. Lakes have irregular shores, shallows and salt crusts. Symbols are drawn over the coastline, never under it.
- **Labels never overlap.** Text keeps a minimum gap from other text. When a name has no free side, it moves to the nearest free spot and gets a **leader line**. A name that fits nowhere is left out and reported, never drawn over other text. River names only follow gentle curves; on tight bends they are set level beside the river.
- **Illustrated symbols with variety:**
  - mountains: four peak silhouettes, snow caps cut at each peak's own snow line;
  - trees: three conifer and three broadleaf builds, each tree with its own size and lean;
  - volcanoes: glowing craters;
  - landmarks: illustrated pictograms, such as a pickaxe striking ore for a mine and crossed swords for a battle;
  - small islands: symbols shrink to fit.
- **The finish of an engraved map:**
  - fading lines echo the coast out at sea;
  - a graduated frame;
  - a km scale bar;
  - an escarpment symbol for plateau edges.
- **Long stories, up to sagas of dozens of volumes**, are read through a geographic excerpt (below).

**Challenges and how we met them**
- **Painted and drawn features disagreed.** We decided that one layer owns each thing: the painting gives texture and colour, and the vectors give every fact. The sketch and the ControlNet guide leave the symbols out, so the painter cannot invent or move them.
- **Cell or cobblestone patterns in the texture-only painting.** We traced them to canopy circles and to fine relief noise in the sketch. The fix: no canopy in the texture sketch, softer noise, blurred range bands.
- **Rivers faded under label halos.** Labels are drawn in two passes: halos first, then the rivers again over the halos, masked to them, then the letters.
- **Text over text.** Every label reserves a hard box with a gap. Each placement tries eight sides, then rings of spots up to 9 units away, tied back by a leader line that may cross symbols but never text. QA counts every name left out.
- **Names broke on river bends.** The curvature limits were tightened: 10° between glyphs and 40° in all, and less for short names. Flatter stretches are tried first.
- **"The 9 trees are 3 trees repeated."** The variety came from too few builds, so each tree now gets a per-tree transform (size, lean) derived from its seed.
- **Long books were cut, and paid three times.** The whole story went to every stage, cut at 400 000 characters, so later volumes were silently lost. Now a scan with no model picks the passages that say where things are:
  - capitalised names that stand next to terrain words, directions or prepositions of place;
  - passages scored by their geography words;
  - every place-like name keeps its best passage.

  The excerpt budget grows with the work, from 110 000 to 300 000 characters. Short documents and world descriptions go in whole. On a 372 000-character novel, the excerpt is 28 % of the text and covers 35 of the 36 place-like names. A synthetic 3.4-million-character saga is excerpted in under a second.
- **Keeping a private test world out of a public repo.** Real projects live in a git-ignored folder. Every release diff, commit message and PR text is checked against the list of private names before merging.

**Bugs fixed along the way:**
- a river drawn inside a mountain;
- rivers crossing the sea;
- the coastline cutting symbols;
- snow spilling past the peak's outline;
- icons with blunt, merged tips;
- the zoom sheet repeating text at tile seams;
- the duplicate-name test counting the halo pass twice;
- a mountain gradient fading to fully transparent and showing peaks behind it;
- a hill silently dropped when the coast generator carved a bay where it stood;
- a misspelled landmark ("cetemery") written by the model, now fixed in the example.

**Limits we know about**
- **The world stage can draw a bad island**, as described above. The fix for now is to re-run it and keep the best run.
- **Crowded spots.** On a small, dense island, a trail may still cross a name, or a name may be left out. The QA reports each case.
- **Coverage matches names strictly.** A story place shown under a longer name ("stockade" as "Stockade & log-house") is still listed as missing.
- **Text inside SVG icons is not used, and icons are still "clean vector".** A large update with hand-drawn icons and themed packs, and the option for users to bring their own icons, is planned.
- **The long-story excerpt lists characters as well as places.** The model discards them, but they cost a little room. A per-volume digest with a merge step is the next saving, kept for when a saga needs it.
- **Some geography problems are not the tool's.** When the story's own description lacks a feature (an escarpment, a railway), the map cannot show it. We now separate tool problems from source-document problems, and write the source fixes up for the author.

### The Treasure Island test

Before the release, we ran the whole pipeline on a public-domain novel the tool had never been tuned for: Stevenson's *Treasure Island*, 372 000 characters. Claude did the analysis through the Claude Code CLI. The result is the README's showcase and [`examples/treasure-island`](../examples/treasure-island/). The first run had 18 QA issues; the release has 2. Each finding was traced to its cause and fixed in the tool. Only mistakes in the map's own data were fixed by hand.

| What the reviewer saw | Cause | Fix |
|---|---|---|
| A state called "Treasure Island (unclaimed)", hatched as disputed | The prompts assumed every map has nations, so the model made one up | The prompts allow a map with no nations; islands no nation covers are named on the island |
| The world stage failed to parse | The model's answer had an extra `}` after valid JSON | The parser takes the first complete object (a string-aware brace scan) |
| A sea name and a shoal with the same name, written twice | Two features named alike | The sea label gives way to the shoal's own label |
| Skeleton Island empty, though the book has a hill there | The coast generator carved a bay where the hill stood, and the hill was dropped without a warning | Autofix moves a hill left at sea onto land; a named hill is drawn as a peak with its name; `wmb check` warns |
| A river drawn over a name, making it hard to read | Rivers were redrawn at full strength over label halos | Rivers under names are faint (30 %): you can follow them, but they do not cross the letters |
| A double coastline, the painted one slightly off the vector one | The texture sketch still had a dark coast stroke, which the painter copied | The texture sketch has no coast stroke; the vector coast is the only one |
| Too many dashed lines | Six sea lanes on a small island, and lanes under the title | The prompts allow 3-4 lanes; routes are masked under the title, legend and compass; the title avoids them |
| "Grey Woods" written over desert | The climate model put a small island at 22° in the desert belt; it does not read the story | A region named for what grows there gets that biome |
| Voyages stopping 2 units inside the frame | Model routes stop near the edge, not at it | Autofix carries such ends to the edge, and joins ends up to 3.5 units from a place |
| An anchorage name over a shoal's dots, a strait's name crossed by a current | Sea names had one size and did not see reefs | Sea names try tighter spacing and a slightly smaller size near their spot; reefs and shoals are kept clear |
| Two names on one line reading as one | The layout counted overlaps, not alignment | An area name end to end with another name costs like a crossing line |

**Road blocks and workarounds**
- **The world stage varies between runs.** We ran it four times. Two runs drew a bad island: one was cut by the frame, and one had Skeleton Island joined to the main island. Prompts alone cannot prevent this. The workaround is to re-run the stage and keep the best run. For the showcase we kept the approved island and removed three surplus sea lanes by hand; the example's README lists that edit. An automatic shape check, which would re-run a world whose island touches the frame, is on the list.
- **A model with no API key.** The run used the Claude Code CLI as the provider, so it needed no key and cost nothing extra. The CLI was found on the PATH of the editor extension.
- **ComfyUI starts from the folder that holds the config.** Test worktrees have no `wmb.config.json`, so the painter was started from the main install.
- **Copyright.** The public showcase is a public-domain book. Copyrighted books are tested only locally, and nothing from them enters the repository.

## What comes next
1. Icons and symbols: hand-drawn vector symbols, themed packs (medieval, pirate, sci-fi, eastern, ocean, modern, futuristic), user-supplied and generated icons, compass choices, forests and ranges drawn as massed groups.
2. Visual styles, one or two per release: political atlas, sepia ink, woodcut, hex crawl, tactical hologram, nautical chart, and more.
