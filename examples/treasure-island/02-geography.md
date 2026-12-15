# Treasure Island: Geography Design

## 1. Framing

- **What the map shows:** Treasure Island, Skeleton Island and the waters around them. This is a regional chart of one island. England (Bristol, the Admiral Benbow, London), Savannah and the Spanish-American gulf port are off the map. They appear only as margin pointers in §10.
- **Frame:** x 0–100 (west to east), y 0–66.667 (north to south). North is up and the scale is the same in both directions.
- **Scale:** 10 units ≈ 2.7 km (≈ 1.7 mi). The whole frame is about 27 × 18 km.
  - The island runs north–south from y 6.8 to y 61.2: 54.4 units ≈ 14.7 km ≈ **9.1 mi long**.
  - Across the Spy-glass (y 33) it runs x 31.2 to 63.3: 32 units ≈ 8.6 km ≈ **5.3 mi across**.
- **Latitude:** the narrator deliberately withholds the bearings. For rendering only I use a nominal frame of top ≈ 22.16° N and bottom ≈ 22.00° N *(proposal)*. This puts the island in the northern trade-wind belt, warm enough for fever and nutmeg yet with pines and live-oaks. The equator is not in view.
- **Prevailing wind:** the north-east trade ("we had run up the trades"). Close to the island, daytime sea breezes and light, variable south and south-east airs carry fog banks. On the day of the North Inlet run the wind backed into the west.
- **Currents:**
  - **South Race** *(proposal name)* runs west along the south coast.
  - **West Coast Set** *(proposal name)* runs north up the whole west coast.
  - Tidal ebb in the anchorage runs west across the basin, then south and out through the straits.
  - Heavy surf beats on the whole outer coast.

## 2. Constraint check

| # | Hard constraint | How the design satisfies it |
|---|---|---|
| 1 | Island about 9 × 5 mi, shaped like a fat dragon standing up | 54.4 × ~32 units ≈ 14.7 × 8.6 km. The long axis is north–south ("standing up"). The head is the rocky northern point under Foremast Hill. The fat chest/forelimb is the north-east lobe with North Inlet and the two-pointed hill. The haunches are the south-west (Mizzenmast, Haulbowline). The foot and claws are the spit and Skeleton Island in the south-east. The snout tip is Cape of the Woods. |
| 2 | Spy-glass is the tallest hill, near the centre | Summit at (41, 33). The island's centroid is about (46, 34). Height ≈ 305 m (1,000 ft), more than 250 ft above the next hill. |
| 3 | Foremast, Spy-glass and Mizzenmast stand in a north–south row | (42.5, 13.5) → (41, 33) → (36.5, 55.5): one chain trending slightly south-south-west. |
| 4 | Two red crosses in the north, bulk of treasure in the south-west | North cache, bar silver: (47, 13.5). Arms cache: (37.5, 17) *(proposal placement)*. Bulk of treasure at the tall tree: (37, 49.5), in the south-west quadrant. |
| 5 | Skeleton Island lies E.S.E. and by E. of the tall tree | The bearing from the tall tree (37, 49.5) to Skeleton Island's "tooth" (59, 53.8) is 101.1°. E.S.E. by E. is 101.25°. ✓ The second bearing, Spy-glass shoulder (39.2, 39.6) at "a point to the N. of N.N.E." (11.25°), measures 12.5°. ✓ |
| 6 | Anchorage between the mainland and Skeleton Island, reached through straits round the south-east corner | The basin spans x 47–61.7 and y 42–51. The Straits run from (52, 56.5) to (52.2, 61.5), between the mainland's south-east shore (x ≈ 50) and Skeleton Island's west shore (x ≈ 54). |
| 7 | A sandy spit encloses the anchorage on the east and joins Skeleton Island at half-water | The spit runs x 61.6–64, y 39–50.2. The Half-water Bar is a 0.7-unit gap at (62.3, 50.5) between the spit tip and Skeleton Island. |
| 8 | Haulbowline Head at the south-west end, Cape of the Woods north of it on the west coast | Head at (29.5, 59.8). Cape at (25, 45). |
| 9 | Current runs west along the south coast, then north up the west coast | South Race and West Coast Set (§1, §6). The coracle drift in §11 follows them. |
| 10 | Two-pointed hill and Ben Gunn's cave at the north-east angle | Hill ridge from (53.5, 27.5) to (59.5, 30.8), on the north-east lobe. Cave at (59, 30), on the seaward slope above Rum Cove. |
| 11 | North Inlet's entrance runs east–west, with a wreck at its southern end | The entrance channel runs east–west from (63, 17.8) to (54, 17.8). The inlet then turns south as a narrow river estuary down to y 27.8. The wreck is at (51.4, 26.4). |
| 12 | Plateau west of the anchorage, from the Spy-glass shoulder south to Mizzenmast, tilting west | Plateau polygon spans y 40–53.5 and x 31–46, at 60–90 m. It drains west by Plateau Brook to the Western Bay. |

