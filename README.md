# Gibet de Montfaucon — Interactive 3D Historical Panorama

![Gibet de Montfaucon — Interactive 3D Historical Panorama](public/assets/readme-hero.jpg)

An interactive, museum-grade 3D WebGL architectural reconstruction and panoramic simulator of the medieval **Gibbet of Montfaucon** (*Gibet de Montfaucon*), the principal royal gallows (*fourches patibulaires*) of medieval Paris and the Kingdom of France.

Built with **React**, **TypeScript**, **Three.js**, and **Tailwind CSS**, the application reconstructs the Butte de Montfaucon and its surrounding Parisian horizon based on the architectural plates of **Eugène Viollet-le-Duc**, the historical chronicles of **Henri Sauval**, 17th–19th-century engravings, and multilingual historical records.

> **Documentation:** See [`docs/README.md`](docs/README.md) for the technical [Architecture Guide](docs/ARCHITECTURE.md), [Historical Sources & Proportions](docs/HISTORICAL_SOURCES.md), and [Assets & PBR Pipeline](docs/ASSETS_AND_PBR.md).

---

## Historical Background

Standing atop a prominent mound northeast of the medieval Wall of Charles V—roughly 150 meters from today's **Place du Colonel-Fabien** in Paris's 10th arrondissement—the Gibbet of Montfaucon functioned from the Middle Ages until the reign of Louis XIII and was finally dismantled in **1760**.

- **Origins & Stone Reconstruction (c. 1303–1314):** Replacing earlier timber gallows dating back to the 11th–13th centuries, the monumental masonry structure was built under King Philip IV the Fair by his chamberlain **Enguerrand de Marigny** (who was himself hanged there in April 1315) and later repaired by royal treasurer **Pierre Rémy** (hanged there in May 1328).
- **Architecture:** A thick masonry podium (approx. **14 × 10–12 m**, **4.6 m** high) enclosing a pointed vaulted underground **charnel house** (*charnier* / *caveau*), surmounted on three sides by **16 rough-hewn limestone pillars** (~10 m tall) connected by three tiers of braced oak crossbeams capable of holding 45–60 condemned prisoners.
- **Surroundings & Decline:** Accessed from the royal road from Paris to Meaux via an arched gateway and stone staircase, the mound overlooked the fortified skyline of Paris and **Notre-Dame de Paris**. The construction of **Hôpital Saint-Louis** (1607–1612) by Henry IV and the expansion of Paris's northern suburbs led to its abandonment and 1760 demolition. In **1954**, excavations on *rue de la Grange-aux-Belles* uncovered remnants of two stone pillar foundations and human bones.
- **Cultural Legacy:** Immortalized in the finale of Victor Hugo's *Notre-Dame de Paris* (*The Hunchback of Notre-Dame*, 1831) and François Villon's *Ballad of the Hanged Men*.

---

## Key Features

