# 0003 — Condition the painter with a hill-shaded sketch and a line-art guide

**Status:** Accepted

## Context

SDXL img2img on a flat-colour layout gave flat, "plastic" land with lime-green fields. Raising the denoise to get texture let the model move coastlines and invent mountain ranges. Style prompts containing *map*, *atlas* or *cartography* made it scribble pseudo-text over the sea.

## Decision

- Give the painter an init image that already *looks* like terrain: biome colours, peaks along each range, and a **synthetic hillshade** (height field from the world's ranges, hills and volcanoes plus noise, lit from the north-west) multiplied in.
- Pin the geography with **ControlNet Union ProMax in lineart mode**, fed a dedicated white-on-black guide (coast, peaks, rivers, lakes) rather than an edge map of the coloured sketch.
- Keep denoise moderate (0.58–0.72 by style) and phrase prompts as *"terrain painting of an imaginary continent seen from above, empty open sea, no writing"*, with text, grids and stray mountains in the negative prompt.
- Remove sketch textures the model misreads (wave marks became handwriting, dune marks became ridges).

## Consequences

- Paintings read as shaded relief and stay aligned with `world.json`, so vector labels land in the right places.
- The look is set by data (`styles/styles.json`), not code.
- Occasional artefacts remain (a phantom islet, a river painted too wide); the tool paints several seeds and lets the user pick.
- The approach is tied to SDXL + a Union ControlNet; other model families need new workflow graphs (isolated in `src/paint/workflows.mjs`).
