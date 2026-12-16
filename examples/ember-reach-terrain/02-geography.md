# The Ember Reach: Geography Design

*Coordinates are (x, y). x runs 0–100 from west to east and y runs 0–56.25 from north to south. Units are the same size on both axes. Everything marked *(proposal)* is my addition; the story does not state it.*

---

## 1. Framing

- **What the map shows:** the whole continent of the Reach. That covers the Frostmark in the north, the Ashen Steppe in the interior, the Cinder Teeth and Vael in the east, and the Reedmouth on the south coast. It also shows the Pale Ocean's western edge and, across the Amber Shallows, the islands of Tessaly and Corrin's Rock.
- **mapFocus:** **political**. The story is built on realms, a disputed frontier, a toll gate, a vassal island and an unruled marsh. Borders are drawn.
- **Latitude:** top edge (y 0) is about **62°N**. Bottom edge (y 56.25) is about **42°N**. **The equator is not in view.**
- **Prevailing winds:** **easterly** across the whole map, blowing from the Pale Ocean onto the Teeth. Easterlies at these latitudes are *my choice*. The story needs them: "Storms rolled in from the Pale Ocean in the east".
- **Ocean currents** *(proposal)*:
  - A warm current runs north along the east coast and feeds the storms.
  - It meets cold northern water off Gullhaven, which makes rich cod banks.
  - A cold current runs south along the west coast, so the west coast stays dry too.
  - The Amber Shallows are warm, still and shallow.
- **Scale:** **10 units ≈ 400 km**.
  - The continent is about 1,600 km north to south (y 4 → 44).
  - The Teeth are about 1,350 km long.
  - The map is about 2,250 km tall.

## 2. Constraint check

| # | HARD constraint | How the design satisfies it |
|---|---|---|
| 1 | The Teeth run north–south down the eastern side | Range polyline from (76.5,6.5) to (70.2,40.3), 6–15 units inland from the east coast |
| 2 | East of the Teeth is wet forest, west is dry steppe | Easterlies give rain on the windward side, which is temperate rainforest. West of the crest is grassland, with the driest semi-arid belt right in the lee (§5) |
| 3 | The Pale Ocean lies east and borders Vael | Pale Ocean runs x 86–100. Vael's whole coastline faces it |
| 4 | Vael lies between the Teeth and the sea; Oruun lies west of the Teeth | The Vael–Oruun border is the Teeth crest |
| 5 | The Cinder Gate is the only land crossing | The range runs unbroken from the north coast to the south coast, so there is no way round. The Gate at (73.6,28) is the only pass |
| 6 | Brask is in the Gate, beneath Mount Kesh, between Vael and Oruun | Brask is at (73.6,28.0), on the crest. Kesh is at (74.1,26.1), 1.9 units north. The Brask territory straddles the crest |
| 7 | Harrowmere is on a bay at the foot of the Teeth at the Senn's mouth; Gullhaven is north of it on the same coast | Harrowmere bay head is at (78.5,29.5), about 3 units from the range foot, and the Senn ends there. Gullhaven is at (83.2,15.6), on the same east coast |
| 8 | The Ulm flows north to south and ends in the Reedmouth on the southern sea | The Ulm runs from (49.5,15.5) to (41,45.5). Its mouth is in the Reedmouth delta bulge |
| 9 | The Ulm is the steppe's only reliable water | No other river is drawn west of the Teeth. The steppe has no lakes |
| 10 | The Reedmouth is impassable and outside any state | It is a wetland polygon cut out of Oruun as an unclaimed notch. No nation is drawn there |
| 11 | Hollin holds the north and borders the steppe; the strip between the Stone Hills and the Ulm's headwaters is disputed | Hollin is everything north of the Stone Hills and the treeline. The disputed strip is its own polygon, between the Stone Hills' east end (37.5,16.5) and the Ulm headwaters (49.5,15.5) |
| 12 | Kellgrim is at the head of a long fjord | The fjord cuts 6.5 units (about 260 km) south from the north coast. Kellgrim is at its head, at (40.2,11.0) |
| 13 | The Amber Shallows lie south, beyond the Reedmouth, separating the continent from Tessaly | The Shallows are y 42–47.5. Tessaly is at y 47.3–53.1, directly south of the delta |

**Soft constraints:**
- Qarakum Ford is at the midpoint of the Ulm by length.
- Corrin's Rock is a tiny islet; Tessaly is 23 units long.
- Climate grades from tundra in the north to a Mediterranean island in the south.

