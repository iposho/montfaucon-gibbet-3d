# Application Architecture

The application is built with **React 19 + TypeScript + Three.js + Tailwind CSS 4** (bundled by **Vite 8**). The UI layer and 3D engine are strictly separated: React manages interface state, localization, and hotspot cards, while `MontfauconSceneController` encapsulates the WebGL renderer, scene graph, lighting, post-processing, and animation loop.

## Module Layout

```text
src/
├── App.tsx                       # Root UI state, keyboard shortcuts (1-7, H, Esc), 3D pin projection
├── components/
│   └── PanoramaHUD.tsx           # Trilingual HUD, compact 2-row bottom dock, hotspot card, archive modal
├── data/
│   ├── montfauconData.ts         # Camera presets, atmosphere configs, 8 hotspot coords, archival plates
│   ├── i18n.ts                   # Complete RU / EN / FR translations and historical chronicle
│   └── __tests__/
│       └── montfauconData.test.ts # Unit tests for data, localization, and public/ assets
└── scene/
    ├── MontfauconScene.ts        # Three.js controller: renderer, camera, OrbitControls, PMREM, tick()
    ├── monument.ts               # Monument: instanced ashlar masonry, 16 pillars, vault, beams, chains, stairs
    ├── terrain.ts                # Butte de Montfaucon heightfield (groundHeightAt), Meaux road, boulders, trees
    ├── surroundings.ts           # GLSL FBM sky dome, wayside cross, monk easter egg, Paris, Saint-Louis, ravens
    ├── atmosphereEffects.ts      # GPU-swayed instanced grass, wind dust particles, torch embers & glow halos
    ├── skyEnvironment.ts         # Dynamic outdoor sky-driven PMREM environment map generator
    ├── realismShaders.ts         # World-space weathering, POM, soot, wetness, height fog GLSL hooks
    ├── postProcessing.ts         # EffectComposer pipeline (MSAA HDR, GTAO, SunShafts, Bloom, Grade, Output)
    ├── textures.ts               # Procedural 1024×1024 PBR maps and material library
    ├── pbrTextures.ts            # Async loader for 2K CC0 PBR sets in public/textures/ with fallback
    └── ambientAudio.ts           # Procedural Web Audio synthesizer (wind, chain creaks, raven calls)
```

## 3D Scene Graph & Data Flow

```mermaid
flowchart LR
  UI["App.tsx + PanoramaHUD.tsx\n(React 19, RU/EN/FR)"] -->|"camera, atmosphere,\ncutaway, wind, toggles"| Ctrl["MontfauconSceneController\n(Three.js WebGLRenderer)"]
  Ctrl -->|"8 projected hotspots\n(x, y, visible)"| UI
  Ctrl --> Mon["monument.ts\n(InstancedMesh masonry,\n16 pillars, vault B, hatch C)"]
  Ctrl --> Ter["terrain.ts\n(Butte de Montfaucon,\nroad, trees)"]
  Ctrl --> Sur["surroundings.ts\n(sky, cross, monk,\nParis, Saint-Louis, ravens)"]
  PBR["pbrTextures.ts\n(Poly Haven CC0)"] -->|"async upgrade"| Ctrl
  Proc["textures.ts\n(1024px PBR + GLSL)"] --> Ctrl
```

## Performance & Rendering

- **Instanced Masonry (`InstancedMesh`):** All dressed limestone blocks for the podium and 16 pillars are rendered via 3 chipped-block variants over a dark recessed mortar core (`mortarCoreMat`), split into solid masonry and the cutaway western wall (`cutawayWallGroup`). Each block gets a randomized UV offset and rotation via `aStoneUv`. The podium profile follows Viollet-le-Duc's plate: projecting plinth course, coursed ashlar walls with corner-trimmed openings, overhanging cornice, a pointed-arch charnel doorway with oak door and bone heap on `-X`, and an open 20-step staircase in a slot cut through `+Z` between two coped parapets with square newel piers.
- **Smooth Cutaway Reveal:** The western wall (`-X`) with its arched charnel doorway smoothly dissolves via `opacity` and vertical offset, revealing the pointed Gothic vault of the ossuary (`B`), dusty bone mound, shrouded silhouettes, and feathered light shafts.
- **Lighting & Atmosphere:** 3-point rig (`HemisphereLight` + `DirectionalLight` with `PCFShadowMap` 2048×2048 on desktop / 1024×1024 on mobile, ±22 m frustum, `radius = 1.35`, throttled to 15 Hz via `autoUpdate = false` + `rimLight`), outdoor sky-driven PMREM (`skyEnvironment.ts`) rebuilt per atmosphere preset, and `FogExp2` blended with valley height-fog.
- **Post-Processing (Desktop GPU):** `EffectComposer` with multisampled HDR render target (`samples: 4`), `GTAOPass` (0.65× resolution, 8 samples), screen-space volumetric sun/moon shafts (`SunShaftsShader`, driven by `AtmospherePreset.godRayIntensity` / `godRayThreshold`), `UnrealBloomPass`, subtle film grain/vignette, and `OutputPass` (`NeutralToneMapping` (Khronos PBR Neutral; `?tm=aces|agx` for A/B)). Disabled automatically on touch devices and software WebGL.
- **3D Marker Projection:** `MontfauconSceneController` projects the 8 `ARCHITECTURAL_HOTSPOTS` into screen space with zero per-frame allocations (reusing vectors/buffers) and skips DOM writes whenever the camera has not moved.
- **Software WebGL Safeguard:** When `SwiftShader` / `llvmpipe` is detected, pixel ratio is capped at `1`, shadows and damping are disabled, and rendering falls back to a direct fence-synced loop.
