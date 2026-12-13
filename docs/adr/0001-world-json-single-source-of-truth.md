# 0001 — `world.json` is the single source of truth; the painting carries no text

**Status:** Accepted

## Context

Image models are good at texture, light and atmosphere and bad at everything a map reader relies on: they misspell or invent text, move coastlines between generations, and cannot keep a border where a treaty put it. Early experiments that asked a model for "a fantasy map of X" produced attractive images that were useless as maps.

## Decision

The map is defined by one numeric document, `world.json` (coastlines, biomes, ranges, rivers, nations, cities, labels). Every other artefact is derived from it:

- the **sketch** and **guide** that condition the painter;
- the **painting**, which is only a background and is told to contain no writing;
- the **SVG**, where territories, borders, symbols and every label are vector, placed by code.

Borders are not even stored: they are derived from the shared edges of neighbouring nation polygons.

## Consequences

- The art can be re-rolled, restyled or replaced (even by a hand painting) without touching the map's content.
- Labels are always correct, selectable, translatable and editable in any vector editor.
- Edits are cheap: change a city in `world.json` and re-compose in about a second.
- The language model must produce precise numbers. That is hard, which is why [0002](0002-staged-analysis-with-validator-in-the-loop.md) exists.
- Coastlines are roughened deterministically (seeded) so that the painted coast and the vector clip path match exactly.
