# The Ember Reach: Geographic Design Document

*Coordinates use a 16:9 frame: x runs 0–100 from west to east, y runs 0–56.25 from north to south. Units are the same size on both axes, and north is up. Anything the story does not state is marked* ***(proposal)***.

---

## 1. Framing

- **What the map shows:** the whole continent of the Reach, the Rime Sea and Kell Fjord in the north, the Dun Sea in the west, the Pale Ocean in the east, and the Amber Shallows with Tessaly and Corrin's Rock in the south.
- **Latitude:** the top edge (y = 0) is **66°N** and the bottom edge (y = 56.25) is **35.6°N**. One unit is about 0.54° of latitude. The equator is **not** on the map.
  - Kellgrim (y 11.9) ≈ 59.6°N
  - Harrowmere (y 26.6) ≈ 51.6°N
  - Port Lumen (y 49.8) ≈ 39°N
- **Scale:** 10 units ≈ **600 km** (1 unit ≈ 60 km). The continent is about 4,400 km west to east and 2,450 km north to south.
- **Prevailing winds:** the **Long Easterlies** *(proposal)*. Moist air comes off the Pale Ocean from the east all year, hits the Cinder Teeth, rains out over Vael, and arrives dry over the steppe. In summer, a subtropical high over the Amber Shallows gives the far south dry summers and mild wet winters.
- **Ocean currents:**
  - **The Grey Drift** *(proposal)*: a cool current that runs south along the east coast. It causes the sea fogs Ilse sails through. Label at (89, 40).
  - **The Amber Eddy** *(proposal)*: a slow, warm, clockwise gyre in the shallow southern sea. Label at (40, 45.5).
  - **The Rime Sea**: cold, with seasonal pack ice reaching the north coast.

## 2. Constraint check

| # | HARD constraint | How the design satisfies it |
|---|---|---|
| 1 | The Teeth run north–south along the eastern side | The crest runs from (74.2, 6) to (70.6, 42.8), 10–12 units in from the east coast. |
| 2 | The east is wet and forested, the west is dry grass in a rain shadow | Vael is temperate forest; west of the crest is grassland, semi-arid land and desert. |
| 3 | The Pale Ocean is to the east and storms come from the east | The Pale Ocean label is at (92, 30), and the prevailing winds are easterly. |
| 4 | Harrowmere is on a sheltered bay at the foot of the Teeth, at the Senn's mouth | The bay head is at (78.3, 26.2), with arms at (82, 24) and (82.5, 28.5). Harrowmere is at (77.5, 26.6), on the Senn's mouth. A highland spur of the Teeth comes down to about x 76.6 just behind the city. |
| 5 | Gullhaven is on the same east coast, north of Harrowmere | Gullhaven is at (81.3, 14.2) on the east coast, 12 units north of Harrowmere. |
| 6 | The Cinder Gate is the only land road through the Teeth | The Teeth reach the sea at both ends: the north cape at (74.5, 5) and Cape Ember at (71.5, 43.8). The only way round is by sea. The crest north of Brask is glaciated and has no road. |
| 7 | The Gate lies directly beneath Mount Kesh, and Brask is inside the pass | Kesh is at (70.8, 24.8), the Gate saddle at (70.5, 26.2) and Brask at (70.3, 26.5). |
| 8 | The Ulm flows from the northern hills south to the Reedmouth | The river runs from its source at (52.5, 12.5) in the Northern Hills to its mouth at (50.0, 45.8) through the delta. |
| 10 | Qarakum Ford is the only crossing on horseback | The ford is at (52.0, 27.2). Elsewhere the Ulm is deep and slow, with mud banks; at its source it is only springs, which you can go round. Every land route that crosses the river goes through the ford. |
| 11 | The Ulm is the steppe's only reliable water | No other permanent river crosses the steppe. Lake Sere is salt, and the Hollow Wells are seasonal. |
| 12 | The Reedmouth cannot be crossed | The delta is a separate territory and no road or trail enters it. The Ulm Trail stops at Ulmsend Camp. |
| 13 | The Frostmark (Hollin) is in the north | Hollin holds everything north of about y 16–20. |
| 14 | Kellgrim is at the head of a long fjord that freezes | Kell Fjord runs from the north coast at (46.6, 4.6) to its head at (46.7, 11.3), about 400 km. Kellgrim is at (46.7, 11.9), at about 60°N. |
| 15 | A disputed grassland strip lies between the Stone Hills and the Ulm headwaters | The strip runs from x 38.5 to 52 and y 12.5 to 20. It is grassland, with the Stone Hills on its west side and the Ulm springs on its east side. |
| 16 | The Amber Shallows are south of the Reedmouth and separate the continent from Tessaly | A sea 3–4 units wide (about 200 km) lies between the delta (y 45.2) and Tessaly (y 48.1). |
| soft | Qarakum is about halfway down the Ulm, the south is Mediterranean, Corrin's Rock is small and near Tessaly, and Oruun has no walls | The ford is at y 27.2 on a river running from y 12.5 to y 45.8. Tessaly is Mediterranean. Corrin's Rock is a 2-unit islet off Tessaly's east end. No Oruun landmark is a fort. |

