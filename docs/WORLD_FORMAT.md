# `world.json` format

The contract between the analysis step (LLM) and everything downstream (validator, sketch, composer). You can write or edit it by hand.

**Coordinates**: map units, **isotropic**. `x` runs 0 → 100 (left → right). `y` runs 0 → `H` (top → bottom) where `H = 100 × height/width` of `meta.aspect` (16:9 → 56.25, 3:2 → 66.67, 1:1 → 100, 9:16 → 177.78). North is up. One unit is the same distance horizontally and vertically, so circles are circles.

| Key | Type | Notes |
|---|---|---|
| `meta` | object | `base` (set by `wmb import-base`: the image the coast was traced from), `title`, `subtitle`, `language` (`pt-BR`, `en`, …: also picks the legend language), `aspect`, `seed` (changes coastline roughness), `suggestedStyle`, `artDirection` (English hint added to the paint prompt), optional `tintOpacity` (0.18), `legendLabels` (override legend texts), `legend` (`"compact"`, the default, or `"full"` for the larger legend), `widthKm` (the map's width in kilometres: draws a scale bar), `ripples` (`false` leaves out the lines that echo the coast out at sea in the final map), `coverage` (set by `wmb analyze` and `wmb terrain`: `{places, onMap, missing: [{name, kind}], offMap: [...]}`, the story's places that are not on the map), `offMap` (places left off the map on purpose: names or `{name, reason}`; coverage lists them apart and the metric accepts them; `wmb analyze` keeps the list when it rewrites the world), `mapFocus` (`political journey regional`, set by `wmb analyze` from the digest: on a journey or regional map a nation with one town or none is an error), `creativity` (set by `wmb analyze`: `story`, the default, where a name the story does not give is an error; or `cocreate`, where the model may add places, marked `proposal`) |
| `frame` | object | free notes (`latTop`, `latBottom`, `windNote`) — documentation only |
| `land[]` | `{id,name,polygon,roughness}` | landmass **and island** outlines, simple polygons. `roughness` 0.1 (smooth) … 0.35 (jagged); traced coasts (`wmb import-base`) use 0.06 because they already have their detail |
| `islands[]` | `{x,y,r,name?}` | **legacy**: small discs. Still accepted, but they are painted as perfect circles and `wmb metrics` fails them; draw islands as small `land[]` polygons |
| `biomes[]` | `{type,polygon}` | painted in order, clipped to land. Types: `grassland farmland temperate_forest boreal_forest tropical_forest savanna mediterranean semi_arid desert badlands wetland tundra ice highland salt_flat` |
| `mountains[]` | `{name,path,width,snow,kind,face,rock,mist}` | `path` is a polyline along the crest; `kind`: `range` (high, jagged), `old` (low, rounded), `volcanic`, `escarpment` (the edge of a plateau: `path` runs along the top edge, drawn as an ink cliff line with hachures hanging toward `face`, a compass point for the low side, `s` by default; no peaks); optional `rock: "dark"` draws dark stone instead of warm sandstone, `mist: true` lays low cloud along the range in the final map |
| `volcanoes[]` / `hills[]` | `{x,y}` / `{x,y,rx,ry,name?,peak?,height?,snow?}` | a named hill is drawn as one worn peak with its name; `peak: true` (made by a terrain `peak` feature) is a lone mountain drawn as one great peak, `height` 0.5-1.2 |
| `rivers[]` | `{name,path,major,stream?}` | `path` goes **source → mouth**; the mouth must end at the sea (just past the coast), in a lake, or exactly on the path of the river it flows into (a tributary). `stream: true` marks the unnamed streams `wmb terrain` adds to every basin (drawn thinner) |
| `lakes[]` | `{name,x,y,rx,ry,salt}` | ellipses. `salt: true` is an endorheic lake (its river ends there): it may not touch the coast (error) and should lie at least 3 % of the map's width inland (warning). The sketch paints it as water inside a white salt crust |
| `nations[]` | `{id,name,color,status,polygon,labelAt?}` | `status`: `sovereign protectorate colony disputed`. Territories **tile the land**: neighbours share the exact same vertices on their common border and may extend past the coast (clipped to land). Borders are **derived** from shared edges |
| `cities[]` | `{id,name,x,y,capital,nation,side,sub?,setting?,reason}` | `side`: preferred label side; labels move automatically if they collide. `setting`: where the story puts it (`valley lake lakeshore river coast mountain forest plain marsh`); `check` reports a map that contradicts it |
| `passes[]` | `{name?,x,y}` | mountain-pass marker |
| `landmarks[]` | `{name,kind,x,y,setting?,reason?,proposal?}` | named point of interest with its own symbol. `proposal: true` (cities, landmarks, routes and regions of a co-created map): not in the story; the name is drawn with an asterisk, which the legend explains. `kind`: `fort ruin temple mine battle monument oasis tower cave port other`. Only `battle`, `port` and `other` may sit in the sea |
| `seaFeatures[]` | `{type,name?,polygons \| path,width?}` | what makes a coast hard to reach. `reef` and `shoal` are areas (`polygons`, a list of rings); `current` and `trench` are lines (`path`, `width`). Drawn in their own layer with legend rows; reefs and shoals are painted as shallow water, trenches as a soft gradient of deep water. `wmb terrain` makes them from the plan's `reef_belt`, `shoal`, `current` and `trench` features |
| `routes[]` | `{name?,kind,path,reason?}` | polyline. `kind`: `road trail rail` (mostly on land), `sea` (shipping lane, mostly on water) or `river` (a voyage on a river or across a lake; autofix lays each leg whose ends are on one river along that river). Named routes get a label along the path |
| `seas[]` | `{name,x,y,size,rotation}` | label in open water; `size` large/medium/small |
| `regions[]` | `{name,x,y,rx?,ry?,rotation}` | label for an area on land (plains, desert…); `rx`, `ry`: half-width and half-height of the land it names (units), which sets the size of the name |
| `borders[]` | `[[x,y],…]` | optional extra border lines (normally unnecessary) |
| `rationale` | markdown | why the map is the way it is |
| `terrain` | object | optional **terrain plan**: masses, ranges, rivers, typed features and climate from which `wmb terrain` draws the land, rivers and biomes. See below |

