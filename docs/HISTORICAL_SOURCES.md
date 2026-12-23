# Historical Sources & Architectural Proportions

This reconstruction draws primarily on two classic primary/reference sources:
1. **Eugène Viollet-le-Duc**, *Dictionnaire raisonné de l’architecture française du XIe au XVIe siècle* (1854–1868), article **“Fourches patibulaires”** — architectural section, upper deck plan (Plate 1), and perspective view from the road (Plate 2, engraving by Badoureau).
2. **Henri Sauval**, *Histoire et recherches des antiquités de la ville de Paris* (1724) — measurements of the masonry podium in royal feet (*pieds du roi*) and chronicle of 14th–16th-century repairs.

## Proportion Comparison (Sources vs. 3D Model in `src/scene/monument.ts`)

| Element | Historical Sources (Sauval / Viollet-le-Duc) | 3D Model (`monument.ts`) |
| :--- | :--- | :--- |
| **Footprint (podium)** | ~40 × 30–32 royal feet (c. 12–14 × 10–12 m) | `14.4 × 12.4 m` |
| **Podium height** | ~15–16 royal feet (4.6–5.0 m) | `4.6 m` (`H_PODIUM = 4.6`) |
| **Stone pillars** | 16 dressed limestone pillars (~30 ft ≈ 9.8–10 m) | 16 pillars, height `9.8 m` (`PILLAR_H = 9.8`), width `1.18 m`, 19 courses |
| **Total height** | ~14.5–15.5 m above the hilltop (~1:1 silhouette) | `14.4 m` (`Total H / W = 1.00`, `PILLAR_H / H_PODIUM = 2.13`) |
| **Oak beam tiers** | 3 tiers of horizontal crossbeams mortised directly into pillars (45 bays) | 3 equal-height tiers at `+3.10 / +6.32 / +9.54 m` above the deck (no diagonal braces) |
| **Capacity** | 45–60 condemned prisoners simultaneously | 45 bays with centered chains, hooks, and toggleable silhouettes |

## Ossuary Vault (`B`), Orifice (`C`) & Drain Door (`D`)

