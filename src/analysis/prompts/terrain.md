TERRAIN PLAN (this overrides the rules above about land, islands, mountains, rivers, lakes and biomes).
Do not draw the physical geography as coordinates: describe it in a "terrain" plan and the code draws it, with a heightmap, the coast as its level curve, rivers that follow its slopes, and biomes from climate. Leave "land", "islands", "mountains", "volcanoes", "rivers", "lakes", "biomes" and "seaFeatures" as empty lists: the code fills them in. Nations, cities, passes, seas, regions, landmarks and routes are still yours. Place them on the masses of your plan. Nation polygons may run past the coast, because they are clipped to the land.

{{PLAN}}

How to write a good plan:
- A mass is a landmass: a spine (the line along its middle) and a width (one value, or one per spine point to make it narrow or wide). Give spines 3-6 points that bend: a straight spine gives a sausage. `rough` (0-1) is how broken the coast is. Small islands are masses with a one-point spine and a width of 2-6.
- Ranges are crests over the land (height 0.3-1). They also decide where it rains: wet on the windward side, dry behind. Bend their spines; real ranges are never ruler-straight (the code also bows and wanders every range between its ends; `"straight": true` only for a fault scarp or a rift wall the story says is straight).
- Rivers are given by their source. They find their own way downhill to the nearest sea, or to `mouth` if you give it (a coast point, or a point inside a lake feature), or to the river named in `into`. Use the same names as the story.
- Use a typed feature for everything the story names that is not a mass, a range or a river: isthmus, bay, peninsula, archipelago, lake, delta, and the sea features reef_belt, shoal, current and trench, which make isolation visible. Use `biome` to force farmland around a capital or a salt flat. A feature type outside this list is an error. Give features the story's names.
- climate.latTop and latBottom are the latitudes of the top and bottom edges. Winds, rain shadows and biome belts follow from them.

Example plan (a different world, shapes only):
"terrain": { "masses": [ { "id": "north", "name": "Norland", "spine": [[18,14],[40,10],[62,15],[80,12]], "width": [10,16,14,8], "rough": 0.55 }, { "id": "isle", "spine": [[12,42]], "width": 5 } ], "ranges": [ { "name": "Grey Teeth", "spine": [[30,8],[40,12],[52,11]], "height": 0.9, "width": 2.5, "snow": true } ], "rivers": [ { "name": "Long River", "source": [44,13], "major": true } ], "features": [ { "type": "delta", "river": "Long River", "channels": 5, "width": 3 }, { "type": "reef_belt", "around": "isle", "distance": 2, "name": "Teeth Reefs" }, { "type": "current", "path": [[2,30],[20,36],[40,34]], "name": "Cold Drift" } ], "climate": { "latTop": 62, "latBottom": 30 } }

