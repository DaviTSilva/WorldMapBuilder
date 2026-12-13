# The Ember Reach — geography design

## 1. Framing

- The map shows the whole continent of the Reach plus the islands of Tessaly and Corrin's Rock, 3:2 frame (x 0..100, y 0..66.667), north up.
- Latitude *(proposal)*: top of the frame ≈ 62°N, bottom ≈ 34°N. The north coast is sub-arctic (fjords freeze four months a year), the south is warm-temperate (wine and figs on Tessaly).
- Prevailing winds: **easterlies** off the Pale Ocean (the story is explicit). A warm current runs north along the east coast *(proposal)*, feeding the rain that falls on Vael.
- Scale *(proposal)*: 10 units ≈ 350 km; the continent is ~2,500 km wide.

## 2. Constraint check

| Hard constraint | How the design satisfies it |
|---|---|
| East winds; east of the Teeth wet, west dry | The Cinder Teeth run N–S at x≈66–70.5; temperate rainforest east of them, semi-arid steppe in their lee |
| Teeth run down the eastern side | Chain from (66,12) to (66,47), 9–13 units from the east coast |
| Cinder Gate is the only road through the Teeth | The chain is continuous; the single pass is at (69.6,26.6) |
| Brask is in the pass under Mount Kesh | Brask (70.4,27.6) inside its own small territory; Mount Kesh volcano at (71,25.4) |
| Ulm flows from northern hills south to a marsh delta | Ulm rises at (45,17.5) and reaches the sea through the Reedmouth delta at (41,57) |
| Qarakum Ford is halfway along the Ulm | (40.4,34.3), at the midpoint of the river's length |
| Hollin north of Oruun; strip between Stone Hills and Ulm headwaters disputed | Hollin holds the north; a hatched **Disputed Strip** sits between the Stone Hills (x 22–36) and the Ulm source |
| Gullhaven north of Harrowmere on the same coast | Gullhaven (77,20.5), Harrowmere (75.4,32.3), both on the east coast |
| Tessaly south of the Reedmouth across the Amber Shallows | Tessaly lies at y 58–63.5, south-east of the delta, the Shallows between them |

No contradictions found. My choices: the Reedmouth is left **unclaimed** (the story says the marsh people pay tribute to nobody), and Hollin does not border Vael south of the Teeth' northern end.

## 3. Tectonics and relief

- A subduction zone off the east coast *(proposal)* explains the **young, volcanic** Cinder Teeth: `(66,12) (69,18) (70,24) (69.5,29) (70.5,36) (69,42) (66,47)`, width 2.2, snow on the peaks.
- Volcanoes: **Mount Kesh** (71,25.4) beside the Gate; an unnamed cone (67.7,44.2) in the southern Teeth.
- **Stone Hills**: worn remnant of an old suture, `(22,20) (27,19.5) (32,20.5) (36,20)`, width 1.3, old.
- **Rime Fells** *(proposal)*: low old fells in the north-west Frostmark, `(14,11) (19,13) (24,12.5)`, width 1.2, old, snow.
- Rolling hills at the Ulm source (45,18).

## 4. Landmasses

**The Reach** (clockwise from the north-west; the notch at x≈35–38 is Kellgrim's fjord, the bay at (76.5,31.5) is Harrowmere's, the bulge at x≈36–46 on the south coast is the Reedmouth delta):
`(10,14) (14,9) (21,7) (28,6.5) (33,7.5) (34.8,12) (36.5,15) (38.2,12) (39.5,7) (46,5.5) (54,6) (61,7.5) (68,9) (74,11) (78,15) (79.5,20) (80,26) (79,29) (76.5,31.5) (78.5,34.5) (81,38) (80,44) (76,49) (70,52) (62,53.5) (54,53) (47,54) (44,55.5) (40,56) (36,54.5) (30,52) (24,51) (18,48) (13,44) (10,38) (8,31) (9,24) (8,18)`

**Tessaly**: `(54,59.5) (58,58) (63,58.2) (66.5,59.8) (66,62.5) (61,63.6) (56,63.2) (53.5,61.5)`.
**Corrin's Rock**: island disc at (72,61), r 0.8.

## 5. Climate and biomes

- **Tundra** along the north coast (sub-arctic, short summer).
- **Boreal forest** across the Frostmark south to the Stone Hills.
- **Grassland** over the western and northern steppe (some Atlantic-style moisture from the west).
- **Semi-arid** steppe in the deep rain shadow just west of the Teeth, x 46–67.
- **Temperate (cedar) rainforest** on the windward east coast — Vael.
- **Wetland**: the Reedmouth delta, `(38,49) (42,47.5) (46,49.5) (47.5,53) (46,57.5) (41,58.5) (35,57.5) (34.5,53)`.
- **Mediterranean**: Tessaly and Corrin's Rock.

## 6. Water

