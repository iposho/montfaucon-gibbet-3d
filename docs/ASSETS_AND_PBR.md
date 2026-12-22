# Assets & PBR Texture Pipeline

The scene uses a hybrid pipeline: procedural 1024×1024 PBR maps (`src/scene/textures.ts`) are generated immediately at startup so the first frame renders without blocking on network I/O, and `MontfauconSceneController` asynchronously downloads 2K scanned CC0 PBR sets (`src/scene/pbrTextures.ts`) from `public/textures/` in parallel with CPU geometry construction and swaps them in seamlessly when ready. If the network or files are unavailable, the scene keeps its procedural materials without errors.

## Scanned PBR Sets (`public/textures/`, Poly Haven CC0)

Each set contains 3 maps: `*_diff.jpg` (Albedo sRGB), `*_nor_gl.jpg` (OpenGL Tangent Normal), and `*_arm.jpg` (packed AO/R, Roughness/G, Metalness/B):

| Folder | Poly Haven Source | Scene Usage |
| :--- | :--- | :--- |
| `limestone/` | `rock_05` | Podium & 16 pillar blocks (`ashlarStone`), cutaway wall, courtyard deck (`courtyardStone`), wayside cross (`crossStone`), boulders (`rockStone`) |
| `wood/` | `rough_wood` | 3 tiers of oak crossbeams, ladders (`agedOak`), entrance & cellar doors (`gateOak`) |
| `iron/` | `rusty_metal_02` | Forged chains, hooks, cellar grate, beam collars, gate hinges & hatch ring (`wroughtIron`) |
| `ground/` | `grass_ground` | Hilltop surface (blended with terrain vertex-color masks) |
| `road/` | `gravel_ground_01` | Winding dirt track from Paris to Meaux |
| `paris_wall/` | `worn_plaster_wall` (1K WebP) | Distant Paris houses, ramparts and towers (`parisWallStone`), shared by desktop and mobile |
| `paris_roof/` | `roof_slates_02` (1K WebP) | Distant slate roofs and spires (`parisSlateRoof`) |
| `paris_rampart/` | `castle_brick_02_white` (1K WebP) | Charles V ramparts, towers and some stone houses (`parisRampartStone`) |
| `paris_clay/` | `clay_roof_tiles_02` (1K WebP) | Terracotta roofs of the city (`parisClayRoof`) |

## World-Space Weathering GLSL (`src/scene/realismShaders.ts`)

Limestone, oak, iron, ground, and road materials are patched via `onBeforeCompile` with world-space weathering:
- Non-repeating macro-noise albedo & roughness variation (anti-tiling) plus Lutetian ochre vs. cool grey tint breakup.
- Aspect-dependent weathering via `dot(worldNormal, uSunDir)` (sunlit faces drier and warmer; shaded/north faces darker and damper).
- Dynamic wetness roughness (`uWetness`) stronger in `overcast` and `fog` presets.
- Local-space arris edge wear, rising basal dampness, under-cornice & pillar-base grime, beam-tier rust streaks, black soot plumes above portal torches, ochre-grey *Caloplaca* lichen, worn staircase treads, and bird-roost streaks near pillar caps.
- Distance-culled 4-step **Parallax Occlusion Mapping (POM)** (`< 18 m`, disabled on mobile) reusing the AO map R channel as a zero-download height proxy.
- Valley **Height Fog** pooling below the Butte de Montfaucon across all scene meshes.

## Other Assets (`public/assets/`)

- `public/assets/readme-hero.jpg` — Hero preview image for the root `README.md`.
- `public/assets/logo.png` — Heraldic emblem used as app logo, `public/favicon.png`, and `public/apple-touch-icon.png`.
- `public/assets/og-image.jpg` — 1200×630 Open Graph social preview (render of the 3D model, ~120 KB JPEG, no text so it works for every language).
- `public/assets/easter-egg-monk.jpg` — Portrait texture for the hooded monk easter egg standing beside the entrance stairs on the upper courtyard.