### 3D Architectural & Environmental Reconstruction
- **Physical 3D Stone Masonry & Architectural Details:** Podium walls, entrance gatehouse, overhanging weathered cornice slabs, voussoir arches with prominent keystones, and all 16 pillars are built from 3 instanced, hand-hewn chipped limestone block variants with subtle medieval micro-jitter. Horizontal oak crossbeams (with subtle gravity sag, forged iron mortise collars, and carved stone corbels) follow Viollet-le-Duc's plates with 1 centered chain/rope per bay, paired with arched oak entrance doors, forged iron hardware, uneven courtyard flagstones, creeping ivy/moss tufts, and museum-grade ossuary remains inside the vaulted cellar.
- **Procedural PBR + Scanned CC0 Materials & World-Space Weathering:** Runtime-generated 1024×1024 albedo, Sobel normal, roughness, AO, and metalness maps upgraded asynchronously on startup to 2K scanned Poly Haven CC0 PBR sets (`limestone`, `ground`, `road`, `wood`, `iron`; see `public/textures/CREDITS.md`). A custom GLSL `onBeforeCompile` weathering pipeline (`realismShaders.ts`) adds world-space anti-tiling macro-noise, rising basal dampness & moss, under-cornice & pillar-base grime, rust streaks under beam tiers, ochre-grey *Caloplaca* lichen, worn staircase treads, wet courtyard puddles & road ruts, sun-bleached weathered oak patina, close-range limestone micro-grain (`detailGrain`, LOD < 22 m), and valley height-fog pooling below the mound.
- **Outdoor Sky-Driven IBL, Multi-Layer Clouds, 2048² Shadows & Post-Processing:** Dynamic sky-dome PMREM environment maps (`skyEnvironment.ts`) rebuilt per atmosphere preset, 2-layer clouds with Mie silver-lining scattering, reactively updated `2048×2048` directional PCF shadow maps (~2 cm/texel; `1024²` on mobile), GPU-swayed instanced grass (`atmosphereEffects.ts`), wind dust & torch embers/glow, and a hardware-accelerated `EffectComposer` pipeline (`postProcessing.ts`) with 4× MSAA HDR buffers, 0.65×-resolution 8-sample `GTAOPass`, screen-space volumetric sun shafts, restrained `UnrealBloomPass`, subtle cinematic vignette & micro film grain, and `OutputPass` (`NeutralToneMapping` (Khronos PBR Neutral; `?tm=aces|agx` for A/B)), with automatic mobile GPU profiling and software WebGL fallback.
- **Staged Progress Loader, Engraving Overlay, Persistence & Caching:** Non-blocking async scene initialization with a trilingual progress overlay (`RU` / `EN` / `FR`) showing the active build stage while 2K PBR textures stream in seamlessly after the first frame, interactive Viollet-le-Duc **Engraving Comparison Overlay** with opacity slider, `localStorage` settings persistence, Vite code-splitting (`three-core` / `react-vendor`), and Vercel client-side HTTP caching (`vercel.json`: 1-year `immutable` JS/CSS, 30-day 2K PBR textures).
- **Branding & Social Metadata:** Custom heraldic logo/favicon (`public/assets/logo.png`, `public/favicon.png`), English Open Graph preview card (`public/assets/og-image.jpg`), and live deployment at [monfaucon.kuzyak.in](https://monfaucon.kuzyak.in).
- **Interactive Cutaway Cross-Section:** Smoothly dissolves the western masonry wall to reveal the pointed Gothic barrel-vaulted underground charnel house, wrought-iron barred opening, and central floor trapdoor (`C` on Viollet-le-Duc's plan).
- **Parisian Landscape & Landmarks:**
  - Raised *Butte de Montfaucon* mound, winding dirt track from the Paris–Meaux road, stepped Gothic wayside cross, sculpted medieval travelers & hooded monk, scattered limestone rubble, leaning roadside oak stakes, and an abandoned spoked cart wheel with broken planks.
  - **Living details:** wind sways tree limbs and foliage on the GPU, chimney smoke rises over Paris, road travelers pace back and forth, instanced pebbles and wet mud patches dot the ground, and puddles with mirror-smooth water reflect the sky in wet weather.
  - **Hanged figures:** five seeded archetypes (hooded robe, bareheaded tunic, bound with hands behind, barefoot in shirt, skeletal remains) with varied stature, head tilt and limb pose, woven-cloth relief, and slow rope twist in the wind.
  - Authentic Île-de-France tree silhouettes (English oaks, elms, Lombardy poplars, and windswept ridge hawthorns) with multi-order curved branches and crossed alpha-cutout botanical leaf-sprig canopies.
  - Distant fortified **Wall of Charles V**, suburban villages (*La Villette / Belleville*), **Hôpital Saint-Louis** pavilion and walled gardens, and a detailed Gothic **Notre-Dame de Paris** (twin flat-topped West Towers, a painted procedural West facade with triple portals and archivolts, Gallery of Kings, Great Rose Window, paired lancets and louvered belfry openings, projecting transepts, exterior flying buttresses, rounded apse, and slender crossing *flèche*). Distant plaster walls and slate roofs use scanned CC0 PBR sets and the far skyline is softly blurred by a light depth-of-field pass.

### Interactive Controls & Simulation
- **7 Curated Camera Presets:** *Hilltop Panorama*, *View from the Hôpital Saint-Louis side*, *Arched Portal & Staircase*, *Podium Cutaway & Charnel Vault*, *Vista of Medieval Paris*, *Raven's View (Aerial Plan)*, and *Road from Paris to Meaux*.
- **Night Sky & City Lights:** twinkling procedural stars and a mottled moon disc (clouds drift in front of both), glowing windows across distant Paris at night and in heavy storms, and chimney smoke that takes on the colour of the haze.
- **Eye Adaptation & Wet Weather Memory:** exposure eases when the view changes between bright and dark (average luminance read back asynchronously from a 16×16 meter pass), stone soaks gradually in rain and dries slowly afterwards, and water drips from beams, chains and ropes once everything is wet.
- **Living Ravens:** perched birds peck, hop and call; each caw is spatialised at the bird that makes the beak move.
- **5 Weather Presets + Continuous Time of Day:** *Overcast Day*, *Crimson Dusk*, *Morning Fog* (drizzle), *Moonlit Night*, and *Thunderstorm* (heavy rain, double-strike lightning with a jagged bolt, sky-dome flash, and delayed synthesized thunder). A dock slider blends night → dawn → day → dusk → night continuously. Procedural animated FBM clouds with sun-ward self-shadowing and bright sun-facing rims, horizon-matched fog with sun in-scattering, drifting cloud shadows on the ground, and flickering wall torches.
- **Scene Element Toggles:**
  - **Birds (`Птицы` / `Birds` / `Oiseaux`):** Toggle the flock of 26 circling ravens and 10 perched ravens (also mutes synthesized raven calls in ambient audio).
  - **Historical Figures (`Висельники` / `Hanged` / `Pendus`):** Toggle non-graphic, museum-grade medieval shrouded silhouettes suspended from selected gallows bays with weighted wind-sway physics (enabled by default for the reference panorama).
  - **Architectural Markers:** Toggle 8 interactive 3D-projected hotspot pins (including the central **Charnel Well / Trapdoor `C`** above the ossuary cellar) with smooth camera fly-to transitions and historical annotations.
  - **Cutaway, Auto-Orbit, Time-of-Day & Wind Strength Sliders:** Real-time control over podium cutaway, slow panoramic orbit, and hilltop wind intensity affecting cloud drift, chain sway, and ambient wind sound.
- **100% Procedural, Spatial Web Audio Soundscape:** HRTF-panned raven caws and chain creaks positioned around the tower and on the hanging chains (the listener follows the camera), pink-noise wind with random gusts tied to the wind slider, and synthesized thunder in storms — zero external audio dependencies.
- **Adaptive Quality & Built-in Profiler:** A frame-time governor steps through 5 quality tiers (render scale, MSAA, distance depth-of-field, GTAO, sun shafts, bloom, stone shader detail) to hold the frame rate; `Q` overrides it, `P` shows a live FPS / draw-call overlay, `B` runs an automated benchmark over all camera and weather presets, and `G` measures what each effect costs on your GPU.

### Trilingual Museum Interface (`RU` / `EN` / `FR`)
- Instant switching between **Russian (`RU`)**, **English (`EN`)**, and **French (`FR`)** persisted in `localStorage` (and selectable via `?lang=ru|en|fr` URL query parameter).
- **Archive & History Lightbox:**
  - **Plates & Drawings Tab:** High-resolution viewer for Viollet-le-Duc's section and perspective plates, 19th-century engravings, visual reconstruction references, and the modern Parisian *Histoire de Paris* plaque.
  - **History & Chronicle Tab:** Structured historical overview, architectural measurements (Sauval & Viollet-le-Duc), chronological timeline (11th century to 1954), notable historical figures (1278–1572), and literary context sourced from Wikipedia.

---

## Controls & Keyboard Shortcuts

| Input | Action |
| :--- | :--- |
| **Left-click + Drag** | Orbit camera around the monument |
| **Right-click + Drag** | Pan across the hilltop panorama |
| **Scroll Wheel / Pinch** | Zoom in and out (clamped safely above terrain) |
| **Keys `1` – `7`** | Fly smoothly to camera presets 1 through 7 |
| **Key `H`** | Collapse / expand the bottom control dock (Zen mode) |
| **Key `Q`** | Cycle quality: auto → high → medium → low |
| **Key `P`** | Toggle the FPS / draw-call / quality-tier overlay |
| **Key `B`** | Run the automated benchmark (keep the tab visible, ~2 min) |
| **Key `G`** | Measure the GPU cost of each effect at the current tier (~1 min) |
| **Key `Esc`** | Close the active hotspot detail card |

---

## Tech Stack

- **Frontend:** React 19, TypeScript 5, Tailwind CSS 4, Lucide Icons
- **3D Graphics:** Three.js (`OrbitControls`, sky-driven PMREM IBL, `EffectComposer` with MSAA HDR buffers, `GTAOPass` / distance depth-of-field / sun shafts / quarter-res `UnrealBloomPass` / `OutputPass`, `InstancedMesh`, 2048² PCF shadows, custom GLSL sky dome, valley height-fog, and PBR weathering shader hooks)
- **Audio:** Native Web Audio API procedural synthesis
- **Build Tooling:** Vite 8

---

## Project Structure

```text
├── index.html                    # Entry HTML with Cyrillic/Latin typography & metadata
├── public/assets/aistudio/       # Archival drawings, engravings, and reference plates
├── src/
│   ├── App.tsx                   # Root app state, keyboard shortcuts & 3D hotspot pins
│   ├── main.tsx                  # React DOM entry point
│   ├── index.css                 # Tailwind CSS & custom studio slider styling
│   ├── components/
│   │   └── PanoramaHUD.tsx       # Trilingual HUD, bottom dock, hotspot card & archive modal
│   ├── data/
│   │   ├── montfauconData.ts     # Camera presets, lighting/atmosphere configs & hotspot coords
│   │   └── i18n.ts               # Full RU / EN / FR translations & Wikipedia historical data
│   └── scene/
│       ├── MontfauconScene.ts    # Three.js controller, 2048² lighting, resize & GPU-safe loop
│       ├── monument.ts           # Instanced 3D ashlar stone podium, 16 pillars, beams, chains & figures
│       ├── terrain.ts            # Butte de Montfaucon terrain, roads, boulders & Parisian trees
│       ├── surroundings.ts       # Sky dome, Notre-Dame, Wall of Charles V, Hôpital Saint-Louis, travelers, micro-props & ravens
│       ├── atmosphereEffects.ts  # GPU grass, wind dust, rain, pebbles & mud, torch embers
│       ├── mergeStatic.ts        # Merges static meshes per material (draw-call reduction)
│       ├── windSway.ts           # Shared GPU wind sway for tree limbs and foliage
│       ├── perfStats.ts          # FPS / draw-call overlay (P) used by the benchmark and profiler
│       ├── textures.ts           # Procedural 1024×1024 PBR maps & material library
│       ├── pbrTextures.ts        # Async loader for 2K CC0 Poly Haven PBR texture sets
│       ├── skyEnvironment.ts     # Dynamic outdoor sky-driven PMREM IBL generator
│       ├── realismShaders.ts     # World-space weathering, anti-tiling macro-noise & valley height-fog
│       ├── postProcessing.ts     # EffectComposer pipeline (MSAA, GTAO, sun shafts, Bloom, film grade, OutputPass)
│       └── ambientAudio.ts       # Procedural spatial Web Audio: wind gusts, chains, ravens & thunder
└── vite.config.ts                # Vite configuration
```

---

## Getting Started

### Prerequisites
- **Node.js** 18+ (or Bun)
- A modern browser with **WebGL2** support

### Installation & Local Development

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Configure your GitHub repository link
cp .env.example .env
# Edit .env and set VITE_GITHUB_URL="https://github.com/<your-user>/<your-repo>"

# 3. Start the development server
npm run dev
```

### Type-Check & Production Build

```bash
# Run TypeScript check
npm run lint

# Build production bundle to dist/
npm run build
```

---

## Historical & Archival Sources

- **Eugène Viollet-le-Duc**, *Dictionnaire raisonné de l'architecture française du XIe au XVIe siècle* (1854–1868), article *"Fourches patibulaires"* (Section, Plan, and Perspective Plates).
- **Henri Sauval**, *Histoire et recherches des antiquités de la ville de Paris* (1724).
- **Jean Fouquet**, *Grandes Chroniques de France* (c. 1455–1460, BnF Français 6465, fol. 236) — the earliest detailed depiction.
- **Claude Chastillon**, view of the Hôpital Saint-Louis (1608) with the gibbet on its mound, and **Vassalieu's** plan of Paris (1609).
- **Firmin Maillard**, *Le gibet de Montfaucon* (1863) — Sauval's description retold, and the Lacoste jeune engraving of the entrance.
- **Wikipedia** articles: *Gibet de Montfaucon* (FR), *Gibbet of Montfaucon* (EN), and *Монфокон (виселица)* (RU).
- **Ville de Paris** — *"Histoire de Paris"* commemorative plaque, rue de la Grange-aux-Belles (10th arrondissement).

---

## Roadmap & Changelog

- What shipped and when: [`CHANGELOG.md`](CHANGELOG.md)
- What comes next, by priority: [`docs/ROADMAP.md`](docs/ROADMAP.md)

## License

This project is available under the [CC BY-NC-SA 4.0](LICENSE) (Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International) license. Commercial use is not permitted.
