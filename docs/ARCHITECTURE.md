# Application Architecture

The application is built with **React 19 + TypeScript + Three.js + Tailwind CSS 4** (bundled by **Vite 8**). The UI layer and 3D engine are strictly separated: React manages interface state, localization, and hotspot cards, while `MontfauconSceneController` encapsulates the WebGL renderer, scene graph, lighting, post-processing, and animation loop.

## Module Layout

```text
src/
├── App.tsx                       # Root UI state, keyboard shortcuts (1-7, H, Q, P, B, G, J, Esc), 3D pin projection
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
    ├── postProcessing.ts         # EffectComposer pipeline (MSAA HDR, GTAO, SunShafts, distance DoF, Bloom, Grade, Output)
    ├── mergeStatic.ts            # Bakes static sub-meshes into one mesh per material (draw-call reduction)
    ├── windSway.ts               # Shared GPU wind sway (bark / leaf modes) chained onto existing materials
    ├── perfStats.ts              # FPS / draw-call overlay (P), benchmark reports
    ├── textures.ts               # Procedural 1024×1024 PBR maps and material library
    ├── pbrTextures.ts            # Async loader for 2K CC0 PBR sets in public/textures/ with fallback
    └── ambientAudio.ts           # Procedural spatial Web Audio (HRTF caws & creaks, wind gusts, thunder)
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

- **Draw-Call Reduction (`mergeStatic.ts`):** `mergeStaticByMaterial(root)` collapses static sub-meshes into one mesh per (material, shadow flags, attribute layout), baking transforms relative to `root`. It is applied to trees, distant Paris / hospital / villages, chain & rope sway pivots, hanged figures, static beams and ladders, the vault, the entrance and the cloned GLB ossuary bones. Animated or toggled subtrees are flagged `userData.noMerge`. Result: ~3040 → ~500 scene objects and ~1200–1800 → ~440–640 draw calls per frame.
- **Adaptive Quality Governor:** `MontfauconSceneController` averages frame time over ~45-frame windows and moves between 5 tiers (render scale 1.5 → 0.8, MSAA 4 → 0, depth-of-field, GTAO, sun shafts, bloom and the stone-shader `uDetail` level) when the average exceeds ~21 ms or drops below ~10.5 ms (with cooldowns). `Q` pins a tier; `B` and `G` pause the governor while they measure.
- **Stone Shader LOD:** high-frequency weathering layers (pores, lichen, cap streaks, rust streaks, fine moss) are skipped beyond 24–60 m, and `uDetail` (shared uniform) removes parallax and fine layers on the lower quality tiers.
- **Profiling Tools:** `P` overlay (fps, ms, calls, triangles, geometries, textures, tier), `B` benchmark across all camera and weather presets, `G` per-effect cost breakdown (median frame time with each effect disabled in turn). In dev builds the controller is exposed as `window.__mf`.
- **Weather & Time of Day:** `AtmospherePreset` carries sky/fog/light colours, `rainIntensity`, `cloudShadow` and `lightning`. The `storm` preset drives rain, random double-strike lightning (a jagged `LineSegments` bolt, a sky-dome `uFlash`, an IBL / exposure kick) and `onThunder` → synthesized thunder. `setTimeOfDay(t)` blends the neighbouring presets (night → dusk → overcast → dusk → night) into a scratch preset every call; discrete preset buttons leave the mode.
- **Night & Adaptation:** the sky shader derives `uNight` from the blended horizon luminance (stars, moon disc) and a window-light level that also fires in storms; `LuminanceMeterPass` renders the HDR frame into a 16×16 target and the controller reads it with `readRenderTargetPixelsAsync` to ease exposure (`sqrt(slow ref / live)`, clamped 0.85–1.2, reference reset on weather change). `rainWet` accumulates in rain and decays afterwards, driving `uWetness` and the drip particles.
- **Distance Depth-of-Field:** `DistanceBlurShader` reads GTAO's depth pre-pass and blurs only geometry beyond ~55–140 m (the sky dome at ~235 m is skipped), so it costs nothing in the foreground and is disabled together with GTAO.
- **Spatial Audio:** the controller reports the camera pose to `MontfauconAmbientAudio.setListener`; raven caws and chain creaks use HRTF `PannerNode`s at positions around the tower and on the hanging chains.

- **Instanced Masonry (`InstancedMesh`):** All dressed limestone blocks for the podium and 16 pillars are rendered via 3 chipped-block variants over a dark recessed mortar core (`mortarCoreMat`), split into solid masonry and the cutaway western wall (`cutawayWallGroup`). Each block gets a randomized UV offset and rotation via `aStoneUv`. The podium profile follows Viollet-le-Duc's plate: projecting plinth course, coursed ashlar walls with corner-trimmed openings, overhanging cornice, a pointed-arch charnel doorway with oak door and bone heap on `-X`, and an open 20-step staircase in a slot cut through `+Z` between two coped parapets with square newel piers.
- **Smooth Cutaway Reveal:** The western wall (`-X`) with its arched charnel doorway smoothly dissolves via `opacity` and vertical offset, revealing the pointed Gothic vault of the ossuary (`B`), dusty bone mound, shrouded silhouettes, and feathered light shafts.
- **Lighting & Atmosphere:** 3-point rig (`HemisphereLight` + `DirectionalLight` with `PCFShadowMap` 2048×2048 on desktop / 1024×1024 on mobile, ±22 m frustum, `radius = 1.35`, re-rendered only when the sun moves or a caster changes via `autoUpdate = false` + `rimLight`), outdoor sky-driven PMREM (`skyEnvironment.ts`) rebuilt per atmosphere preset, and `FogExp2` blended with valley height-fog.
- **Post-Processing (Desktop GPU):** `EffectComposer` with multisampled HDR render target (`samples: 4`), `GTAOPass` (0.65× resolution, 8 samples), screen-space volumetric sun/moon shafts (`SunShaftsShader`, driven by `AtmospherePreset.godRayIntensity` / `godRayThreshold`), `UnrealBloomPass`, subtle film grain/vignette, and `OutputPass` (`NeutralToneMapping` (Khronos PBR Neutral; `?tm=aces|agx` for A/B)). Disabled automatically on touch devices and software WebGL.
- **3D Marker Projection:** `MontfauconSceneController` projects the 8 `ARCHITECTURAL_HOTSPOTS` into screen space with zero per-frame allocations (reusing vectors/buffers) and skips DOM writes whenever the camera has not moved.
- **Software WebGL Safeguard:** When `SwiftShader` / `llvmpipe` is detected, pixel ratio is capped at `1`, shadows and damping are disabled, and rendering falls back to a direct fence-synced loop.
