# Treasure Island: the showcase

*Treasure Island* by Robert Louis Stevenson (1883) is in the public domain. `story.md` holds the whole novel, about 372 000 characters, with the e-book header and licence stripped.

This is the first full novel the tool has mapped. The run took these steps:

- **Excerpt.** `analyze` read the geographic excerpt, not the whole book. [`00-excerpt.md`](00-excerpt.md) is 28 % of the text and keeps 35 of the 36 place-like names. [`00-gazetteer.json`](00-gazetteer.json) lists the names it found.
- **Model.** Claude, through the Claude Code CLI (no API key), wrote the three analysis stages:
  - the digest, [`01-digest.json`](01-digest.json);
  - the geography design, [`02-geography.md`](02-geography.md);
  - the world with its terrain plan, [`world.json`](world.json).
- **Painting and final map.** These used `wmb terrain`, `sketch`, `art`, `refine` and `compose` with the `fantasy-parchment` style. The map in the documentation was rendered from this `world.json` with version 0.3.1 (`art --seeds 1,2,3`, variant 1): [docs/images/hero-treasure-island.jpg](../../docs/images/hero-treasure-island.jpg). The 0.3.0 render is kept in the [release notes](../../docs/EVOLUTION.md).

## Hand edits to `world.json`

A map in the README should say what was done by hand. Four edits were made:

- **Three sea lanes removed** ("The gig run", "Treasure ferry", "Coracle drift"). The model drew 6 voyages on a small island, which gave too many dashed lines. The prompts now ask for at most 3-4. A re-run with the new prompts drew fewer lanes but a worse island, so the approved run was kept and pruned.
- **One landmark added**, "Jim boards the Hispaniola" (chapter 25). The removed "Coracle drift" route had ended there, and without the landmark the next route started in open sea.
- **One spelling fixed:** the model wrote "Ben Gunn's cetemery".

All the other changes came from `wmb terrain` and its autofix, which are part of the tool:
- a hill the generator had carved into a bay was moved onto land;
- route ends were joined to their places or carried to the map edge;
- woods were grown under the regions named "Woods".

## Known limits on this map

- **"The Marsh".** The name sits in a small marsh between two rivers; part of it reaches the dry savanna beside it, which the QA reports.
- **A trail name left out.** The name "Ben Gunn's path to the stockade" is longer than its trail, so it is left out.
- **Coast shape metric.** 25 % of the coast runs horizontal or vertical, against a limit of 22 %.
- **Places the excerpt misses.** About 30 of the story's places are not on this map. Most are elsewhere in the world, such as Bristol, London and the Spanish Main. A few are on the map under a longer name, such as "stockade" as "Stockade & log-house"; the coverage check does not match those yet.