**Contradictions and gaps, and how I resolved them (all my choices):**

- **Easterlies at 40–60°N.** Earth-like physics would give westerlies at these latitudes. I declared this world's mid-latitude winds easterly, which is what the story's rain shadow needs.
- **Stone Hills vs. "northern hills".** I made them **two different ranges**. The Stone Hills run north–south and form the west side of the strip. The Northern Hills run east–west and hold the Ulm springs on the strip's east side.
- **Tiling the disputed strip.** The strip has to belong to one territory for tiling, so I gave it to **Hollin**, as Hollish maps show it. It is also drawn as a hatched overlay polygon (§8), and Oruun's claim line is P1–P3 → Stone Hills → Ulm springs.
- **Corrin's Rock.** A Vaelish garrison holds it, and it falls inside the Tessaly polygon.
- **The far west.** It is dry Oruun land (the Dun Waste) on the Dun Sea.
- **Vael and Hollin.** They border each other only along the glaciated Teeth crest north of y 16, which has no road.

## 3. Tectonics and relief

**Plates**

- **Reach Plate** (continental), which carries the whole continent.
- **Pale Plate** *(proposal)* (oceanic). It sinks westward under the east coast along the **Ember Trench** *(proposal)*, which lies offshore along x ≈ 88 from y 3 to y 46. This subduction raised the young volcanic arc of the **Cinder Teeth**.
- **Hollin Shield** *(proposal)*: an old craton in the north. Its eroded mountain belts are the Stone Hills, the Northern Hills and the Rimefells.
- **Oruun Basin** *(proposal)*: a broad sagging basin under the steppe. It explains why the Ulm is slow and why the Reedmouth delta keeps sinking.
- **Amber Shallows**: a drowned continental shelf. Tessaly is a tilted limestone block on it.

**Ranges**

| Range | Polyline | Width | Snow | Age |
|---|---|---|---|---|
| **Cinder Teeth** | (74.2,6) → (73,11) → (71.8,16) → (70.8,22) → (70.8,24.8) → (70.1,31.5) → (69.6,37) → (70.6,42.8) | 3.5 | yes | young, volcanic |
| **Stone Hills** | (36.8,11.5) → (37.6,13.8) → (38.2,16) → (38.6,18) → (38.8,20) | 1.5 | no | old |
| **Northern Hills** (the Ulm springs) | (49.6,11.4) → (52.4,11) → (55.5,12) → (58.5,13.4) | 2 | no | old |
| **Rimefells** *(proposal)* | (19,10.5) → (22.5,9.6) → (26,10.4) → (28.4,11.8) | 2 | yes | old |
| **Lumen Ridge** *(proposal)*, on Tessaly | (48.5,51.2) → (52,51.3) → (56,51.6) → (59.5,51) → (62.5,50.3) | 1.2 | no | old (limestone) |

**Volcanoes**

| Name | Position | State |
|---|---|---|
| **Mount Kesh** | (70.8, 24.8) | Active cone above the Cinder Gate |
| **Ashcrown** *(proposal)* | (72.0, 15.2) | Dormant and ice-capped, on the Vael–Hollin crest |
| **Mount Sorrow** *(proposal)* | (70.1, 33.0) | Active, with steaming vents |
| **Ember Head** *(proposal)* | (70.3, 41.5) | Dormant, above Cape Ember |

**Plateaus**

- **Senn Highlands** *(proposal)*: a shelf of the Teeth spreading east, about x 73–76.6 and y 20.5–28.6. The Senn drops off its edge in white falls.

## 4. Landmasses

**The Reach (continent): 50 vertices, clockwise from the north-west**

(12,12), (15,8.5), (19,7), (27,5.5), (32,5), (36,6.5), (40,4.8), (45.4,4.6), (45.8,8), (46.2,11), (46.7,11.3), (47.2,11), (47.3,8), (47.8,4.6), (52,3.8), (60,4.2), (65,5.2), (70,4.4), (74.5,5), (78,7), (81,10), (82.5,13.5), (81.5,17.5), (83.5,21), (82,24), (79.5,24.8), (78.3,26.2), (79.6,27.8), (82.5,28.5), (83.5,32), (81.5,36), (79,39.5), (75.5,42), (71.5,43.8), (62,43.5), (57,42.3), (54,43.8), (51.5,45), (48.5,45.2), (46,44), (42,42.5), (37,43.5), (27,42.8), (22.5,40.5), (18.5,38.8), (15,35), (13,30.5), (14,26), (11.5,21.5), (10.5,14.5)