**Soft constraints**
- **Stockade:** on a knoll inland of the anchorage, at (56, 39.5), with a spring. ✓
- **Heat and fever:** the grey woods and steaming fens are placed in §5. ✓
- **Surf:** surf on every outer coast. ✓
- **Course from England:** ran up the trades, then S.S.W. (approach lane in §11). ✓
- **Rum Cove → North Inlet ≈ 3 mi:** ✓ about 4 mi by the boat lane.
- **Anchorage → North Inlet by sea, 8–9 mi:** my lane measures about 12 mi. This is *my choice*: the north-east placement of the hill and inlet is a hard constraint and wins. The narrator's figure is read as a rough count by a tired rower.

**Contradictions resolved (my choice)**
1. *"Island away to the south-west" while "heading S.S.W." and clearing it on the east.* The island was first sighted south-west. Smollett then laid her "a couple of points nearer the wind", so she passed down the east side. The approach lane in §11 bends to show this.
2. *Treasure "in the south-west", but the party struck "north-west across the island".* The party landed at the river mouth, climbed south-west onto the plateau to the skeleton at (42.5, 53), and from there walked north-west along the plateau top to the third tall tree. The tree stays in the south-west quadrant.

## 3. Tectonics and relief

- **Plates:** one, an old oceanic plate. There is no active boundary in the frame. The island is the eroded remnant of an extinct volcanic centre *(proposal)*. The "spires of naked rock" are volcanic necks. The Spy-glass's flat, sheer top ("like a pedestal") is a capped lava plug.
- **Volcanoes:** none active. The Spy-glass is an extinct plug *(proposal)*.

| Range | Polyline | Width | Snow | Age | Notes |
|---|---|---|---|---|---|
| Foremast Hill | (39.5,10.5) (42.5,13.5) (44,17) (43.5,21) | 4 | no | old | ≈ 200 m. The "rocky hill that ends the island on the north". |
| The Spy-glass | (42.5,24) (41.5,28.5) (41,33) (40,37) (39.2,39.6) | 6 | no | old | ≈ 305 m, flat-topped, sheer. The western cliffs fall toward the sea. The south end is the "Spy-glass shoulder". |
| Mizzenmast Hill & Haulbowline | (40,54) (36.5,55.5) (33,57) (30,59.3) | 4 | no | old | ≈ 180 m. Rough and cliffy. It ends in 12–15 m cliffs at Haulbowline Head, fringed with fallen rock. |
| Two-pointed hill | (53.5,27.5) (55.5,28.3) (57.5,30) (59.5,30.8) | 3.5 | no | old | ≈ 170 m. Twin craggy peaks at (55.5, 28.3) and (57.5, 30). Ben Gunn's cave is on its seaward slope. |

- **Plateau:** polygon (33,40) (45,40.5) (46,46) (45.5,52.5) (39,53.5) (31,48). It stands 60–90 m (200–300 ft) high and tilts west.
- **Hills and crags:**
  - East Hummock at (50.5, 11.5).
  - Black Crag "with the face on it" at (47, 12.3).
  - Skeleton Island's "tooth" at (59, 53.8), ≈ 40 m.
  - The stockade knoll at (56, 39.5), ≈ 15 m.

## 4. Landmasses

### Treasure Island
50 vertices, clockwise from the northern point:

