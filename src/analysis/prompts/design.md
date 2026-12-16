Design the geography for this world. Write a structured Markdown document in {{DOC_LANG}} that a human can review and edit. It will later be converted mechanically to map geometry, so be numeric and explicit.

MAP FRAME. The map is {{ASPECT}}: x runs 0..100 left to right, y runs 0..{{H}} top to bottom. One unit is the same distance horizontally and vertically (isotropic). North is up. Give every position as (x, y).

Use these sections:

1. **Framing**: what the map shows, latitude range (top/bottom), where the equator is (if in view), prevailing winds and ocean currents, rough scale (km per 10 units).
2. **Constraint check**: list each HARD constraint from the digest and say how the design satisfies it. List contradictions and how you resolved them (and say it was your choice).
3. **Tectonics and relief**: plates, boundaries, resulting ranges (name, polyline of 4-8 points, width, snow yes/no, young/old), volcanoes, hills, plateaus.
4. **Landmasses**: for each continent/island: name, outline as 25-50 vertices (clockwise, simple, organic, NOT resembling a real continent), leaving at least 3 units of sea to the frame unless the land is meant to continue beyond it. Small islands: outline too (6-15 vertices, elongated, never round), and for a chain, the direction it runs.
5. **Climate and biomes**: biome zones as polygons (allowed types: grassland, farmland, temperate_forest, boreal_forest, tropical_forest, savanna, mediterranean, semi_arid, desert, badlands, wetland, tundra, ice, highland, salt_flat), each justified by latitude/wind/rain shadow. Polygons may extend past the coast (they are clipped to land). They should cover the land.
6. **Water**: rivers (name, polyline source -> mouth, 5-10 points, mouth just beyond the coast), lakes (x, y, rx, ry, salt?), seas/gulfs/straits and their label positions (in open water).
7. **Resources**: what is where and why.
8. **Nations and borders**: for each nation, the territory polygon. Territories must TILE the land with no gaps and no overlaps; neighbours share the EXACT same vertices along their common border; polygons may extend past the coast into the sea (clipped later); an island group can be one polygon around its islands. Explain why each border runs where it does (river, ridge, desert, treaty). If no state holds land in the mapped area (an uninhabited island, a wilderness, a frontier nobody rules), say so and draw no nation: a map without borders is better than a placeholder state. Name the land itself as a region instead.
9. **Settlements**: every named city from the story plus the extra ones the geography needs (aim for 4-7 per major nation; none need be invented where nobody lives). For each: name, (x, y), nation, capital?, and the REASON it is there. Mark invented cities as *(proposal)*.
10. **Landmarks**: forts, ruins, temples and shrines, mines, battlefields, monuments, oases, towers, caves, notable ports. For each: name, kind (fort, ruin, temple, mine, battle, monument, oasis, tower, cave, port, other), (x, y), and why it is there. Every place and event of the story that is not a city belongs here.
11. **Routes**: the roads, trails, railways, sea lanes and river routes the story uses or implies (trade, invasion, smuggling, pilgrimage, exile). For each: name (if any), kind (road, trail, rail, sea, river: a voyage by boat, raft or barrel down a river or across a lake, which follows that river), polyline of 3-10 points through the places it connects. Land routes follow valleys and passes and avoid crossing ranges except at passes; sea lanes stay in water. Draw few sea lanes: only the voyages a reader must follow (at most 3-4 on a map), never one per boat trip; a short crossing inside a bay, a drift or a departure is told by a landmark or a label instead. Lanes do not run side by side or hug the coast for long.
12. **Narrative reading**: chokepoints, invasion routes, smuggling routes, where the story's conflicts physically happen, and one-line hooks.
13. **Density check**: a finished map has no large blank interiors. Name the emptiest areas of your design and fill each one with what the story and the geography justify: a secondary town, a landmark, a region or forest name, a route. Aim for no point of land more than about 9 units from a named feature, and mark every such addition *(proposal)*.
14. **Style**: the style id and art direction.

Mark everything you invented that the story did not state with *(proposal)*. Check your geometry: no city in the sea, rivers end at sea/lake, ranges are chains, borders tile.

DIGEST (extracted from the story):
{{DIGEST}}

Use the STORY given above for names and nuance.
