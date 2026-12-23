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
- **Scene axes:** +Z points towards Paris (the Notre-Dame/Charles V wall arc is centred on it); the hospital sits ≈ 30° east of that axis, as on the map. The monument group is turned 180° about Y (`MontfauconScene.ts`), so the entrance stair faces −Z, away from Paris, and the drain door D is on the +X face; the road, calvary and the `Дорога` camera lie on the +Z side, where the plain back wall and west flank are seen, exactly as in Badoureau's plate 2 (the `Дорога` view lines up with the plate in the engraving overlay).
- **Approach:** the path climbed the butte from the south-west to the entrance (“un chemin au bas de la butte du côté sud ouest… un sentier sinueux”, [Wikipedia FR](https://fr.wikipedia.org/wiki/Gibet_de_Montfaucon)); the 1408 calvary stood “sur le chemin à proximité de l'entrée”. The model puts the road branch (`branchAng = 1.75` in `terrain.ts`), the wayside cross, the cart wheel and the travellers on the +Z side. Plate 2 (Badoureau) shows the road and calvary in front of the plain walls, while Lacoste Jeune's engraving shows the stair facade with the cross beside it; the two are not reconcilable, and plate 2 was chosen as the reference, so the stair faces away from that road. The hero views from −Z now look at the stair facade with Paris beyond.
- **Entrance (FR Wikipedia):** a vestibule projecting across the full width with four broad steps, closed by an imposing door; beyond it a wide stone ramp and stair reaching the middle of the platform; a smaller door on the left side opens to the cellar behind the stair.
- **Truschet–Hoyau plan (c. 1550), inspected** ([Commons detail](https://commons.wikimedia.org/wiki/File:Plan_de_Paris_vers_1550_Gibet_de_Montfaucon.jpg)): “Mon Faucon” is drawn on a mound well outside the faubourgs (Saint-Laurent, Porte Saint-Martin), with the city on the right of the sheet; a stone calvary stands directly at the foot of the mound and a road from the faubourg climbs to it, with further wayside crosses along the lanes. The gibbet itself is a schematic crenellated block, so no stair or door orientation can be read off it. This supports the cross-at-the-foot-of-the-mound-beside-the-approach layout.
- **Gomboust plan (1652):** the four BHVP sheets (A–D on Commons) were opened, but the north-east margin where the Hôpital Saint-Louis and Montfaucon would lie was not located on them, so nothing is claimed from this plan.
- **Distances** in the scene are compressed (the wall is ≈ 150 scene units away versus ≈ 1.3 km).

## Archival Plates in Repository (`public/assets/aistudio/`)

- `image_e290122c.png` — Section and plan of Montfaucon (Viollet-le-Duc, Plate 1)
- `image_c11429e1.png` — Perspective view from the road (Viollet-le-Duc, Plate 2)
- `image_c2124ea6.png` — Arched entrance portal and staircase: the illustration signed *Lacoste jeune* in Firmin Maillard, *Le gibet de Montfaucon* (Paris, Aubry, 1863; [Gallica](https://gallica.bnf.fr/ark:/12148/bpt6k6465798h/f12), same image as Commons `Montfaucon2.jpg`)
- ~~`image_8f1935d1.png`~~ — an unattributed generated panorama showing a closed four-sided gallows without a stair; removed (2026-12-22) and replaced by `public/assets/model-render.webp`, a render of this project's own model
- `image_34e997ff.png` — *Histoire de Paris* commemorative plaque (10th arr., rue de la Grange-aux-Belles)

### Earlier depictions (`public/assets/sources/`, added 2026-12-23)

All three are public-domain images taken from Wikimedia Commons.

- `fouquet-grandes-chroniques-c1460.jpg` — Jean Fouquet, *Grandes Chroniques de France*, c. 1455–1460, BnF Français 6465, fol. 236 r (detail; [Commons](https://commons.wikimedia.org/wiki/File:Fol._236.jpg), [Gallica](https://gallica.bnf.fr/ark:/12148/btv1b10538041t/f521))
- `chastillon-saint-louis-1608.jpg` — Claude Chastillon, view of the Hôpital Saint-Louis, 1608 (upper-left part of the sheet, cropped from the 4820 × 2164 scan; [Commons](https://commons.wikimedia.org/wiki/File:HopitalstLouis1608.jpg))
- `vassalieu-plan-1609.jpg` — plan of Paris by Vassalieu, 1609, detail with “Mont Foucon” ([Commons](https://commons.wikimedia.org/wiki/File:Montfaucon-in-medieval-period-800x1032.jpg); the Commons file comes from a blog scan and gives no shelfmark)

## Additional sources and comparison with the render — 2026-12-23

The images above were inspected and compared with the e2e baselines of the model (`e2e/__screenshots__/`: panorama, entrance, roadWalk, aerial). Sauval was read through Maillard's paraphrase (pp. 12–13) and quotation (pp. 96–97), not in the 1724 edition.

| Feature | Fouquet c. 1460 | Chastillon 1608 | Sauval (via Maillard) | Viollet-le-Duc 1861 | Model |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Tiers of beams | 2 (mid-height and top) | 2 | 2: “à moitié de leur hauteur et à leur sommet” | 3, by deduction | **3** |
| Pillars | thick, pointed caps; also along the near side (FR Wikipedia reads 4 × 4) | about 6 on the long hospital-facing side, about 4 on the short side | 16, square, 32–33 *pieds* (10.4–10.7 m) | 16 on three sides | 16 on three sides (6 back, 5 + 5 flanks), 9.8 m |
| Base | low, about a quarter of the pillar height | low, about a quarter | 2–3 toises high, 6–7 long, 5–6 wide (3.9–5.8 × 11.7–13.6 × 9.7–11.7 m), 10–12 courses | plan as drawn | 14.4 × 12.4 × 4.6 m |
| Entrance | not visible | small arched door low in the base on the hospital side, a path winding down from it | ramp of broad stones closed by a solid door; side not stated | stair in a slot on the open side, door with leaves | stair in a projecting gateway on the open side, facing away from Paris |
| Cellar | — | — | cave in the middle of the mass | dotted cellar B, orifice C, drain door D on a flank | vault, hatch C, door D on the +X flank |
| Cross | — | tall cross on the slope west of the path | “une grande croix de pierre” still standing in 1650 | cross beside the road | wayside cross beside the road on the +Z side |
| Chains | — | — | iron chains 1.5 m long (Maillard's figure) | — | chains and ropes of varying length |

What agrees:

- **Sixteen pillars on three sides and one open side** (Sauval, Viollet-le-Duc). Chastillon's long row of about six pillars facing the hospital fits Sauval's six along the back, so the open stair side faced away from the hospital and Paris. This supports the 180° turn of the monument group recorded under *Scene axes*.
- **Cross beside the approach** (Chastillon, Vassalieu, Truschet–Hoyau, Sauval).
- **Base height** 4.6 m lies inside Sauval's 3.9–5.8 m.
- **Arched gateway over the stair foot** follows the Lacoste jeune engraving.

What differs:

- **Tiers.** Every source older than Viollet-le-Duc that shows or describes the beams gives two tiers; the model has three (`tierHeights = [3.1, 6.32, 9.54]` in `monument.ts`), following his deduction. FR Wikipedia notes that engravings show two or four tiers. This is the largest difference and was left as is; switching to two tiers would cut the bays from 45 to 30.
- **Footprint.** 14.4 × 12.4 m is 0.7–0.8 m beyond Sauval's upper bound (13.6 × 11.7 m).
- **Pillar height.** 9.8 m against Sauval's 10.4–10.7 m.
- **Base-to-pillar ratio.** Fouquet and Chastillon draw the base at about a quarter of the pillar height; the model has 0.47, which is within Sauval's figures (0.37–0.55). The two images are small and not to scale.
- **Door in the base.** Chastillon draws a small arched door on the long hospital-facing side with a path to it. The model's back wall on that side is plain, and its drain door D is on a flank as on Viollet-le-Duc's plan.
- **Pillar caps.** Fouquet's pillars end in pointed caps (Sauval's *chaperons*); the model's pillars end flat.

Vassalieu's 1609 sign (a lattice tower with corner finials and three or four levels, two small gallows beside it) is too schematic to compare. The 19th-century drawings by F. A. Pernot in the Musée Carnavalet (D.6635–D.6639, CC0) repeat Chastillon's view and add nothing independent. François Dubois's *Saint Bartholomew's Day Massacre* shows the gibbet as a small open frame on a white base.

Not consulted: Sauval's 1724 edition itself (vol. 2, pp. 584–612); A. de La Villegille, *Des anciennes fourches patibulaires de Montfaucon* (1836); Pierre Prétou, “Le gibet de Montfaucon : l'iconographie d'une justice royale entre notoriété et désertion”, in *La mort pénale* (PUR, 2015), pp. 95–114, which is the current study of the iconography.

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