(39.0,7.4) (42.5,6.8) (53.0,9.0) (57.0,8.6) (60.5,10.0) (62.5,13.0) (63.0,16.4) (58.0,16.7) (54.5,16.3) (50.8,17.2) (49.6,21.0) (49.9,25.0) (50.8,27.8) (52.5,27.3) (53.3,23.5) (53.8,19.8) (57.5,19.5) (63.5,19.2) (64.5,23.0) (65.2,31.0) (63.3,33.0) (64.6,35.5) (63.8,39.0) (64.0,43.0) (62.8,50.2) (61.6,50.0) (61.8,43.0) (59.5,41.6) (56.5,42.6) (53.0,43.5) (49.5,44.0) (46.5,45.8) (48.6,51.5) (49.8,55.0) (50.4,58.5) (48.5,60.5) (44.0,61.0) (34.0,61.2) (29.5,59.8) (29.0,54.0) (31.0,51.0) (28.5,47.5) (25.0,45.0) (26.5,42.0) (29.5,40.5) (31.0,36.0) (31.5,27.0) (32.0,18.0) (34.5,13.0) (36.5,9.5)

How the outline is built:
- Vertices 7–18 cut **North Inlet** into the coast: an east–west entrance channel about 3 units wide, then a southward arm about 3.5 units wide.
- Vertices 23–27 form **the spit**.
- Vertices 27–33 form the anchorage's north and west shores.
- Vertices 33–35 form the mainland side of the Straits.

### Skeleton Island
10 vertices, elongated east–west, clockwise:

(55.5,51.6) (59.0,51.0) (61.8,50.9) (63.6,52.2) (63.0,54.6) (61.0,56.6) (58.0,58.0) (55.2,57.6) (53.6,55.6) (53.2,53.0)

### Sea-lion Rocks *(proposal)*
6 vertices, a low elongated reef off Haulbowline Head running east–west:

(25.2,61.0) (26.6,60.6) (28.0,61.2) (27.6,62.0) (26.0,62.2) (25.0,61.7)

All land keeps at least 4.4 units of sea to the frame.

## 5. Climate and biomes

Polygons are listed in **paint order**: a later polygon overrides an earlier one. All are clipped to land.

| # | Type | Polygon | Justification |
|---|---|---|---|
| 1 | tropical_forest | (20,2) (72,2) (72,64.5) (20,64.5) | Base layer: the "grey, melancholy woods" of live-oak, pine and nutmeg, fed by humid trade-wind air. This covers Cape of the Woods' "tall green pines" and the firs around the stockade. |
| 2 | savanna | (22,12) (38,13) (40,20) (37,30) (22,31) | **Dwarf-Pine Barrens** *(proposal name)*: "low, sandy country, sparsely dotted with dwarf pines" on the north-west coast, in the lee of the Mast Hills and drained by sand. |
| 3 | savanna | (48,33.5) (55,33) (55.5,37.5) (49,39) | The "open piece of undulating, sandy country, about a mile long", with pines and contorted oaks, that Jim crossed. |
| 4 | savanna | (33,40) (45,40.5) (46,46) (45.5,52.5) (39,53.5) (31,48) | The plateau: pines wide apart, nutmeg and azalea, "open spaces baked in the hot sunshine". Thin soil on the tilted cap. |
| 5 | wetland | (45,40.5) (54.5,40.5) (55.5,44.5) (45,47) | The reedy fen where two rivers soak into the anchorage, with "poisonous brightness" and fever. |
| 6 | semi_arid | (60,40.5) (67,40.5) (67,51.5) (60.5,51.5) | The spit: low sand and knee-deep scrub, salt-blasted by surf. |
| 7 | semi_arid | (52.5,50.5) (66,50.5) (66,60) (52.5,60) | Skeleton Island: rock, sand and scrub. |
| 8 | highland | (37,8) (47,9) (47.5,21) (40,22) | Foremast Hill: bare rock spires. |
| 9 | highland | (37,23) (46,23) (46.5,34) (42.5,40.5) (36,40) (30,36) (30,30) | The Spy-glass and its western cliffs. |
| 10 | highland | (28,52) (41,52.5) (42,57) (37,63) (27,62) | Mizzenmast Hill and Haulbowline Head, "bare and dark". |
| 11 | highland | (52.5,26.5) (60.5,27) (62.5,32) (57.5,33) (53,30.5) | The two-pointed hill, where the goats are "mastheaded". |

## 6. Water

### Rivers