- Vertices 8–14 cut **Kell Fjord** into the north coast.
- Vertices 25–29 form the **Bay of Harrow**.
- Vertices 37–41 form the **Reedmouth** delta lobe.
- There are at least 3 units of sea to every edge of the frame.

**Tessaly** *(island, elongated WSW–ENE): 25 vertices, clockwise*

(45.5,50.8), (46.8,49.6), (48.5,49.2), (50,48.4), (51.8,48.6), (53.2,48.1), (54.8,48.7), (55.4,49.3), (56.2,48.6), (58,48.2), (59.8,48.6), (61.5,48.3), (63.2,48.9), (64.6,49.6), (64.2,50.5), (62.6,51), (61,51.8), (59,51.5), (57.4,52.3), (55.5,52.6), (53.6,52.1), (51.8,52.5), (50,52), (48.2,51.9), (46.8,51.7)

- Port Lumen's harbour inlet is formed by (54.8,48.7) → (55.4,49.3) → (56.2,48.6).

**Corrin's Rock** *(islet, elongated NW–SE): 7 vertices*

(67.6,46.4), (68.4,46.5), (69.2,47.1), (69.7,47.8), (69.3,48.1), (68.5,47.7), (67.8,47.1)

## 5. Climate and biomes

The polygons are listed in **paint order**: where two overlap, the later one wins. Together they cover all land.

| # | Biome | Name | Polygon | Why it is there |
|---|---|---|---|---|
| 1 | tundra | Frostmark Barrens | (5,0),(76,0),(74.6,6.5),(66,8),(56,8.4),(49,9),(44,8.5),(36,8.4),(28,9),(20,10),(12,11.5),(5,12.5) | North of 62°N on the cold Rime Sea coast |
| 2 | boreal_forest | Hollin Pinewoods | (5,12.5),(12,11.5),(20,10),(28,9),(36,8.4),(44,8.5),(49,9),(56,8.4),(66,8),(74.6,6.5),(73.4,11.5),(72.4,15.5),(65,14.5),(58,13.6),(52,11.8),(46,12.6),(40,12.4),(36,11.8),(28,13.4),(20,14.6),(12,15.6),(5,16) | 58–62°N; the last easterly moisture leaks round the north end of the Teeth |
| 3 | boreal_forest | Gull Coast Pines *(proposal)* | (73.4,0),(90,0),(90,11),(80,11.5),(76,12),(75,11.5),(76,5),(73.4,4) | Cold, wet north-east coast |
| 4 | grassland | Northern Steppe and the Unsurveyed March | (5,16),(12,15.6),(20,14.6),(28,13.4),(36,11.8),(40,12.4),(46,12.6),(52,11.8),(58,13.6),(65,14.5),(70.8,16),(70,22),(66.5,23),(60,24.5),(48,24.5),(36,24),(26,24.5),(18,24),(10,24),(5,24) | Cool and lightly watered: the "strip of grassland" |
| 5 | grassland | Ashen Steppe | (30,24.2),(36,24),(48,24.5),(60,24.5),(66.5,23),(68.8,22),(68.8,31),(68.4,38),(66,38.5),(60,40),(56.5,39.8),(52.8,37.6),(47,37.8),(43,39.5),(36,38.5),(30,36) | Rain shadow; the gold-and-grey grass sea |
| 6 | semi_arid | Dun Reaches *(proposal)* | (5,24),(10,24),(18,24),(26,24.5),(30,24.2),(30,36),(36,38.5),(43,39.5),(41,41.5),(34,40.5),(26,39.5),(18,37),(5,37) | The deep lee, far from both seas |
| 7 | desert | Dun Waste *(proposal)* | (9,26),(18,25.8),(24,27),(28,30),(27,34.5),(20,36),(13,34),(9,30) | The driest point of the rain shadow |
| 8 | salt_flat | Sere Pan *(proposal)* | (20.5,28.3),(25.5,27.8),(28,30),(27,32.2),(22,32.6),(19.8,30.6) | Lake Sere is a closed basin and evaporates |
| 9 | mediterranean | Amber Coast *(proposal)* | (5,37),(18,37),(26,39.5),(34,40.5),(41,41.5),(43,39.5),(44,41),(44,48),(5,48) | Winter rain off the warm Amber Shallows; about 42°N |
| 10 | wetland | Reedmouth | (44,41),(43,39.5),(47,37.8),(52.8,37.6),(56.5,39.8),(57,48),(44,48) | The Ulm's sinking delta |
| 11 | semi_arid | Kesh Lee *(proposal)* | (56.5,39.8),(60,40),(66,38.5),(68.4,38),(69,48),(57,48) | Lee of the southern Teeth |
| 12 | badlands | Cinderwaste *(proposal)* | (65,22.5),(68.8,21.5),(69,31.5),(66.5,32.5),(64.8,28) | Kesh ash fall downwind; the "grey dust" |
| 13 | temperate_forest | Cedarwood of Vael | (75,11.5),(76,12),(80,11.5),(90,11),(90,48),(72.5,45),(72.8,42),(72,36),(72.6,30),(74.6,28.6),(76.6,26.4),(76.4,24),(74.4,20.5),(73.8,16) | Windward of the storms; cedar rainforest |
| 14 | highland | Cinder Teeth and Senn Highlands | (72.4,3.5),(76,4.5),(75,11.5),(73.8,16),(74.4,20.5),(76.4,24),(76.6,26.4),(74.6,28.6),(72.6,30),(72,36),(72.8,42),(72.5,45),(69,45),(68.4,40.5),(68.4,36),(68.8,31),(68.8,21.5),(70,17),(71.6,11.5),(72.2,6) | Volcanic arc |
| 15 | farmland | Harrow Vale *(proposal)* | (76.6,26.4),(78,24),(80,24),(80,31),(77,31.6),(74.6,28.6) | Ash-enriched soils around the capital |
| 16 | farmland | Kell Fjordlands *(proposal)* | (44,10),(49.5,10),(49.5,13.5),(44,13.5) | Sheltered head of the fjord |
| 17 | mediterranean | Tessaly and Corrin's Rock | (43,46.5),(72,46),(72,55),(43,55) | About 39°N: wine and figs |

