Read the STORY given above and extract everything that has geographic, political or cartographic consequence. Return ONE JSON object and nothing else (no markdown fences).

Schema:
{
  "worldName": "string",
  "language": "BCP-47 code of the language the story is written in (pt-BR, en, es...)",
  "tone": "one line: genre and mood",
  "scale": "what the map should show (world / continent / region / city) and the approximate real-world scale implied",
  "mapFocus": "political|journey|regional: political when the story is about states, their borders and wars; journey when it follows a travel through wild or loosely held lands (a quest, a voyage); regional for a setting guide of one land",
  "nations": [
    { "id": "kebab-case", "territory": "the evidence that it rules land with a frontier (a border, a realm's edge, towns it holds), or null", "name": "exact name from the story", "status": "sovereign|protectorate|colony|disputed",
      "summary": "<=30 words", "landscape": "terrain/climate evidence from the story", "resources": ["..."],
      "relations": [ { "with": "nation id", "type": "borders|armed border|porous border|trade|war|protector|rival|isolated|other", "evidence": "short quote or paraphrase" } ] }
  ],
  "places": [ { "name": "exact name", "kind": "city|capital|region|river|lake|mountain|pass|sea|island|archipelago|peninsula|isthmus|bay|strait|delta|reef|shoal|current|trench|volcano|desert|forest|fort|ruin|temple|mine|battle|monument|oasis|tower|cave|port|other", "nation": "nation id or null", "setting": "valley|lake|lakeshore|river|coast|mountain|forest|plain|marsh or null: where the text says it stands (a town built ON a lake is lake, halls inside a mountain are mountain)", "shape": "what the text says about its shape or size, or null (a LONG narrow lake running north-south, a LONE mountain with nothing round it, a deep hidden valley)", "evidence": "short quote", "implied": "what the story implies about its position (e.g. 'on the northern coast')" } ],
  "routes": [ { "name": "exact name or null", "kind": "road|trail|rail|sea|river", "stops": ["place names in order"], "evidence": "short quote" } ],
  "events": [ { "what": "battle, disaster, founding, crossing... that happened at a place", "where": "place name or description", "evidence": "short quote" } ],
  "constraints": [ { "kind": "adjacency|route|climate|resource|isolation|distance|orientation|other", "strength": "hard|soft", "statement": "precise, testable statement (e.g. 'Nation A reached nation B by land through a jungle')", "evidence": "short quote" } ],
  "contradictions": [ "statements that cannot both be true, with quotes" ],
  "gaps": [ "important things the map needs that the story does not say (landmass shape, ocean names, latitude, etc.)" ],
  "suggestedStyle": "one of: {{STYLES}}",
  "artDirection": "English, at most 25 words: visual mood and climate cues for a painter"
}

Rules: a nation is a state or realm that rules land with a frontier. A people, a household, a lord's hall, a wizard's house, a monster's lair or an army is NOT a nation: list it as a place (city, fort, cave, region) instead. Be exhaustive on named places and relations: towns, forts, ruins, shrines, mines, battlefields, routes and anything else a reader could point to on a map, even if it is mentioned only once; quote sparingly (max 15 words per quote); do not invent anything here, only extract and flag gaps.