| Name | Polyline (source → mouth) |
|---|---|
| Marsh River *(proposal name)*: the western, "nearest of the little rivers" | (45,34) (46.5,37) (47.5,40) (48.5,42.5) (49.0,44.8) |
| Two-Peak Stream *(proposal name)*: "the most easterly of the rivers", rising on the two-pointed hill | (56,30.5) (55.5,33) (54,36) (53.2,39.5) (52.8,42) (52.9,44.3) |
| Inlet River *(proposal)*: North Inlet is "the estuary of a river" | (44,22.5) (45.5,25.5) (47.5,28.5) (49.5,29.5) (51,28.6) (51.6,27.0) |
| Plateau Brook *(proposal)*: follows the westward tilt | (38,45) (35,46.5) (32,47.5) (29.5,48.2) (28.3,48.6) |

- **Streamlet at the stockade:** a short rill from the spring (the "kettle") at (56, 39.5) into the fen. It is too small to draw as a river.
- **Lakes:** none. The only standing water is the clear pool in Ben Gunn's cave, a point feature.

### Seas, gulfs and straits
All label positions are in open water.

| Name | Label (x, y) |
|---|---|
| Captain Kidd's Anchorage | (55, 47) |
| The Straits | (52, 58) |
| Half-water Bar | (62.3, 50.6) |
| North Inlet | (51.6, 22) |
| North Inlet Heads (entrance) | (60, 18) |
| Rum Cove | (66.5, 33) |
| Western Bay ("that western bay") | (21, 50) |
| Haulbowline Sands *(proposal)*: the "long stretch of yellow sand" | (25.5, 55.5) |
| West Coast Set (current) *(proposal)* | (16, 38) |
| South Race (current) *(proposal)* | (40, 64.5) |
| The Trade-Wind Sea *(proposal)* | (84, 38) |
| Surf Coast *(proposal)* | (70, 25) |

## 7. Resources

- **Treasure:**
  - Flint's gold and coin, originally under the tall tree (37, 49.5), now in Ben Gunn's cave (59, 30).
  - Bar silver in the north cache (47, 13.5).
  - Arms in the second northern cache (37.5, 17).
- **Fresh water:**
  - The stockade spring, the reason the log-house stands there.
  - The cave spring, healthier ground "clear of malaria".
  - The two anchorage rivers, brackish and fevered near their mouths.
- **Food:**
  - Wild goats on the two-pointed hill and the hill crags.
  - Oysters on the anchorage flats.
  - Berries.
  - Salt goat cured in the cave.
- **Timber:** pines and firs on the land side of the stockade, felled to build the log-house. Live-oaks toward the sea.
- **Spices:** nutmeg on the plateau.
- **Careening:** the sheltered, clean-sand anchorage is "no better place in these waters" for careening and cleaning ships.
- **Wildlife:** sea lions at Haulbowline Head.

## 8. Nations and borders

**No nation holds land in the mapped area.** Treasure Island and Skeleton Island are unclaimed and uninhabited, apart from a marooned man and, at the end, three marooned mutineers. Smollett's Union Jack on the log-house is a ship's ensign, not a claim. **No territory polygons are drawn.**

The land is named as regions instead. Label positions:

| Region | Label (x, y) |
|---|---|
| Treasure Island | (46, 34) |
| The Plateau | (39, 45) |
| The Marsh (the fen) | (49, 42) |
| The Spit | (62.9, 45) |
| Cape of the Woods | (27.5, 43.5) |
| Dwarf-Pine Barrens *(proposal)* | (35.5, 24) |
| Grey Woods *(proposal)* | (48, 31) |

England, Spain and Spanish America lie off-map. They are referenced only by the margin pointers in §10.

## 9. Settlements

**None on the map.** Nobody lives on the island except Ben Gunn, whose cave is listed in §10. The pirates' camp and the stockade are temporary and are also in §10.

