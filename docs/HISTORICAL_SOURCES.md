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

## Ossuary Vault (`B`) & Central Charnel Well (`C`)

In Viollet-le-Duc’s section and plan (Plate 1, `public/assets/aistudio/image_e290122c.png`), the massive masonry podium encloses an underground ossuary (*charnier / caveau*):

- **Vaulted chamber (`B`):** Pointed barrel vault (*voûte en berceau brisé*) spanning `~5.4 m` wide and `~8.8 m` long, reinforced with transverse stone ribs. Revealed interactively via **Cutaway** mode (`Разрез`).
- **Central charnel hatch (`C`):** Square `~1.4 × 1.4 m` opening in the center of the upper stone courtyard, sealed with a heavy limestone slab and forged iron lifting ring. Remains were dropped through it when chains on the upper beams were cleared for new executions. Marked in the 3D scene as **Pin #8**.
- **Podium articulation (Plate 1):** A projecting plinth course at grade, regular coursed ashlar walls, and an overhanging top cornice. On the western face (`-X`, marker `D` on the plan), a double-order pointed arch with a recessed reveal holds a closed arched plank-and-batten oak door, with a heap of bones and skulls spilling out at its foot.
- **Entrance staircase (`a`):** On the southern face (`+Z`), a straight 3.2 m slot is cut into the masonry between the two front corner piers. Twenty monolithic stone steps climb inside it to the upper deck, flanked outside by two high coped parapets ending in square newel piers with moulded caps. A matching wooden door on the 2D reference engraving by Lacoste Jeune was reinterpreted as the open stair seen in Viollet-le-Duc's plate.

## Archival Plates in Repository (`public/assets/aistudio/`)

- `image_e290122c.png` — Section and plan of Montfaucon (Viollet-le-Duc, Plate 1)
- `image_c11429e1.png` — Perspective view from the road (Viollet-le-Duc, Plate 2)
- `image_c2124ea6.png` — Arched entrance portal and staircase (19th-c. engraving, Lacoste Jeune)
- `image_8f1935d1.png` — Artistic overcast panorama reconstruction reference
- `image_34e997ff.png` — *Histoire de Paris* commemorative plaque (10th arr., rue de la Grange-aux-Belles)

## Historiographical Note (Wikipedia / Jean Fouquet vs. Viollet-le-Duc)

- **Timeline:** The earliest timber gallows appeared under Louis IX (13th c.), followed by the monumental stone reconstruction under Philip IV the Fair (Enguerrand de Marigny) and Charles IV. Active use ceased around **1627** (under Louis XIII), final demolition took place in **1760**, and archaeological excavations uncovered remnants of two pillar foundations in **1954**.
- **19th-century stylization:** Modern architectural historians note that Viollet-le-Duc’s famous 19th-century drawings depict Montfaucon with stricter symmetry and grandeur than 15th-century miniatures (such as those by Jean Fouquet). Our 3D model intentionally follows the classic architectural canon of Viollet-le-Duc and Henri Sauval’s measurements.