**Contradictions:** the digest lists none. These are the gaps I resolved, *all my choice*:
- The prevailing winds are easterly at mid-latitudes.
- The Teeth reach **both** coasts. Otherwise "only road through the Teeth" would leave a way round.
- The "northern hills" where the Ulm rises are a low unnamed upland, **not** the Stone Hills. Otherwise the disputed strip "between" them would have no width.
- Corrin's Rock's garrison is **Vaelish** *(proposal)*.
- Tessaly's capital is Port Lumen *(proposal)*.
- The western and northern seas and Kellgrim's fjord stay **unnamed**.

## 3. Tectonics and relief

**Plates:**
- **The Reach Plate** carries the continent.
- **The Pale Plate** (oceanic) subducts westward beneath it along a trench offshore at about x 91 *(proposal)*. This makes a young volcanic arc: the Teeth.
- **The Frostmark** is an old, glaciated shield. Ice carved its fjords.
- **The Stone Hills** are a worn old suture.
- **The Amber Shallows** are a drowned continental shelf. Tessaly sits on it.

**Ranges:**

| Name | Polyline | Width | Snow | Age |
|---|---|---|---|---|
| **Cinder Teeth** | (76.5,6.5) → (74.8,12) → (75.2,17) → (73.8,22) → (74,26.5) → (72.8,31.5) → (71.2,36.5) → (70.2,40.3) | 4 | yes, on the cones | young, volcanic; drawn as a jagged "broken spine" of cones and offset ridges, with no gap except the Gate |
| **Stone Hills** | (14,12.5) → (20,13.5) → (26,14.2) → (31,15) → (35,16) → (37.5,16.5) | 3 | no | old, rounded, bare stone |

**Volcanoes:**
- **Mount Kesh**: active cone at (74.1,26.1), radius 1.2. It smokes. It stands directly over the Cinder Gate.
- Three dormant cones, unnamed *(proposal)*: (75.0,15.5), (72.6,33.5) and (70.6,38.5). All have radius 0.8.

**Hills:**
- **Northern hills where the Ulm rises** (unnamed *(proposal)*): a low upland ellipse at (51.5,15.3), rx 3, ry 1.3.

**Pass:**
- **Cinder Gate**: a saddle across the crest at about y 27.5–28.5, from (71.5,28.5) to (75.8,28.2), climbing beneath Kesh.

## 4. Landmasses

**The Reach (continent).** 50 vertices, clockwise. It leaves at least 4 units of sea to every frame edge.

(9,9), (13,6), (19,5.5), (25,4.5), (31,5), (36,4.2), (37.4,6.5), (38.8,9), (39.8,10.6), (40.4,10.2), (39.6,8.2), (38.6,5.8), (38.2,4), (44,4.5), (50,5.5), (56,4.5), (62,5), (68,4.2), (74,5), (79,6.5), (83,8.5), (85,12), (84,16), (85.5,19), (84,23), (82,26), (79.5,28), (78.5,29.5), (79.5,31), (82.5,32.5), (83.5,36), (81,39.5), (76,41.5), (70,40.5), (64,42), (58,41), (52,42.5), (47,42), (43,44), (39,44.5), (35,43.5), (30,42), (24,42.5), (18,41), (13,39), (9,35), (7,30), (8.5,24), (6.5,18), (8,13)

Features in the outline:
- Vertices 6–13 are **Kellgrim's fjord**. It is long and narrow, 0.8–2 units wide.
- Vertices 26–30 are **Harrowmere's sheltered bay**.
- Vertices 38–41 are the **Reedmouth delta bulge**.

**Tessaly.** 25 vertices, clockwise. It is elongated east–west, with a north-facing harbour cove at (40.2,48.6).

(31,48.5), (32.2,47.9), (33.5,47.6), (36,47.8), (38,47.3), (39.2,47.6), (40.2,48.6), (41.3,47.8), (44,47.4), (47,47.9), (49.5,47.6), (51.5,48.4), (52.6,49.6), (52,50.8), (50.3,51.5), (48.5,52.6), (46,52.9), (43.5,52.4), (41,53.1), (38.5,52.7), (36,51.9), (33.5,52.2), (31.5,51.4), (30,50.3), (29.6,49.3)

**Corrin's Rock.** 8 vertices. It is a narrow ridge running SW–NE across the eastern entrance to the Shallows.

(60,48.8), (60.6,48.1), (61.4,47.6), (62.2,47.4), (62.5,47.8), (61.9,48.4), (61.0,49.0), (60.4,49.2)