The story's named towns are off-map and are not placed as cities:
- Bristol (with the Old Anchor Inn and Silver's Spy-glass tavern), London, the Admiral Benbow, the hamlet and the Royal George are in England.
- Savannah.
- The Spanish-American gulf port.

They appear only as the directional pointers in §10.

## 10. Landmarks

| Name | Kind | (x, y) | Why there |
|---|---|---|---|
| Stockade & log-house | fort | (56.0, 39.5) | Knoll with a spring, cleared of timber, inland from the anchorage's north shore and east of the river mouths. Site of the bombardment and the assault from the north. |
| Ben Gunn's cave | cave | (59.0, 30.0) | Seaward slope of the two-pointed hill. Dry, healthy, with a spring. The treasure was moved here. |
| Rum Cove landing | port | (62.6, 33.0) | Nearest beach to the cave, about a mile below it. Treasure was piled here for the boats. |
| White Rock & Ben Gunn's coracle hollow | other | (62.8, 47.8) | High white rock far down the spit, with a goat-skin tent in the dell below. Jim launched from here. |
| Flint's tall tree & empty pit | other | (37.0, 49.5) | Giant pine on the plateau, the "bulk of treasure" cross. |
| Ambush at the pit | battle | (38.0, 48.6) | Doctor, Gray and Ben Gunn fire from the nutmeg trees. |
| Flint's skeleton pointer | other | (42.5, 53.0) | Bones laid pointing along the E.S.E. line *(proposal placement)*. |
| Where the voice cried "Darby M'Graw" | other | (41.0, 51.5) | The rest spot with the wide prospect *(proposal placement)*. |
| North cache: bar silver (red cross) | other | (47.0, 13.5) | Ten fathoms south of the Black Crag, by the trend of the East Hummock (50.5, 11.5). |
| Arms cache: second northern cross | other | (37.5, 17.0) | Second north cross *(proposal placement)*. |
| Wreck in North Inlet | ruin | (51.4, 26.4) | Old three-master, overgrown, at the inlet's southern end. |
| Hispaniola beached; Israel Hands dies | battle | (52.6, 26.0) | Southern beach of North Inlet, just below high water. |
| Green dell: Tom and Alan killed | battle | (47.5, 41.0) | Beside the marsh, ringed with trees. |
| Mutineers' camp & bonfire | other | (50.5, 42.6) | Among the marshes by the river mouth. |
| Gig landing | port | (49.8, 43.3) | Where the gigs lay, "hard by where the river runs in". |
| Jolly-boat swamped | other | (55.0, 43.6) | The doctor's overloaded boat sank in shallow water near the landing point. |
| Captain Kidd's Anchorage berth: Jim cuts the cable | port | (51.5, 50.0) | Anchored as on the chart, about a third of a mile from each shore. |
| Ben Gunn meets Jim | other | (54.0, 32.5) | Foot of the two-peaked hill. |
| Ben Gunn's "cetemery" | other | (52.5, 35.5) | Burial mounds under the trees on the walk toward the stockade. |
| Spy-glass lookout | tower | (41.0, 33.0) | The pirates kept a lookout here while cleaning ships. |
| Spy-glass shoulder | other | (39.2, 39.6) | Bearing mark, "a point to the N. of N.N.E." |
| Sentry post on the hill shoulder | tower | (57.0, 32.0) | Single sentry guarding the cave camp *(proposal placement)*. |
| Sea-lion haul-out, Haulbowline Head | other | (29.8, 59.4) | Fallen-rock ledges where the sea lions lie. |
| Marooners' spit: last sight of the mutineers | other | (61.0, 20.2) | South lip of North Inlet as the Hispaniola stood out *(proposal placement)*. |
| North-East Point | other | (59.0, 11.5) | The corner the Hispaniola rounded to run down to North Inlet *(proposal name)*. |
| → England: Bristol, the Admiral Benbow, London, Execution Dock (far north-east) | other | (95.0, 5.0) | Off-map pointer *(proposal)*. |
| → Spanish-American gulf port: Silver's escape (west) | other | (4.0, 26.0) | Off-map pointer *(proposal)*. |
| → Savannah: where Flint died (north-west) | other | (4.0, 4.0) | Off-map pointer *(proposal)*. |

## 11. Routes

| Name | Kind | Polyline |
|---|---|---|
| Hispaniola's approach (S.S.W., keeping east, then warped in round the corner) | sea | (98,2) (84,12) (72,26) (67.5,38) (67,55) (62,60.5) (52.2,61.5) (52,56.5) (51.5,50) |
| Coracle drift (ebb out the Straits, South Race, then West Coast Set) | sea | (51.5,50) (52,56.5) (52,62.5) (40,64.5) (28,64.5) (23,60) (21.5,52) (21,46) (20.5,41) |
| Jim and Hands' run to North Inlet | sea | (20.5,41) (24,32) (27,20) (32,5.5) (41,3.5) (60,5.5) (66.5,11) (66,17.8) (57,18) (51.6,24.5) |
| The gig run (anchorage to North Inlet, past the cave) | sea | (49.8,44.8) (51.5,50) (52,56.5) (52.2,61.5) (62,60.5) (67,55) (67.5,38) (67,28) (66,17.8) (59,18) |
| Treasure ferry (Rum Cove to the Hispaniola) | sea | (64.4,33.2) (67,28) (66,17.8) (58,18) |
| Departure (to Spanish America and home to Bristol) | sea | (58,18) (66,17.8) (66.5,11) (60,5.5) (41,3.5) (25,6) (10,14) (2,24) |
| Treasure-hunt trail | trail | (49.0,43.2) (45.5,46.5) (44.5,49.5) (42.5,53.0) (41.0,51.5) (39.3,50.5) (37.0,49.5) |
| The doctor's diagonal (cave to tall tree) | trail | (59,30) (56,33.5) (51.5,36.5) (47.5,39.5) (44,42) (40.5,45.5) (38,48.6) |
| Jim's first run ashore | trail | (49.8,43.3) (49.5,40.5) (51,37) (53,34) (54,32.5) |
| Ben Gunn's path to the stockade | trail | (54,32.5) (52.5,35.5) (54.5,37.5) (56,39.5) |
| Jim's walk home from North Inlet (round the hill's lower spurs, wading the stream) | trail | (51.8,28.5) (53,31) (55.6,32.4) (57.5,35.5) (57.2,39) |
| Jim's slip to the White Rock (down the sea side of the spit) | trail | (56,39.5) (60.5,38.5) (63.2,40) (63.4,44.5) (62.8,47.8) |