## 6. Water

**Rivers (each listed source → mouth)**

| River | Polyline | Notes |
|---|---|---|
| **Ulm** | (52.5,12.5) → (53.2,16.5) → (51.8,20.5) → (52.3,24.5) → (52.0,27.2) → (50.8,31.5) → (51.4,35.5) → (50.0,39.5) → (50.3,43.0) → (50.0,45.8) | Slow; Qarakum Ford is at the 5th point |
| **Senn** | (72.8,22.5) → (73.9,23.3) → (75.0,24.2) → (76.2,25.2) → (77.3,25.8) → (78.9,26.1) | White falls where it leaves the Senn Highlands, about (75.9, 24.95) |
| **Kell** *(proposal)* | (40.8,15.8) → (42.6,14.8) → (44.4,13.6) → (45.6,12.4) → (46.6,11.6) → (46.7,10.6) | Rises in the strip and ends in the head of Kell Fjord |
| **Whitewater** *(proposal)* | (31,13.5) → (30.2,11) → (29.6,8.5) → (30.2,6.5) → (30.6,4.4) | Flows into the Rime Sea |
| **Mirrow** *(proposal)* | (74.3,12.8) → (76.2,13.5) → (78.2,14.2) → (80.2,14.6) → (81.6,14.8) → (82.9,14.9) | Reaches the sea at Gullhaven |
| **Tarn** *(proposal)* | (72.6,33) → (74.6,34.4) → (76.6,35.4) → (78.6,36.6) → (79.6,37.4) → (81.2,37.9) | Reaches the sea at Tarnwick |

**Lakes**

| Lake | Centre | rx | ry | Water | Notes |
|---|---|---|---|---|---|
| **Lake Sere** *(proposal)* | (23.8, 30.2) | 2.2 | 1.2 | salt | Closed basin; undrinkable |
| **Lake Kald** *(proposal)* | (35.0, 10.0) | 1.8 | 0.9 | fresh | In the Hollin pinewoods |

**Seas, gulfs and straits (label positions, all in open water)**

| Name | Label at |
|---|---|
| Pale Ocean | (92, 30) |
| Rime Sea *(proposal)* | (35, 2.2) |
| Dun Sea *(proposal)* | (5.5, 30) |
| Amber Shallows | (58, 45.8) |
| Kell Fjord *(proposal name)* | (46.7, 7) |
| Bay of Harrow *(proposal)* | (80.8, 26.2) |
| Ember Strait *(proposal)*, between Cape Ember and Corrin's Rock | (71.8, 45.4) |
| Sulphur Banks *(proposal)*, a fog-bound shoal | (86, 22) |

## 7. Resources

