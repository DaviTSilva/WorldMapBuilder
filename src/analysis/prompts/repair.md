The map JSON you produced failed automatic validation. Fix ONLY what the report lists, keep everything else identical, and return the complete corrected JSON object (no markdown fences, no commentary).

Remember: coordinates are x 0..100, y 0..{{H}}; nations tile the land and share exact vertices with neighbours; cities on land and inside their nation; rivers end at sea or lake.

If the JSON has a "terrain" plan, the code draws land, mountains, rivers, lakes, volcanoes, biomes and seaFeatures from it: they are left out below. Fix those through the plan (move a mass, widen it, move a river source), never by adding them back.

VALIDATION REPORT:
{{REPORT}}

CURRENT JSON:
{{JSON}}
