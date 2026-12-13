# `world.json` format

The contract between the analysis step (LLM) and everything downstream (validator, sketch, composer). You can write or edit it by hand.

**Coordinates**: map units, **isotropic**. `x` runs 0 → 100 (left → right). `y` runs 0 → `H` (top → bottom) where `H = 100 × height/width` of `meta.aspect` (16:9 → 56.25, 3:2 → 66.67, 1:1 → 100, 9:16 → 177.78). North is up. One unit is the same distance horizontally and vertically, so circles are circles.

| Key | Type | Notes |
|---|---|---|
| `meta` | object | `title`, `subtitle`, `language` (`pt-BR`, `en`, …: also picks the legend language), `aspect`, `seed` (changes coastline roughness), `suggestedStyle`, `artDirection` (English hint added to the paint prompt), optional `tintOpacity` (0.18), `legendLabels` (override legend texts) |
| `frame` | object | free notes (`latTop`, `latBottom`, `windNote`) — documentation only |
| `land[]` | `{id,name,polygon,roughness}` | landmass outlines, clockwise, simple. `roughness` 0.1 (smooth) … 0.35 (jagged) |
| `islands[]` | `{x,y,r,name?}` | small discs |
| `biomes[]` | `{type,polygon}` | painted in order, clipped to land. Types: `grassland farmland temperate_forest boreal_forest tropical_forest savanna mediterranean semi_arid desert badlands wetland tundra ice highland salt_flat` |
| `mountains[]` | `{name,path,width,snow,kind}` | `path` is a polyline along the crest; `kind`: `range` (high, jagged), `old` (low, rounded), `volcanic` |
| `volcanoes[]` / `hills[]` | `{x,y}` / `{x,y,rx,ry}` | |
| `rivers[]` | `{name,path,major}` | `path` goes **source → mouth**; the mouth must end at the sea (just past the coast) or in a lake |
| `lakes[]` | `{name,x,y,rx,ry,salt}` | ellipses |
| `nations[]` | `{id,name,color,status,polygon,labelAt?}` | `status`: `sovereign protectorate colony disputed`. Territories **tile the land**: neighbours share the exact same vertices on their common border and may extend past the coast (clipped to land). Borders are **derived** from shared edges |
| `cities[]` | `{id,name,x,y,capital,nation,side,sub?,reason}` | `side`: preferred label side; labels move automatically if they collide |
| `passes[]` | `{name?,x,y}` | mountain-pass marker |
| `seas[]` | `{name,x,y,size,rotation}` | label in open water; `size` large/medium/small |
| `regions[]` | `{name,x,y,rotation}` | label for an area on land (plains, desert…) |
| `borders[]` | `[[x,y],…]` | optional extra border lines (normally unnecessary) |
| `rationale` | markdown | why the map is the way it is |

Validation (`wmb check`) catches: self-crossing polygons, land with no nation / overlapping nations, cities in the sea or outside their nation, rivers with inland mouths, lakes off land, unknown biome types, bad colours, duplicate ids, colliding cities.

Minimal valid example: [`examples/vesper/world.json`](../examples/vesper/world.json) with its source story [`story.md`](../examples/vesper/story.md).