| Resource | Where | Why |
|---|---|---|
| Cedar and ship keels | All of Vael, with keelyards at Harrowmere | Constant rain on the windward side |
| Cod | Gullhaven banks, where the cold Grey Drift upwells | Cold, nutrient-rich water |
| Sulphur | Kesh Sulphur Pits | An active cone (the sulphur Ilse smells offshore) |
| Copper | Copperdeep, in the Brask pass | The source of Brask's copper-and-black colours *(proposal)* |
| Iron | Greyshaft in the Stone Hills *(proposal)* | Old shield rocks. This is the unspoken reason Hollin wants the strip. |
| Horses and pasture | Northern Steppe and Ashen Steppe | Ulm water plus grass |
| Salt | Sere Pan for the steppe; Saltrest sea-salt pans for Vael | The Treaty of Salt was salt-for-protection *(proposal)* |
| Pine, tar and furs | Hollin Pinewoods | Boreal forest |
| Reeds and eels | Reedmouth | Delta wetland |
| Wine and figs | Tessaly, especially the Orrel slopes | Mediterranean climate on limestone |

## 8. Nations and borders

**Shared vertices**

- **Hollin–Oruun line:**
  - P1 (7,18.5), P2 (12,18.2), P3 (18,17.4), P4 (25,18.2), P5 (32,18.8)
  - P6 (38.8,20) at the Stone Hills' south end
  - P7 (45,20)
  - P8 (52.1,19.6) on the Ulm
  - P9 (58,17.6), P10 (64.5,16.4)
  - P11 (71.8,16): the triple point of Hollin, Oruun and Vael on the crest
- **Hollin–Vael (Teeth crest):** P11 → P12 (73,11) → P13 (74.2,6) → P14 (74.6,1)
- **Oruun–Vael (Teeth crest):**
  - North of Brask: P11 → P15 (71.2,19.5) → P16 (70.8,22) → B1
  - South of Brask: B4 → P17 (70.1,31.5) → P18 (69.6,37) → P19 (70.2,40.5) → P20 (71,43.4) → P21 (71.2,46)
- **Brask:** B1 (70.6,23.5), B2 (72.2,24.4), B3 (72.8,26.7), B4 (70.4,28.4), B5 (68,27.6), B6 (67.8,25)
- **Marsh:** M1 (44,40.5), M2 (47.2,38.4), M3 (52.8,38.2), M4 (56.2,40.6), M5 (57,46), M6 (43.2,46)

**Territories**