## 5. Climate and biomes

Polygons are listed in draw order. A later polygon draws over an earlier one. All polygons are clipped to land.

1. **tundra**: (2,2), (78,2), (76,7), (60,8), (45,8.5), (30,8), (15,8.5), (2,10)
   *Why:* 60–62°N on the north coast, chilled by cold northern water.
2. **boreal_forest** (the Frostmark pine): (2,10), (15,8.5), (30,8), (45,8.5), (60,8), (76,7), (74.5,12.5), (70,13), (64,13.5), (56,14), (49,15), (47,14.6), (39,14.8), (37.5,16.5), (31,15), (20,13.5), (14,12.5), (2,12)
   *Why:* cold continental north. Its southern edge, the treeline, is also Hollin's frontier.
3. **grassland** (the Ashen Steppe): (2,12), (14,12.5), (20,13.5), (31,15), (37.5,16.5), (39,14.8), (47,14.6), (49,15), (56,14), (64,13.5), (70,13), (72.5,12), (72.5,16), (71.5,21), (71.5,26), (70.5,31), (69.5,36), (68.5,41), (70,46), (2,46)
   *Why:* rain shadow. "An ocean of grass." It includes the disputed strip.
4. **semi_arid** (the ash-dusted lee belt): (60,14), (71,13.5), (72.5,16), (71.5,21), (71.5,26), (70.5,31), (69.5,36), (68.5,41), (62,42.5), (60,30), (57,20)
   *Why:* the deepest shadow right behind the crest. Volcanic dust falls here when the east wind blows.
5. **wetland** (Reedmouth): (35,46), (35.5,39), (39,37.5), (44,37), (47,38.5), (48,46)
   *Why:* the Ulm delta. "A maze of marsh and channels."
