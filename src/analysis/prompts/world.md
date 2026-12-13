Convert the approved geography design into map geometry. Return ONE JSON object and nothing else (no markdown fences, no comments).

COORDINATES. x in 0..100 (left to right), y in 0..{{H}} (top to bottom), isotropic units, north is up. All polygons are arrays of [x,y] pairs, clockwise, simple (no self-crossing).

SCHEMA:
{{SCHEMA}}

HARD RULES (a validator will check them and reject violations):
- "land" polygons are the landmasses (25-60 vertices each, organic outlines). Tiny islands go in "islands" as discs {x,y,r}.
- Every city must be on land (or on the coast) and inside its nation's polygon. Every river must start on land and end at the sea (slightly beyond the coast) or in a lake. Lakes are on land. Ranges lie mostly on land.
- "nations": polygons that TILE the land: no gaps, no overlaps over land. Neighbouring nations must reuse the EXACT SAME vertices along the shared border. Polygons may extend beyond the coast and to the frame edge (they are clipped to the land). Borders are derived automatically from shared edges: do not draw them.
- Include EVERY named place from the story and the design: every city, river, lake, range, pass, sea, region. Use names exactly as in the story. "regions" are labels for areas on land (plains, deserts, forests); "seas" are labels placed in open water.
- Use "side" on every city to say where its label goes (right|left|above|below) so that labels do not collide with coast or neighbours.
- "biomes" should cover the land (they may overlap; later ones paint on top). Allowed types: {{BIOMES}}.
- "meta.suggestedStyle" must be one of: {{STYLES}}. "meta.language" is the story's language. Keep "meta.title" short and evocative, in the story's language.
- "rationale": 4-8 short lines of markdown explaining the physical/political logic.

FORMAT EXAMPLE (a different world; do not copy its shapes or names):
{{EXAMPLE}}

GEOGRAPHY DESIGN (follow it; fix its geometric mistakes silently):
{{DESIGN}}

The STORY given above is authoritative: its names and facts take priority over the design if they disagree.