- **Margravate of Hollin:** (7,1), P14, P13, P12, P11, P10, P9, P8, P7, P6, P5, P4, P3, P2, P1
- **Khaganate of Oruun:** P1, P2, P3, P4, P5, P6, P7, P8, P9, P10, P11, P15, P16, B1, B6, B5, B4, P17, P18, P19, P20, P21, M5, M4, M3, M2, M1, M6, (7,46)
- **Kingdom of Vael:** P14, (88,1), (88,46), P21, P20, P19, P18, P17, B4, B3, B2, B1, P16, P15, P11, P12, P13
- **Free City of Brask:** B1, B2, B3, B4, B5, B6
- **The marsh people (Reedmouth):** M1, M2, M3, M4, M5, M6
- **Tessaly** (vassal of Vael, including Corrin's Rock): (44,47.4), (56,47.4), (62,46.8), (66.8,46.1), (70.6,46.1), (71,48.6), (66,52.5), (65,53.8), (44,53.8)
- **Disputed overlay** (hatched, not part of the tiling; inside Hollin): (39,12.6), (46,12.8), (51,12.4), (52.3,14.5), (51.8,19.6), (45,20), (38.8,20), (38.4,16.5)

**Why the borders run where they do**

- **Vael and Oruun / Vael and Hollin:** the Teeth crest, a watershed and weather divide that nobody can pass except at the Gate.
- **Brask:** the pass itself, from the west foot (the Lower Gate) to the east foot (the Upper Gate) and from the Kesh summit to the Copperdeep spur. It has been held by treaty and usefulness for 200 years.
- **Hollin and Oruun:** Hollin's claimed line along the strip's south edge. It runs from the end of the Stone Hills to the Ulm, then along the Northern Hills' foot to the Ashcrown shoulder. Oruun's claim is the strip's north edge.
- **Reedmouth:** the point where solid ground ends and reed begins, about y 38.3.
- **Tessaly:** a sea boundary under the Treaty of Salt.

## 9. Settlements

| Name | (x, y) | Nation | Capital | Why it is there |
|---|---|---|---|---|
| **Harrowmere** | (77.5, 26.6) | Vael | ★ | Sheltered bay at the Senn's mouth, at the foot of the Teeth; keelyards; the east end of the Gate road |
| **Gullhaven** | (81.3, 14.2) | Vael | | Mirrow mouth and the cod banks; jumping-off point for smuggling north and south |
| Sennfall *(proposal)* | (76.5, 24.6) | Vael | | Sawmills powered by the Senn falls; cedar comes down from the highlands |
| Skerrow *(proposal)* | (77.5, 8.8) | Vael | | Northernmost Vaelish fishing harbour; watches the Hollin crest |
| Cedarhythe *(proposal)* | (82.0, 31.5) | Vael | | Timber landing on the outer coast south of the bay |
| Tarnwick *(proposal)* | (79.8, 37.2) | Vael | | Tarn mouth; second shipyard |
| Saltrest *(proposal)* | (73.8, 41.8) | Vael | | Salt pans near Cape Ember; the Treaty of Salt was signed here; base for the Tessaly crossing |
| **Brask** | (70.3, 26.5) | Brask | ★ | Built into the Cinder Gate under Kesh; 4,000 people |
| **Qarakum Ford** | (52.6, 27.1) | Oruun | ★ (winter) | The only horse crossing of the Ulm, about halfway down its course |
| Yarghal Grounds *(proposal)* | (48.0, 22.0) | Oruun | | Summer camp of the moving capital, right against the disputed strip |
| Ashmarket *(proposal)* | (66.0, 26.6) | Oruun | | Felt-tent bazaar at the Gate's west foot, where caravans regroup |
| Seren Camp *(proposal)* | (26.6, 30.4) | Oruun | | Salt gatherers at Lake Sere |
| Khorsa *(proposal)* | (33.0, 41.5) | Oruun | | Beach camp on the Amber Coast that trades with Port Lumen |
| Oshkir *(proposal)* | (16.5, 21.5) | Oruun | | Western clans' camp on the Dun Sea grass edge |
| Ulmsend Camp *(proposal)* | (50.0, 36.2) | Oruun | | Last dry ground on the west bank before the marsh |
| Tal Ashar *(proposal)* | (30.0, 22.5) | Oruun | | Spring-fed summer camp in the northern steppe |
| **Kellgrim** | (46.7, 11.9) | Hollin | ★ | Head of Kell Fjord; frozen four months a year |
| Kaldmere *(proposal)* | (37.2, 10.2) | Hollin | | Lake Kald fisheries and pine |
| Rimeport *(proposal)* | (30.9, 5.9) | Hollin | | Whitewater mouth; summer port on the Rime Sea |
| Hillcairn *(proposal)* | (40.5, 11.8) | Hollin | | Muster town at the north end of the Stone Hills, on the edge of the strip |
| Westerfell *(proposal)* | (16.0, 12.8) | Hollin | | Western march and fur trade |
| Ulmhead *(proposal)* | (51.4, 12.6) | Hollin | | Post at the Ulm springs that asserts the headwaters claim |
| Graymoor *(proposal)* | (62.0, 10.5) | Hollin | | Eastern pine and tar town under Ashcrown |
| Hushwater *(proposal, rumoured; position uncertain)* | (48.5, 42.5) | Marsh people | | A stilt village that nobody can find |
| **Port Lumen** | (55.4, 49.8) | Tessaly | ★ | Harbour facing the continent, where exiles wash up |
| Figgate *(proposal)* | (50.0, 50.5) | Tessaly | | Fig orchards |
| Orrel *(proposal)* | (60.5, 50.0) | Tessaly | | Wine town on the Lumen Ridge slopes |
| Last Mooring *(proposal)* | (47.2, 50.8) | Tessaly | | Exile settlement at the west tip |

## 10. Landmarks

| Name | Kind | (x, y) | Why it is there |
|---|---|---|---|
| **Cinder Gate** | other (pass) | (70.5, 26.2) | The only road through the Teeth |
| **Mount Kesh** | other (volcano) | (70.8, 24.8) | Active cone over the Gate |
| Lower Gate *(proposal)* | fort | (68.4, 26.5) | Brask's west toll-fort |
| Upper Gate *(proposal)* | fort | (72.3, 26.4) | Brask's east toll-fort |
| Temple of the Ember Mother *(proposal)* | temple | (69.6, 25.6) | Brask's offerings to Kesh |
| Copperdeep *(proposal)* | mine | (70.2, 27.8) | Copper mine that pays for Brask |
| Kesh Sulphur Pits *(proposal)* | mine | (71.3, 24.3) | Sulphur |
| Senn Falls | other | (75.9, 24.95) | The "white falls" |
| Keelyards of Harrowmere *(proposal)* | port | (77.9, 27.2) | Vaelish hulls are built here |
| Gull Caves *(proposal)* | cave | (81.6, 12.4) | Smugglers' caches |
| Sulphur Banks *(proposal)* | other | (86.0, 22.0) | Fog-bound shoal on Ilse's approach |
| Salt Stone *(proposal)* | monument | (74.3, 41.4) | Marks the Treaty of Salt |
| Corrin's Rock Lighthouse | tower | (69.2, 47.6) | Lights Ember Strait |
| Corrin's Rock Garrison | fort | (68.4, 47.0) | Vaelish soldiers guarding the strait |
| Fjordwatch *(proposal)* | fort | (48.2, 5.4) | Guards the mouth of Kell Fjord |
| Margrave's Stake *(proposal)* | fort | (44.6, 17.8) | A Hollish palisade in the strip that the clans burn every spring |
| Unsurveyed March | other (region) | (46.0, 16.0) | The disputed strip |
| Field of the Hundred-Year Claim *(proposal)* | battle | (42.5, 19.2) | The century of skirmishes |
| Battle of Shallow Water *(proposal)* | battle | (51.0, 22.5) | Clans fighting over Ulm access |
| Greyshaft *(proposal)* | mine | (38.2, 17.0) | Iron in the Stone Hills |
| Qarakum crossing | other | (52.0, 27.2) | The ford itself |
| Kurgan of the First Khagan *(proposal)* | monument | (44.0, 27.5) | Sacred burial mound of the Oruun |
| Horse Stones *(proposal)* | monument | (59.0, 20.5) | Stone ring where khagans are raised |
| Ashfall Kurgans *(proposal)* | monument | (59.0, 30.5) | Barrows grey with volcanic dust |
| Hollow Wells *(proposal)* | oasis | (38.0, 30.0) | Seasonal; fails in drought, which shows why the Ulm matters |
| Sere Salt Pans *(proposal)* | mine | (22.0, 31.6) | Steppe salt |
| Old Dun Cairns *(proposal)* | ruin | (16.0, 33.0) | Pre-Oruun waymarks in the desert |
| Tessalyn Post ruin *(proposal)* | ruin | (24.0, 39.6) | An abandoned Tessalyan trading post |
| Ruins of Varn *(proposal)* | ruin | (67.5, 30.0) | Town buried by a Kesh eruption |
| Cinderstrand *(proposal)* | port | (63.5, 42.6) | Smugglers' beach that gets around the Gate |
| The Drowned Host *(proposal)* | battle | (47.0, 41.0) | The army the Reedmouth swallowed |
| Orrel Vineyards *(proposal)* | other | (59.0, 50.8) | Tessaly's wine |

## 11. Routes

| Name | Kind | Polyline |
|---|---|---|
| **Cinder Gate Road** | road | (77.5,26.6) → (75.4,26.3) → (73.4,26.4) → (72.3,26.4) → (70.3,26.5) → (68.4,26.5) → (66,26.6) → (59,27) → (52.6,27.1) |
| Vael Coast Road *(proposal)* | road | (77.5,8.8) → (79.6,11.4) → (81.3,14.2) → (80.4,19) → (79.4,23.2) → (77.5,26.6) → (80.4,29.8) → (82,31.5) → (79.8,37.2) → (73.8,41.8) |
| Ulm Trail *(proposal)* | trail | (51.4,12.6) → (51.5,16.5) → (50.6,20.5) → (48,22) → (50.4,24.8) → (52,27.2) → (49.6,31.5) → (50,36.2) |
| Salt Trail *(proposal)* | trail | (52.6,27.1) → (48,27.4) → (44,27.5) → (38,30) → (32,30.6) → (26.6,30.4) |
| Northern Clan Trail *(proposal)* | trail | (16.5,21.5) → (23,22.3) → (30,22.5) → (39,22.8) → (48,22) |
| Khorsa Trail *(proposal)* | trail | (33,41.5) → (35,36) → (38,30) |
| Margrave's Road *(proposal)* | road | (30.9,5.9) → (33.5,8.4) → (37.2,10.2) → (40.5,11.8) → (46.7,11.9) → (51.4,12.6) → (52.6,11.6) → (56.5,11.5) → (62,10.5) |
| Western March Road *(proposal)* | road | (16,12.8) → (22,13.4) → (28,13.4) → (34,12.4) → (40.5,11.8) |
| Claim Road (invasion route) *(proposal)* | road | (46.7,11.9) → (45.6,14.6) → (44.6,17.8) → (48,22) |
| Tessaly Road *(proposal)* | road | (47.2,50.8) → (50,50.5) → (55.4,49.8) → (60.5,50) |
| **Crossing of the Reach** | sea | (98,22) → (92,24) → (86.5,25.5) → (82.8,26.2) → (80.5,26.2) → (79,26.2) |
| Salt Run (Harrowmere to Port Lumen) *(proposal)* | sea | (80.5,26.2) → (85,27.5) → (86,33.5) → (83,40.5) → (76,45) → (71.5,45.6) → (66,46.6) → (60,47.2) → (55.4,48.9) |
| Southern Smugglers' Run *(proposal)* | sea | (83.2,14.5) → (86.5,20) → (87,32) → (83,41) → (75,45.4) → (68,45.2) → (63.5,43.8) |
| North Run (Gullhaven to Kellgrim; ice-bound in winter) *(proposal)* | sea | (83.2,14.5) → (84,9) → (79,4) → (70,2.6) → (60,2.6) → (52,2.4) → (46.6,4) → (46.6,7) → (46.7,10.8) |
| Exiles' Lane *(proposal)* | sea | (33,44) → (40,45) → (47,46.6) → (52,47.2) → (55.4,48.9) |
| Garrison Run *(proposal)* | sea | (74,43.2) → (71.5,45.6) → (69.6,46.9) |

## 12. Narrative reading

**Chokepoints**

- **The Cinder Gate** is the only land link between east and west, and Brask taxes all of it.
- **Qarakum Ford** is the only horse crossing of the Ulm, so whoever winters there commands the steppe.
- **Ember Strait** is watched by Corrin's Rock, which gives Vael control of the Amber Shallows.
- **Fjordwatch** controls Kellgrim's only sea access, and only when the fjord is not frozen.

**Invasion routes**

- Hollin comes down the **Claim Road** into the strip and on to Yarghal, then down the Ulm Trail towards the Ford.
- Oruun's answer is to ride north round the Ulm springs at Ulmhead.
- Vael's only way to reach the steppe without Brask is by sea to **Cinderstrand**.

**Smuggling**

- Gullhaven runs goods north to Kellgrim on the North Run, and south round Cape Ember to Cinderstrand. Both routes get around Brask's tolls.

**Barrier**

- The **Reedmouth** shuts off the south coast between Ulmsend and the Amber Coast. Hushwater is never found.

**Hooks**

- A survey team enters the Unsurveyed March, and both sides want it dead.
- Kesh smokes over the Gate, and Brask's banners have never looked more like cooling lava.
- Greyshaft iron explains why Hollin has argued over "worthless grass" for a hundred years.
- A drought dries the Hollow Wells, and every clan rides for the Ulm at once.
- Port Lumen's newest exile carries the original text of the Treaty of Salt.
- A Gullhaven cutter goes missing on the frozen North Run.

## 13. Density check

| Emptiest area | What fills it |
|---|---|
| Dun Waste (12–28, 26–38) | Old Dun Cairns, Lake Sere, Sere Pan, Seren Camp and the Salt Trail *(proposals)* |
| North-western steppe (20–40, 18–25) | Tal Ashar and the Northern Clan Trail *(proposals)* |
| Central and eastern steppe (55–66, 18–36) | Horse Stones, Ashfall Kurgans, Ashmarket and Ruins of Varn *(proposals)* |
| South coast east of the delta (56–68, 36–44) | Cinderstrand, Mount Sorrow and the Kesh Lee region name *(proposals)* |
| South-west coast (18–32, 37–42) | Tessalyn Post ruin, Khorsa and the Amber Coast region name *(proposals)* |
| West Hollin (15–35, 6–14) | Rimefells, Westerfell, Rimeport, Whitewater, Lake Kald and the Western March Road *(proposals)* |
| East Hollin (55–72, 6–16) | Graymoor, Ashcrown and the Northern Hills *(proposals)* |

With these additions, no sampled land point is more than about 9 units from a named feature. I checked points including (12,28), (25,17), (40,40), (60,38), (65,19), (55,7) and (45,33).

## 14. Style

- **Style id:** `classic-atlas`
- **Art direction:**
  - **Vael:** deep rain-dark cedar greens with stippled forest, and grey fog banks drifting off the Pale Ocean.
  - **Cinder Teeth:** a charcoal hachured spine. Kesh and Mount Sorrow trail thin smoke plumes.
  - **Ashen Steppe:** pale gold, washed with ash-grey toward the Cinderwaste.
  - **Frostmark:** muted blue-grey pine and white tundra; Kell Fjord drawn with winter ice hatching.
  - **Amber Shallows:** warm translucent amber over sandy shallows.
  - **Tessaly:** ochre vineyard texture.
  - **Brask:** marked with a small black-and-copper banner.
  - **The disputed strip:** double-hatched in Hollin blue and Oruun saddle-brown, under the label *"Unsurveyed"*.
