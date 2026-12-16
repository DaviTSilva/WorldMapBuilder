Convert the approved geography design into map geometry. Return ONE JSON object and nothing else (no markdown fences, no comments).

COORDINATES. x in 0..100 (left to right), y in 0..{{H}} (top to bottom), isotropic units, north is up. All polygons are arrays of [x,y] pairs, clockwise, simple (no self-crossing).

SCHEMA:
{{SCHEMA}}

HARD RULES (a validator will check them and reject violations):
- "land" polygons are the landmasses (25-60 vertices each, organic outlines). Islands are small "land" polygons too (6-15 vertices, elongated and irregular, never round). "islands" discs {x,y,r} are only accepted from old files: they are painted as perfect circles.
- Every city must be on land (or on the coast) and inside its nation's polygon, if it has one. Every river must start on land and end at the sea (slightly beyond the coast), in a lake, or exactly on the path of the river it flows into (tributaries). Lakes are on land. Ranges lie mostly on land.
- "nations": polygons that TILE the land: no gaps, no overlaps over land. Neighbouring nations must reuse the EXACT SAME vertices along the shared border. Polygons may extend beyond the coast and to the frame edge (they are clipped to the land). Borders are derived automatically from shared edges: do not draw them. When the design has no state on the map (a journey or regional map whose realms have no stated frontier), return "nations": [] and leave each city's "nation" empty; never invent a placeholder nation ("unclaimed", "no man's land") to fill the land, and never promote a people, a hall or a lair to a nation.
- Include EVERY named place from the story and the design: every city, river, lake, range, pass, sea, region. Use names exactly as in the story. "regions" are labels for areas on land (plains, deserts, forests): give each its centre (x, y) and the half-width and half-height (rx, ry) of the land it names, from the design; its name is set as large as that area. Regions do not overlap by much (a small one inside a large one is fine). "seas" are labels placed in open water.
- "landmarks" are point features that are not cities (forts, ruins, temples, mines, battlefields, monuments, oases, towers, caves, ports); "kind" must be one of: fort, ruin, temple, mine, battle, monument, oasis, tower, cave, port, other. Include every landmark and every story event that has a place.
- "routes" are roads, trails, railways ("rail"), sea lanes ("sea") and river routes ("river": a voyage on a river or across a lake, drawn along that river; the code lays it on the river's drawn course) as polylines through the places they connect. Land routes stay on land and cross ranges only at passes; sea lanes stay in water. Keep sea lanes few (at most 3-4, the voyages that matter): every dashed lane competes with the coast, the currents and the names.
- On a political or regional map, leave no large blank interior: every point of land should be within about 9 units of a named feature (city, landmark, river, range, route). A validator reports the emptiest spot. Never invent a region name only to fill space: wild land the story leaves unnamed may stay unnamed.
- Give every city and landmark the story sets somewhere its "setting" (valley, lake, lakeshore, river, coast, mountain, forest, plain, marsh), and put it where that is true: the validator checks it against the land the code draws.
- Use "side" on every city and landmark to say where its label goes (right|left|above|below) so that labels do not collide with coast or neighbours.
- "biomes" should cover the land (they may overlap; later ones paint on top). Allowed types: {{BIOMES}}.
- "meta.suggestedStyle" must be one of: {{STYLES}}. "meta.language" is the story's language. Keep "meta.title" short and evocative, in the story's language.
- "rationale": 4-8 short lines of markdown explaining the physical/political logic.

{{TERRAIN}}FORMAT EXAMPLE (a different world; do not copy its shapes or names):
{{EXAMPLE}}

GEOGRAPHY DESIGN (follow it; fix its geometric mistakes silently):
{{DESIGN}}

The STORY given above is authoritative: its names and facts take priority over the design if they disagree.