Validation (`wmb check`) catches: self-crossing polygons, land with no nation / overlapping nations, cities in the sea or outside their nation, rivers with inland mouths, lakes off land, salt (endorheic) lakes on or near the coast, names used by two features, unknown biome or landmark/route kinds, land routes drawn over water (and sea lanes over land), bad colours, duplicate ids, colliding cities.

**Density.** The validator also reports `emptyLand`: the share of land farther than 9 units from any named feature (city, landmark, region label, lake, volcano, pass, or a river, mountain or route path). A map that reads as "empty" usually scores above 15 %. When one empty patch is large (no feature within ~12.6 units), `check` warns and says where, so you can add a landmark, a region or a road there.

Minimal valid example: [`examples/vesper/world.json`](../examples/vesper/world.json) with its source story [`story.md`](../examples/vesper/story.md).

## Terrain plan (`terrain`)

Instead of drawing outlines, a world can describe its land and let the code draw it. Landmasses are spines with a width, ranges are spines with a height, rivers are named by their source, and everything else is a typed feature: `isthmus bay peninsula archipelago lake peak valley delta reef_belt shoal current trench biome`. A feature type outside this list is a validation error, so nothing the story names is dropped without a word. The full format, the generator and the status of each part are in [design/terrain-first.md](design/terrain-first.md).

The validator checks the land the code draws against the plan: a named mass that fuses with another land (an island joined to the mainland by a delta or a wide spine) is an error unless an `isthmus` joins them on purpose; land that runs off the frame is an error unless its mass sets `"beyondFrame": true` (the story's land goes on past the map); and a sea feature that runs mostly over land is an error (the map never draws currents, reefs, shoals or trenches over land).

`"coast": "keep"` draws relief, rivers, streams, climate and sea features on the world's existing `land[]` (an imported or approved coast) instead of drawing a new coast: masses are then optional, and landforms that would change the coast (`isthmus bay peninsula archipelago`) are ignored with a warning.

## Coast from an image (`wmb import-base`)

`wmb import-base <project> <image>` replaces `land[]` with the coastline of a PNG, JPEG or WebP that covers the whole map frame (a painting you approved, a scan, a sketch with a blue sea):

1. the image is resampled to a grid (`--columns`, default 800; use about the image width for small islands);
2. blue and teal pixels are water; water connected to the border is sea, enclosed water stays land (draw lakes in `lakes[]`);
3. land specks under 0.08 units² are ignored, the rest is traced with marching squares, smoothed and simplified;
4. each landmass keeps the name of the old landmass it covers; islands become small `land[]` polygons and `islands[]` is emptied.

Everything else in `world.json` is kept, so the usual order is: import the base, then place or check nations, cities and rivers on top of it (`wmb check`). `wmb art --from-base` then paints from the base image itself instead of the sketch, with the guide still pinning the coast.