Primary text — Viollet-le-Duc, *Dictionnaire raisonné*, “Fourches patibulaires” ([Wikisource](https://fr.wikisource.org/wiki/Dictionnaire_raisonn%C3%A9_de_l%E2%80%99architecture_fran%C3%A7aise_du_XIe_au_XVIe_si%C3%A8cle/Fourches_patibulaires)): “On voit, en B, sur le plan A, le caveau indiqué en pointillé, avec son orifice C, destiné à jeter les corps et débris, et sa porte de vidange D. En E est tracée la coupe faite sur ab montrant le degré, avec les murs d’échiffre réparés en 1425, et la porte, munie de vantaux, dont parle Sauval.” Sauval (quoted by [Maillard](https://www.gutenberg.org/ebooks/62106)): “Au milieu de la masse… une cave disposée pour recevoir les corps des suppliciés, qui devaient y rester jusqu’à destruction entière du squelette.”

What is read off Plate 1 and implemented in `monument.ts` (plan scale ≈ 0.035 m/px, ±0.3 m):

- **Cellar `B`:** dotted rectangle ≈ 8.7 × 4.8 m, long axis west–east, centred on the podium in X and shifted ≈ 1.1 m north (−Z) of the centre line to leave room for the south stair. Model: vault 8.8 m long centred at `x = 0`, `z = CZ = −1.1`.
- **Orifice `C`:** exactly at the centre of `B` (`x = 0`, `z = CZ`). It is only called an *orifice* in the text; the stone slab and iron ring are our invention.
- **Drain door `D`:** on the west face, ≈ 2.2 m north of the centre line (`z = −2.2`), ≈ 1 m wide × 2 m high with a low arched lintel — a service door for the periodic clearing of the cellar (“vidange”), not a public entrance.
- **West face (section `E`):** a large pointed arch (plate: ≈ 3.8 m wide, ≈ 4 m tall, ≈ 39 % of the face width; the model deliberately uses a smaller ≈ 2.8 × 3.2 m outline incl. archivolt so it does not dominate the face), filled with flush ashlar, the small door set inside it (the plate draws it slightly off-centre; the model centres it); only a thin strip of stones, skulls and bones lies at its foot.
- **Interior:** the plan shows only a dotted outline. The pointed barrel vault, ribs, shrouded bodies and skeleton GLBs are our reconstruction, consistent with Sauval (bodies left to decay in the cave).
- **Stair (`a` / `G`):** the section shows the stair with its side walls (*murs d’échiffre*, repaired 1425) and a door with leaves, matching Sauval’s ramp “que fermait une porte solide”. The model has a double-leaf oak gate (planks, iron straps, diagonal brace, ring) at the stair foot between the newel piers, leaves standing ajar so the stair stays visible.

Other podium notes: a projecting plinth course at grade, regular coursed ashlar and an overhanging cornice; the southern stair slot is flanked by two coped parapets ending in newel piers. Pillar height: Viollet-le-Duc ≥ 10 m, Sauval 32–33 *pieds* (≈ 10.4–10.7 m); the model uses 9.8 m.

## Orientation & Landscape (maps and texts)

- **Site:** butte north-east of Paris, c. 48°52′40″N 2°22′05″E (Wikipedia); from there Notre-Dame bears ≈ 206° (SSW, 3.1 km), the Porte du Temple ≈ 198° (1.3 km), the Hôpital Saint-Louis ≈ 176° (0.7 km, built 1607–12 between the Récollets and Montfaucon).
- **Scene axes:** +Z points towards Paris (the Notre-Dame/Charles V wall arc is centred on it) and the entrance stair faces +Z; the hospital sits ≈ 30° east of that axis, as on the map.
- **Approach:** the path climbed the butte from the south-west to the entrance (“un chemin au bas de la butte du côté sud ouest… un sentier sinueux”, [Wikipedia FR](https://fr.wikipedia.org/wiki/Gibet_de_Montfaucon)); the 1408 calvary stood “sur le chemin à proximité de l'entrée”. The model therefore puts the road branch (`branchAng = 1.75` in `terrain.ts`), the wayside cross, the cart wheel and the travellers on the +Z side in front of the stair, as in the Lacoste Jeune and Badoureau engravings. The hero views from −Z show the back of the gibbet with Paris beyond.
- **Entrance (FR Wikipedia):** a vestibule projecting across the full width with four broad steps, closed by an imposing door; beyond it a wide stone ramp and stair reaching the middle of the platform; a smaller door on the left side opens to the cellar behind the stair.
- **Truschet–Hoyau plan (c. 1550), inspected** ([Commons detail](https://commons.wikimedia.org/wiki/File:Plan_de_Paris_vers_1550_Gibet_de_Montfaucon.jpg)): “Mon Faucon” is drawn on a mound well outside the faubourgs (Saint-Laurent, Porte Saint-Martin), with the city on the right of the sheet; a stone calvary stands directly at the foot of the mound and a road from the faubourg climbs to it, with further wayside crosses along the lanes. The gibbet itself is a schematic crenellated block, so no stair or door orientation can be read off it. This supports the cross-at-the-foot-of-the-mound-beside-the-approach layout.
- **Gomboust plan (1652):** the four BHVP sheets (A–D on Commons) were opened, but the north-east margin where the Hôpital Saint-Louis and Montfaucon would lie was not located on them, so nothing is claimed from this plan.
- **Distances** in the scene are compressed (the wall is ≈ 150 scene units away versus ≈ 1.3 km).

## Archival Plates in Repository (`public/assets/aistudio/`)

- `image_e290122c.png` — Section and plan of Montfaucon (Viollet-le-Duc, Plate 1)
- `image_c11429e1.png` — Perspective view from the road (Viollet-le-Duc, Plate 2)
- `image_c2124ea6.png` — Arched entrance portal and staircase (19th-c. engraving, Lacoste Jeune)
- ~~`image_8f1935d1.png`~~ — an unattributed generated panorama showing a closed four-sided gallows without a stair; removed (2026-12-22) and replaced by `public/assets/model-render.webp`, a render of this project's own model
- `image_34e997ff.png` — *Histoire de Paris* commemorative plaque (10th arr., rue de la Grange-aux-Belles)

## Historiographical Note (Wikipedia / Jean Fouquet vs. Viollet-le-Duc)

- **Timeline:** The earliest timber gallows appeared under Louis IX (13th c.), followed by the monumental stone reconstruction under Philip IV the Fair (Enguerrand de Marigny) and Charles IV. Active use ceased around **1627** (under Louis XIII), final demolition took place in **1760**, and archaeological excavations uncovered remnants of two pillar foundations in **1954**.
- **19th-century stylization:** Modern architectural historians note that Viollet-le-Duc’s famous 19th-century drawings depict Montfaucon with stricter symmetry and grandeur than 15th-century miniatures (such as those by Jean Fouquet). Our 3D model intentionally follows the classic architectural canon of Viollet-le-Duc and Henri Sauval’s measurements.

## Verification log — 2026-12-22

The history texts (specs, chronicle, notable figures, plaques, literature) were checked against the French and English
Wikipedia articles on the gibbet (fr: *Gibet de Montfaucon*, en: *Gibbet of Montfaucon*).

| Claim on the site | Source check | Action |
| :--- | :--- | :--- |
| Name from a count *Falco / Fulco* | FR: "peut-être" a certain *comes civitatis* named Falco or Fulco (986) | Kept as "possibly" |
| Stone monument soon after 1303, Marigny attribution | FR: "peu après 1303"; Marigny attribution "peut-être un peu romancée" | Hedged; attribution marked traditional |
| 16-pillar portico | FR: remodelled in **1416** into a portico of sixteen pillars; **1425** small enclosure restored and whitewashed. EN: stone with sixteen columns "under Charles IV" (conflicts with FR) | Used FR dating; the conflict is noted here |
| Repairs by Pierre Rémy 1325–1328 | Not in FR/EN. Rémy was hanged in 1328; the Montigny gibbet was founded the same year | Removed; execution only |
| Base 14 × 10 m, 7 × 6 toises, ~6 m high | FR: 14 × 10 m (7 × 6 toises), ~6 m (3 toises). EN: length 12–14 m, width 10–12 m, height 4–6 m | Spec shows 14 × 10 m and a 4–6 m range; the model keeps 14.4 × 12.4 × 4.6 m |
| Sixteen pillars ~10 m | FR: "une dizaine de mètres (32 ou 33 pieds)"; total height 16 m | Matches |
| Jean de Montagu, 1409 | FR: condemned 17 Oct 1409, beheaded at **Les Champeaux**, head on a pike, body to Montfaucon | Note added to the role |
| Olivier le Daim, 1484 | FR and EN list him | Added |
| Plaques "Histoire de Paris" | FR: **two** plaques — rue de Meaux, and the corner of rue de la Grange-aux-Belles / rue des **Écluses**-Saint-Martin | Corrected |
| 1954 find | FR: garage at 53 rue de la Grange-aux-Belles; remains of pillars "évoquant un gibet", a pavement and a woman's bones. "Two pillars" is not in the article | Reworded |
| Villon's *Ballade des pendus* | Not named in FR/EN. FR cites *La Repeue faicte auprès de Montfaulcon*, attributed to Villon | Replaced by the cited poem |
| Hôpital Saint-Louis 1607; last executions ~1629; 1760 | FR: 1607, "vers 1629", infobox 1760. EN: used until 1627, dismantled 1760 | Kept (FR dates) |

Not checked: the 40 × 30 royal-foot figure (not in either article), Sauval and Viollet-le-Duc primary texts, and the
capacity figures (FR only says "cinquante pendus" simultaneously is plausible).

