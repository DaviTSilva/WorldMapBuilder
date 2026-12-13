---
name: world-map-builder
description: Generate a political/geographic/narrative map (labelled SVG) for any story or world-bible using the WorldMapBuilder tool. Use when the user gives a story, lore, game bible or worldbuilding document and wants a map of it, or asks to run/continue/fix the WorldMapBuilder pipeline.
---

# Using WorldMapBuilder from Claude Code (no API key needed)

WorldMapBuilder lives in the folder that contains `wmb.mjs` (ask the user or search for it). **You are the language model**: the tool's analysis stage can run in `manual` mode, where it writes prompt files and expects answer files.

## Procedure

1. `node wmb.mjs doctor` — confirm ComfyUI + models. If missing: `node wmb.mjs setup` (long: ~15 min, run in background).
2. Create the project: `node wmb.mjs new <name> --story <story-file> [--aspect 16:9]`.
3. Run `WMB_LLM_PROVIDER=manual node wmb.mjs analyze <name>`. It prints the prompt file path (`projects/<name>/manual/<stage>.prompt.md`) and the answer file it expects.
4. Read the prompt file (its SYSTEM and USER parts), do exactly what it asks, and write the answer to the named file:
   - digest → `projects/<name>/01-digest.json` (JSON only)
   - design → `projects/<name>/02-geography.md` (Markdown)
   - world → `projects/<name>/world.json` (JSON only, in the given schema)
   Re-run step 3 after each file; it advances to the next stage and, at the end, validates `world.json`.
5. `node wmb.mjs check <name>`; fix every ERROR in `world.json` yourself (positions, shared vertices, rivers ending at sea…) and re-check until clean. Warnings are optional.
6. `node wmb.mjs sketch <name>`; look at `projects/<name>/sketch/sketch.png` — does the geography match the story? Adjust `world.json` if not.
7. `node wmb.mjs art <name> --seeds 1,2,3` then view the variants in `projects/<name>/art/`; choose with `node wmb.mjs pick <name> <seed>`; optionally `node wmb.mjs refine <name>`.
8. `node wmb.mjs compose <name>` and show the user `projects/<name>/final/map.png`; deliver `map.svg`.

(Alternatively, if the `claude` CLI is installed and logged in, `node wmb.mjs build <story-file>` runs everything unattended using `claude -p` as the provider.)

## Rules for the analysis answers

- Story facts are hard constraints; mark every invention *(proposal)*; keep names exactly as written.
- Coordinates: x 0–100, y 0–H (H = 56.25 for 16:9), same unit on both axes, north up.
- Nations must tile the land and **share exact vertices** with neighbours; polygons may extend past the coast.
- Every city on land and inside its nation, with a stated reason; rivers flow downhill and end at the sea or a lake; ranges are chains with a tectonic cause.
- Full schema: `docs/WORLD_FORMAT.md`; worked examples: `examples/vesper/` (hand-authored) and `examples/ember-reach/` (story + every intermediate answer of a manual-mode run).
