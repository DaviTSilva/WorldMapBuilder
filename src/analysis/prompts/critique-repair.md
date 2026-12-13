A reviewer looked at the map painted from the JSON below and found these problems in its geometry. Change the JSON to fix ONLY these findings and keep everything else identical. Return the complete corrected JSON object (no markdown fences, no commentary).

How to fix them so the land looks like a real place:
- Coasts: irregular, with bays, headlands and coves; no straight run longer than 4 units; no axis-aligned edges; small islands are elongated polygons in land[], never circles.
- Rivers: meander (path length at least 1.3 times the straight distance); big rivers end in a delta or estuary at the sea.
- Ranges: follow a curved spine with spurs; foothills (highland) on their flanks.
- Biomes: boundaries follow relief and rivers, never straight lines or rectangles.

Rules that must still hold: coordinates are x 0..100, y 0..{{H}}; nations tile the land and share exact vertices with neighbours; every city stays on land and inside its nation (move it with its coast if needed); rivers end at sea, at a lake or on another river; ids and names do not change.

FINDINGS:
{{FINDINGS}}

CURRENT JSON:
{{JSON}}