## 12. Narrative reading

- **Chokepoints:**
  - **The Straits:** the only deep entry to the anchorage. The ebb pours through them, so whoever holds them holds the ship.
  - **North Inlet Heads:** narrow, shoal and running east–west. They need a skilled pilot.
  - **The Half-water Bar:** a tide-gated footpath between the spit and Skeleton Island.
- **The siege ground:** the marsh, the river mouths and the stockade knoll. The pirates hold the fen and the boats. The loyal party holds the spring and the high ground. The north side faces the thickest woods, so the attack comes from there. The ship's Long Tom bombards across the anchorage from the berth.
- **The secret highway:** Ben Gunn's world. It runs along the White Rock, the Grey Woods and the cave, and its coracle and goat paths sit outside both camps.
- **The decoy:** Flint's chart sends the hunt south-west to an empty pit. The real gold sits north-east, a full diagonal away.
- **Escape lanes:** the West Coast Set carries anything adrift north, which is how a cut cable becomes a stolen ship. Departure goes west toward Spanish America, where Silver slips away.
- **Hooks:**
  - The bar silver and arms still lie under the north crosses.
  - Three maroons still haunt the Mizzenmast crags.
  - "Pieces of eight!" still rings over the Half-water Bar.

## 13. Density check

The emptiest areas and what fills them (all *(proposal)*):

| Empty area | Fill |
|---|---|
| North-west lowlands | Dwarf-Pine Barrens label (35.5, 24) and the arms cache (37.5, 17) |
| Between Foremast and the inlet | **Inlet Woods** label (46, 20) and the Inlet River |
| Spy-glass western slopes | **Spy-glass Cliffs** label (33, 33) |
| Between the Spy-glass and the two-pointed hill | Grey Woods label (48, 31) |
| East coast between Rum Cove and North Inlet | **Goat Crags** label (60.5, 23.5) |
| South shore behind the Straits | **Mizzen Woods** label (44, 57.5) |
| North-east corner | North-East Point (59, 11.5) and the East Hummock (50.5, 11.5) |

With these additions, no point of land is more than about 8 units from a named feature.

## 14. Style

- **Style id:** `fantasy-parchment`
- **Art direction:** an aged treasure-map parchment with faded sepia coasts and hatched cliffs.
  - Mark Flint's three crosses in **red ink**, with the neat-hand note "Bulk of treasure here" beside the south-west cross.
  - Woods are grey-green stipple; pine spires are drawn as small upright glyphs.
  - Fill the fens and anchorage edges with sickly yellow-green wash.
  - Run white surf hatching around every outer coast. The flat-topped Spy-glass stands as the tallest hill-glyph.
  - Draw dotted rhumb lines for the two bearings from the tall tree.
  - Add a compass rose in the Trade-Wind Sea, current arrows along the south and west coasts, and a small sea-lion vignette at Haulbowline Head.