6. **highland** (Stone Hills): (13,11.5), (20,12.3), (26,13), (31,13.8), (35,14.8), (38.5,15.5), (38.5,17.5), (35,17.3), (31,16.3), (26,15.5), (20,14.8), (13,13.8)
7. **highland** (Cinder Teeth): (75.5,5), (77.5,5), (76.8,12), (77.2,17), (75.8,22), (76,26.5), (74.8,31.5), (73.2,36.5), (72.2,41.5), (68.2,41.5), (69.2,36.5), (70.8,31.5), (72,26.5), (71.8,22), (73.2,17), (72.8,12)
8. **temperate_forest** (Vael's cedar rainforest): (77.5,2), (92,2), (92,47), (70,47), (72.2,41.5), (73.2,36.5), (74.8,31.5), (76,26.5), (75.8,22), (77.2,17), (76.8,12), (77.5,5)
   *Why:* the windward side, where the storms "emptied themselves".
9. **farmland** *(proposal)*, around Harrowmere bay: (76.5,27.5), (80,26.5), (80.5,32), (76.5,32)
   *Why:* a lowland that feeds the capital.
10. **mediterranean** (Tessaly): (27,46.5), (55,46.5), (55,55), (27,55)
    **mediterranean** (Corrin's Rock): (58,46.5), (64,46.5), (64,50), (58,50)
    *Why:* about 42°N and a warm sea. Wine and figs.

## 6. Water

**Rivers:**

- **Ulm** (long and slow). From the northern hills to the Reedmouth:
  (49.5,15.5) → (48,19) → (45.5,23) → (43.8,27) → (43.3,29.8) → (43.4,33) → (42.3,37) → (41.3,41) → (41,45.5)
  - The mouth is in the Shallows, just beyond the delta coast at about y 44.3.
  - **Qarakum Ford** (43.3,29.8) is at the midpoint by length, about 15.8 of 31.6 units.
- **Senn** (short and steep, with white falls). From the highlands beside Kesh to Harrowmere bay:
  (75,24) → (76,25.5) → (76.8,27) → (77.6,28.3) → (78.4,29.2) → (79.6,29.5)
- No other river is drawn west of the Teeth, which follows constraint 9.

**Lakes:** none. The story names none, and the steppe must have no other reliable water.

**Seas (label positions):**

| Water | Label position | Notes |
|---|---|---|
| **Pale Ocean** | (93,30) | |
| **Amber Shallows** | (56,45.2) | Between the continent's south coast and Tessaly / Corrin's Rock |
| Harrowmere's bay | — | Unnamed; the city labels it |
| Kellgrim's fjord | — | Unnamed (story gap) |
| Western sea | — | Unnamed and unlabelled (story gap) |
| Northern sea | — | Unnamed and unlabelled (story gap) |

## 7. Resources

| Resource | Place | Why |
|---|---|---|
| **Cedar and ship keels** | Vael's forests (77–84, 8–40). Shipyards at Harrowmere | Rainforest beside sheltered deep-water bays |
| **Cod** | Banks off Gullhaven, about (88,15) | Where the warm and cold currents meet *(proposal)* |
| **Smuggling** | Gullhaven's coves | The north end of Vael, as far from Brask's tolls as you can get |
| **Sulphur** *(proposal)* | Teeth flanks, mine at (72,20) | Volcanic arc; the "smell of sulphur" |
| **Copper** *(proposal)* | Mine at (75,29.6) in Brask territory | Arc mineralisation; matches Brask's copper banner |
| **Toll revenue** | Brask | The only pass |
| **Horses and pasture** | The whole Ashen Steppe | Grassland |
| **Water** | The Ulm corridor | The steppe's single strategic resource |
| **Pine timber and furs** | The Frostmark | Boreal forest |
| **Reeds, eels and fowl** | Reedmouth | The marsh folk's livelihood |
| **Wine and figs** | Tessaly | Mediterranean island |
| **Salt pans** *(proposal)* | Tessaly's north shore, at (36,48.3) | A plausible reason for the "Treaty of Salt" |

## 8. Nations and borders

The territories tile the continent except the **Reedmouth**, which is deliberately unclaimed. The "paid tribute to nobody" text is a hard constraint. Shared borders use identical vertices.

**Hollin (Margravate of Hollin)**
- **Polygon:** (2,2), (76.5,2), (76.5,6), (74.5,12.5), (70,13), (64,13.5), (56,14), (49,15), (47,14.6), (39,14.8), (37.5,16.5), (31,15), (26,14), (20,13.5), (14,12.5), (2,12)
- **Why the borders run here:**
  - In the east, the northern Teeth crest separates it from Vael.
  - In the south-west, the border follows the Stone Hills crest.
  - In the south-east, the border follows the treeline where the pine ends.

**Disputed strip** (claimed by both Hollin and Oruun; render it hatched in both colours)
- **Polygon:** (37.5,16.5), (39,14.8), (47,14.6), (49,15), (47,19.5), (40,20)
- **Why the borders run here:**
  - The strip is the grass corridor between the Stone Hills' east end and the Ulm headwaters.
  - The northern edge is Oruun's claim line; the southern edge is Hollin's. "Neither side had ever surveyed it."

**Oruun (Khaganate of Oruun)**
- **Polygon:** (2,12), (14,12.5), (20,13.5), (26,14), (31,15), (37.5,16.5), (40,20), (47,19.5), (49,15), (56,14), (64,13.5), (70,13), (74.5,12.5), (75,17), (73.5,22), (73.8,25.2), (71.5,25.2), (71.5,30.2), (73,30.2), (72.5,32), (71,36.5), (70,40.5), (70,46), (48,46), (47,38.5), (44,37), (39,37.5), (35.5,39), (35,46), (2,46)
- **Why the borders run here:**
  - The northern border is Hollin's line.
  - The eastern border is the Teeth crest, which bends around Brask.
  - The notch (35–48, 37–46) is the Reedmouth.

**Brask (Free City of Brask)**
- **Polygon:** (71.5,25.2), (73.8,25.2), (75.8,25.2), (75.8,30.2), (73,30.2), (71.5,30.2)
- **Why the borders run here:** the pass, both of its approaches, and Mount Kesh. That is about 4 × 5 units, a city-state's footprint.

**Vael**
- **Part 1, mainland:** (76.5,2), (90,2), (90,46), (70,46), (70,40.5), (71,36.5), (72.5,32), (73,30.2), (75.8,30.2), (75.8,25.2), (73.8,25.2), (73.5,22), (75,17), (74.5,12.5), (76.5,6)
  *Why:* the Teeth crest on the west and the sea on the east.
- **Part 2, Corrin's Rock** *(proposal: Vaelish garrison guarding the sea route to its vassal)*: (59,47), (64,47), (64,50), (59,50)

**Tessaly (protectorate of Vael)**
- **Polygon:** (28,46.5), (55,46.5), (55,54.5), (28,54.5)
- **Why the borders run here:** the whole island. Show it in Vael's colour with a lighter tint and the note "vassal of Vael (Treaty of Salt)".

**Reedmouth:** no nation. Label it as a region.

## 9. Settlements

| Name | (x, y) | Nation | Capital | Setting | Reason |
|---|---|---|---|---|---|
| **Harrowmere** | (77.9,28.9) | Vael | ✔ | coast, on the bay | Sheltered bay at the foot of the Teeth at the Senn mouth. Cedar shipyards. Western end of the Gate road |
| **Gullhaven** | (83.2,15.6) | Vael | | coast | North along the same coast. Cod banks and smugglers' coves |
| Rainholt *(proposal)* | (79.5,20.0) | Vael | | forest | Cedar-logging town on the coast road between the two ports |
| Tidewell *(proposal)* | (82.5,36.0) | Vael | | coast | Southern Vael port, the departure point for Tessaly |
| Gale's End *(proposal)* | (80.5,8.2) | Vael | | coast | Northernmost Vaelish harbour, beneath the Teeth's north end |
| **Brask** | (73.6,28.0) | Brask | ✔ | mountain pass | Built into the Cinder Gate beneath Kesh. About 4,000 people |
| **Qarakum Ford** | (43.3,29.8) | Oruun | ✔ (winter) | river | The Ulm's only ford, halfway along it. Winter site of the tent capital |
| Ashfoot *(proposal)* | (69.5,28.5) | Oruun | | foothills | Trading camp where the Gate road leaves the mountains |
| Dustwell *(proposal)* | (56.0,29.5) | Oruun | | plain | Well-camp on the long dry stretch of the Gate road |
| Greywater Camp *(proposal)* | (46.0,22.6) | Oruun | | river | Summer pasture camp on the upper Ulm, near the disputed strip |
| **Kellgrim** | (40.2,11.0) | Hollin | ✔ | coast, fjord head | At the head of the long fjord, which freezes four months a year |
| Pinewatch *(proposal)* | (42.0,13.2) | Hollin | | forest edge | Frontier town on the treeline, facing the disputed strip |
| Rimehaven *(proposal)* | (20.0,6.6) | Hollin | | coast | Western north-coast port. Furs and timber |
| Varnholt *(proposal)* | (28.0,10.0) | Hollin | | forest | Timber town in the pine belt |
| **Port Lumen** | (40.2,49.1) | Tessaly | ✔ *(proposal)* | coast, harbour | North-facing cove, the first landfall across the Shallows. Where exiles wash up |
| Vinecross *(proposal)* | (46.0,50.5) | Tessaly | | inland hills | Wine town |
| Oriel *(proposal)* | (34.0,50.8) | Tessaly | | inland | Fig orchards |

No settlements are drawn in the Reedmouth: "nobody could find them".

## 10. Landmarks

| Name | Kind | (x, y) | Setting | Why |
|---|---|---|---|---|
| **Cinder Gate** | other (pass) | (72.4,28.6) | mountain | The only road through the Teeth |
| **Mount Kesh** | other (active volcano) | (74.1,26.1) | mountain | The active cone above the pass |
| White falls of the Senn | other | (76.3,26.2) | highland | The Senn's "series of white falls" |
| **Corrin's Rock lighthouse** | tower | (61.6,47.9) | island | "Nothing but a lighthouse…" |
| **Corrin's Rock garrison** | fort | (61.0,48.6) | island | "…and a garrison" |
| Gullhaven smugglers' coves *(proposal)* | cave | (84.6,13.0) | coast | Gullhaven's smuggling wealth |
| Harrowmere shipyards *(proposal)* | port | (78.6,30.3) | bay | Vaelish keels |
| Kesh sulphur workings *(proposal)* | mine | (72.0,20.0) | mountain | The sulphur smell; volcanic arc |
| Brask copper mine *(proposal)* | mine | (75.0,29.6) | mountain | Copper for the black-and-copper banners |
| Treaty Stone *(proposal)* | monument | (40.8,49.6) | coast | Marks the Treaty of Salt at Port Lumen |
| Water-feud banks of the Ulm *(proposal)* | battle | (44.5,25.0) | river | "The clans fought over it as other nations fought over gold" |
| Ashwind Kurgans *(proposal)* | monument | (24.0,31.0) | plain | Barrows of the clans; fills the western steppe |

## 11. Routes

| Name | Kind | Polyline | Notes |
|---|---|---|---|
| **Cinder Gate road** | road | (77.9,28.9) Harrowmere → (76.3,28.3) → (73.6,28.0) Brask → (69.5,28.5) Ashfoot → (56.0,29.5) Dustwell → (43.3,29.8) Qarakum Ford | Crosses the Teeth only at the Gate |
| Ilse's crossing | sea | (99,24) → (91,27) → (82,29.5) → (79.8,29.6) | Inbound across the Pale Ocean into Harrowmere bay |
| Exiles' lane to Port Lumen | sea | (79.8,29.8) → (85,31) → (87,37) → (80,44) → (66,45.6) → (52,46.2) → (40.3,48.2) | Rounds the south-east cape and passes north of Corrin's Rock light |
| Lower Ulm | river | (43.3,29.8) → (43.4,33) → (42.3,37) → (41.3,41) → (41,44) | From the Ford down into the Reedmouth |
| Vael coast road *(proposal)* | road | (77.9,28.9) → (79,24) → (79.5,20.0) Rainholt → (83.2,15.6) Gullhaven | Stays east of the range |
| Frontier trail *(proposal)* | trail | (40.2,11.0) Kellgrim → (42.0,13.2) Pinewatch → (43.5,17.0) → (46.0,22.6) Greywater → (43.3,29.8) Qarakum Ford | Through the disputed strip, east of the Stone Hills |
| Clan migration trail *(proposal)* | trail | (43.3,29.8) → (33,28) → (24,31) → (14,29) | Seasonal grazing to the west |

## 12. Narrative reading

**Chokepoint:**
- **The Cinder Gate / Brask** (73.6,28). Every cart between east and west passes beneath Kesh. Brask survives because each great power would rather pay its tolls than see the other one hold the pass.

**Invasion routes:**
- From Hollin, the frontier trail runs through the disputed strip and down the Ulm to Qarakum Ford. The Margraves' claim points straight at the steppe's water.
- From Oruun, there is no way into Vael except the Gate.

**Smuggling:**
- Gullhaven's coves send goods by sea around the north cape to Kellgrim, or around the south to Tessaly. Both routes bypass Brask's tolls.

**Where the conflicts happen:**
- **The disputed strip** (43,17): the Hollin–Oruun frontier.
- **The Ulm banks** (44,25): the clans' water feuds.
- **The Reedmouth** (41,41): no army has ever crossed it. It is a refuge, and it caps the Ulm's south end.

**Hooks:**
- Whoever settles the strip controls where the Ulm begins.
- If Kesh ever erupts, it buries the only road.
- Port Lumen collects every exile the Reach produces.
- Corrin's Rock light decides who enters the Shallows.

## 13. Density and names

**Regions:**

| Region | Centre (x, y) | rx | ry | Notes |
|---|---|---|---|---|
| **Ashen Steppe** | (40,30) | 26 | 10 | Vast: "an ocean of grass" |
| **Frostmark** | (38,9) | 30 | 4 | The pine-and-tundra north |
| **Cinder Teeth** | — | — | — | Labelled along the range polyline, about (73.5,20) → (72,34) |
| **Stone Hills** | (27,14.5) | 10 | 1.5 | |
| **Reedmouth** | (41,41) | 5 | 3.5 | |
| *Disputed strip* | (43,17.5) | 4.5 | 2.2 | Annotation "claimed by Hollin and Oruun", not a place name |

- **Vael** and **Tessaly** are labelled as nation names. No separate forest name is added.
- No region names are invented. The western steppe and the north-east of Vael stay unnamed land.
- The western steppe's empty interior is filled with the Kurgans landmark and the migration trail, both *(proposal)*.

## 14. Style

- **Style id:** `fantasy-parchment`
- **Art direction:**
  - **Vael:** a lush, rain-dark cedar coast in deep greens, with storm hatching drifting in off the Pale Ocean.
  - **The Teeth:** a smoking black volcanic spine, with a thin smoke plume over Kesh.
  - **The steppe:** gold-grey, with ash stippling densest in the lee belt.
  - **The Frostmark:** snowy pine.
  - **The south:** warm turquoise shallows around Tessaly.
  - **Brask:** black-and-copper banner colours.
  - **The disputed strip:** hatched in both claimants' colours.
  - **The Reedmouth:** left uncoloured, as a tangle of channels.

---

**Final check:**
- **Cities:** all are on land. Harrowmere, Kellgrim and Port Lumen are on their water bodies. Brask and Mount Kesh are in the pass.
- **Rivers:** both reach the sea.
- **Teeth:** they form one continuous chain from coast to coast, with Mount Kesh as the only named peak.
- **Ulm:** it runs north to south and is the only river on the steppe.
- **Borders:** they tile the continent except the deliberately unclaimed Reedmouth.