- **Ulm** (major): `(45,17.5) (44,22) (42,28) (40.5,34) (41.5,40) (42,46) (41,51) (41,57)`.
- **Senn**: short and steep, falls from the Teeth into Harrowmere bay: `(71.5,29.5) (73.5,30.5) (75.5,31.3) (77.3,31.6)`.
- **Gull** *(proposal)*: `(70,15) (74,17.5) (77,19) (79.8,19.5)`, mouth at Gullhaven.
- **Kell** *(proposal)*: `(30,14) (33,15) (35.6,14.6)`, into the head of Kellgrim fjord.
- **Sallow** *(proposal)*: from the Stone Hills west to the sea, `(22,22) (17,26) (12,29) (7.5,30.5)`.
- **Bitter Mere** *(proposal)*: salt lake in the closed rain-shadow basin, (55,33), rx 2.2, ry 1.2.
- Seas: **Pale Ocean** (90,32) vertical; **Grey Expanse** *(proposal)* west (4,40) vertical; **Rimewater** *(proposal)* (85,6); **Amber Shallows** (45,61.5).

## 7. Resources

Cedar and shipbuilding on the wet east coast; cod off Gullhaven; horses and grazing on the steppe; salt at Bitter Mere; sulphur and obsidian around Mount Kesh; furs and timber in the Frostmark; wine on Tessaly.

## 8. Nations and borders

- **Margravate of Hollin** (#5b7f9a): everything north of the Stone Hills and the Ulm headwaters, west to the sea and east to the northern end of the Teeth. `(4,2) (67,2) (66,12) (62,14) (54,15) (47,16) (40,15.5) (34,18.5) (30,19.5) (24,19) (16,21.5) (4,22)`. The border follows the Stone Hills ridge.
- **The Disputed Strip** (#b08a3e, disputed): `(34,18.5) (40,15.5) (47,16) (50,19.5) (47,24) (40,25) (35,22.5)` — between the Stone Hills and the Ulm source, claimed by both.
- **Khaganate of Oruun** (#c9a25a): the whole steppe from the west coast to the crest of the Teeth, except the Reedmouth. `(4,22) (16,21.5) (24,19) (30,19.5) (34,18.5) (35,22.5) (40,25) (47,24) (50,19.5) (47,16) (54,15) (62,14) (66,12) (69,18) (70,24) (68,24.5) (67.5,27.5) (69.5,29) (70.5,36) (69,42) (66,47) (65,57) (48,57) (47,50) (42,48) (35,49.5) (33,57) (4,57)`. The eastern border is the crest of the Teeth.
- **Free City of Brask** (#3a3a3a, black and copper): the pass itself, `(70,24) (72.5,24.5) (72,29.5) (69.5,29) (67.5,27.5) (68,24.5)`.
- **Kingdom of Vael** (#3f7d4e): the windward coast east of the crest, `(67,2) (92,2) (92,56) (65,57) (66,47) (69,42) (70.5,36) (69.5,29) (72,29.5) (72.5,24.5) (70,24) (69,18) (66,12)`.
- **Tessaly** (#8a4f7d, protectorate of Vael): the southern islands, `(50,57.5) (77,57.5) (77,66) (50,66)`.
- The **Reedmouth** is left outside every territory on purpose.

## 9. Settlements

| City | (x, y) | Nation | Capital | Reason |
|---|---|---|---|---|
| Kellgrim | (36.5,16.3) | Hollin | yes | head of the fjord: the most sheltered harbour of the north |
| Frostholm *(proposal)* | (17,15.5) | Hollin | | timber and fur market below the Rime Fells |
| Westwatch *(proposal)* | (11.5,20) | Hollin | | west-coast port and border fort |
| Hollin's Cairn *(proposal)* | (41,20.5) | Disputed | | Hollish fort that asserts the claim to the strip |
| Qarakum Ford | (40.4,34.3) | Oruun | yes | the one ford of the Ulm: winter camp of the khagan |
| Ketra *(proposal)* | (12.5,36) | Oruun | | west-coast trading camp where clans sell horses |
| Saltwell *(proposal)* | (52.6,31.3) | Oruun | | salt pans of Bitter Mere |
| Ashmarket *(proposal)* | (64.5,29) | Oruun | | caravan terminus at the western foot of the Gate |
| Brask | (70.4,27.6) | Brask | yes | built into the Cinder Gate |
| Harrowmere | (75.4,32.3) | Vael | yes | sheltered bay at the mouth of the Senn |
| Gullhaven | (77,20.5) | Vael | | cod banks and smuggling coves at the Gull mouth |
| Cedarfall *(proposal)* | (74,40) | Vael | | logging town in the cedar forest |
| Southreach *(proposal)* | (72,49) | Vael | | southern port facing the Amber Shallows and Tessaly |
| Port Lumen | (58.5,59.6) | Tessaly | yes | Tessaly's harbour, refuge of exiles |

Pass: **Cinder Gate** (69.6,26.6).

## 10. Narrative reading

- **The Gate**: all east–west trade funnels through Brask; Ashmarket and Harrowmere are the two ends of the caravan road.
- **The Ulm**: the steppe's lifeline; Qarakum Ford controls it, Hollin's Cairn threatens its headwaters — the next war starts in the Disputed Strip.
- **The Reedmouth**: unmapped and unclaimed; the natural refuge for smugglers between Gullhaven's fleet and Port Lumen's exiles.
- Hook: a sea captain who has "never seen a map that got it right" — this is the map that does.

## 11. Style

`classic-atlas` — volcanic spine with dark rainforest east, golden dusty steppe west, snowy pine north, warm turquoise shallows south.
