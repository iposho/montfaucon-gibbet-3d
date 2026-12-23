---
title: Montfaucon in the browser: how the 3D reconstruction works under the hood
description: A technical walkthrough of the interactive 3D reconstruction of the Gibbet of Montfaucon in Three.js: instanced masonry, weathering shaders, sky-driven image-based lighting, the post-processing chain, adaptive quality and measurements on a real GPU.
---

The royal gallows of Montfaucon was pulled down in 1760. What survives is Henri Sauval's description, Eugène Viollet-le-Duc's drawings and a handful of older pictures. From those I built an interactive panorama that runs in the browser: about 16,000 lines of TypeScript and GLSL on Three.js, with no game engine and no ready-made model of the monument. This article covers how it is put together, which decisions held up, and which had to be redone after measuring.

![The Montfaucon 3D scene in the browser: stone podium, pillars and the Paris skyline](/assets/readme-hero.jpg)
*The finished scene: masonry built from separate blocks, the sky as a light source, height fog and distant Paris.*

The stack: React 19, TypeScript, Three.js 0.187, GLSL, the Web Audio API, Tailwind CSS 4, Vite 8, and Playwright for visual tests. The source is public: [github.com/iposho/montfaucon-gibbet-3d](https://github.com/iposho/montfaucon-gibbet-3d).

## What is being modelled

The stone gibbet went up soon after 1303, under Philip IV the Fair, on a mound north-east of the wall of Charles V, beside the road from Paris to Meaux. Today that is the 10th arrondissement, close to Place du Colonel-Fabien. Executions stopped around 1627–1629, after the Hôpital Saint-Louis was built next door.

The model rests on two sources. Dimensions come from Sauval (published in 1724), the form from the article "Fourches patibulaires" in Viollet-le-Duc's dictionary (1854–1868):

- a stone podium of roughly 14 × 10–12 m, 4.6 m high in the model (sources give 4 to 6 m);
- 16 pillars about 10 m tall on three sides of the podium, with the fourth side open and taken by the stair;
- three tiers of oak beams with chains;
- a vaulted charnel house inside the podium and a hatch in the middle of the deck through which remains were dropped into it.

![Section and plan of Montfaucon after Viollet-le-Duc](/assets/aistudio/image_e290122c.png)
*Section and plan from Viollet-le-Duc's dictionary: the main drawing the geometry follows.*

> Viollet-le-Duc's reconstruction is stricter and more symmetrical than the early pictures. Jean Fouquet's miniature (c. 1460), Chastillon's engraving (1608) and Sauval himself show two tiers of beams and a lower podium. The model has three: I follow Viollet-le-Duc on purpose and say so in the interface, in the Archive section.

## Application architecture

The interface and the 3D engine are kept strictly apart. React manages panel state, language and the marker cards. The `MontfauconSceneController` class owns the renderer, scene graph, lights, post-processing and the animation loop. React knows nothing about Three.js: it calls controller methods (`setAtmosphere`, `setTimeOfDay`, `setCutaway`, `setFreeView`) and gets back the screen coordinates of the eight markers.

| Module | Responsibility |
| --- | --- |
| `MontfauconScene.ts` | renderer, camera, lights, quality governor, the `tick()` loop |
| `monument.ts` | podium, 16 pillars, beams, chains, stair, charnel house |
| `terrain.ts` | the mound's heightfield (`groundHeightAt`), road, boulders, trees |
| `surroundings.ts` | sky, wayside cross, Paris, the hospital, ravens |
| `realismShaders.ts` | stone weathering, dampness, height fog |
| `postProcessing.ts` | the post-processing chain |
| `mergeStatic.ts` | merging static meshes per material |
| `ambientAudio.ts` | procedural spatial audio |

Markers are projected to screen space every frame, so that code allocates nothing: vectors and buffers are created once outside the loop. When the camera has not moved, the DOM write is skipped altogether.

## Masonry from blocks, not a textured box

Put a stone texture on a `BoxGeometry` and the edge comes out perfectly straight, which the eye catches at once. So the podium, cornices, arch and every pillar are assembled from separate blocks with `InstancedMesh`.

The generator `createSculptedStoneBlockGeo(variant)` produces three block shapes: cleanly dressed, with a chipped corner, and with a gouge. During placement each instance gets a small offset and tilt, and through the `aStoneUv` attribute its own texture offset and rotation. No two neighbouring stones look the same, although there are only three geometries. A dark recessed core (`mortarCoreMat`) sits under the blocks and reads as mortar joints.

The details come from the plate: a projecting plinth course, a cornice, an open stair of twenty steps between two parapets, and a pointed arch over its foot. The oak beams are let into the pillars and sag slightly (about 3 cm per span), with forged iron collars at the ends.

### The cutaway

The western wall lives in its own group, `cutawayWallGroup`. In cutaway mode it fades through opacity and slides down, revealing the pointed vault of the charnel house, the mound of bones and shafts of light from the grate. When a camera preset switched the cutaway on, it turns itself off once the camera is more than 25 m from the vault and comes back inside 18 m. A cutaway switched on by hand is never reverted.

![The charnel house under the podium in cutaway mode](/assets/share/vault.jpg)
*Cutaway mode: the western wall is removed and the ossuary vault is visible.*

## Materials: a procedural fallback and Poly Haven scans

Materials come in two layers. At start-up `textures.ts` generates procedural 1024×1024 PBR maps: FBM noise for colour, a Sobel filter for normals, separate roughness and occlusion maps. The first frame therefore never waits for the network.

While geometry is being built, `pbrTextures.ts` downloads scans from Poly Haven (CC0 licence) and swaps them in for the procedural maps. If the network is unavailable, the scene simply keeps its procedural materials. Each set is three files: colour, normals and a packed ARM map (occlusion in red, roughness in green, metalness in blue).

| Set | Poly Haven source | Used for |
| --- | --- | --- |
| `limestone` | `rock_05` | podium and pillar blocks, paving, cross, boulders |
| `wood` | `rough_wood` | beams, ladders, gate leaves |
| `iron` | `rusty_metal_02` | chains, hooks, grate, hinges |
| `ground` | `grass_ground` | the surface of the mound |
| `road` | `gravel_ground_01` | the Meaux road |
| `paris_*` | plaster, slate, brick, clay tiles | houses, walls and roofs of distant Paris |

The download had to be trimmed twice. First, converting JPG to WebP took the 2K sets from 19.5 to 10.6 MB. Then I moved ground and road to 1K: they fill half the screen, but under the weathering shader the difference from 2K cannot be seen, and the pair weighed 7.8 MB instead of 1.8. All textures now come to about 8 MB.

## Weathering shaders

Even a good 2K texture starts to repeat on a long wall. I extend the standard Three.js materials through `onBeforeCompile`: my own GLSL fragments are spliced into the stock `MeshStandardMaterial` shader, while lighting, shadows and image-based lighting stay as they are.

What the patch in `realismShaders.ts` does:

- noise in world coordinates modulates colour and roughness, so the texture repeat stops being visible;
- faces turned to the sun (`dot(worldNormal, uSunDir)`) are drier and warmer, shaded ones darker and damper;
- at the foot of the masonry the stone darkens and takes an olive tint, and grime collects under the cornices;
- rust streaks run below the beam tiers, soot rises above the torches at the gateway, and bird droppings mark the pillar caps;
- moss is built from three noise scales (zone, clump, speckle) and settles in the dark joints;
- a shared `uWetness` parameter rises during rain and decays slowly afterwards.

The moss had to be rewritten. In the first version it painted a whole block one flat green with a hard edge and looked like paint. It now follows the brightness of the stone itself and keeps its texture.

Closer than 18 m, four-step Parallax Occlusion Mapping switches on. There is no separate height map: the red channel of the ARM map, the occlusion that is loaded anyway, serves as height. Parallax is off on mobile.

### Height fog

The stock `FogExp2` depends on distance alone and covers the valley and the pillar tops equally. I added a term to the density that falls off with height:

```glsl
float mfHeightTerm = exp(-max(0.0, vMfWorldPos.y - uHeightFogBase) * uHeightFogFalloff);
float mfEffectiveDensity = fogDensity + uHeightFogDensity * mfHeightTerm;
float fogFactor = 1.0 - exp(-mfEffectiveDensity * mfEffectiveDensity * vFogDepth * vFogDepth);
```

The haze lies at the foot of the mound, while the pillars and beams stay crisp against the sky. The same fragment is attached to every material in the scene, trees and the distant city included; otherwise objects would stand out of the fog.

## Light: the sky as the light source

A common mistake in outdoor Three.js scenes is to use `RoomEnvironment`. It puts the white rectangular highlights of studio softboxes on metal. In `skyEnvironment.ts` the environment map is built from the sky itself: a small scene holds a dome with a horizon-to-zenith gradient, cloud breaks, a solar disc and light bounced from the ground, and a PMREM is baked from it:

```ts
const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
const envRT = pmrem.fromScene(envScene, 0.02);
```

The map is rebuilt on every weather change. Wrought iron and wet limestone immediately pick up highlights in the colour of the sky above them.

Direct light is a single `DirectionalLight` with a 2048×2048 shadow map on desktop and 1024×1024 on phones. The shadow frustum is narrowed to ±22 m around the monument, about 2 cm per texel, so shadows from chains and hooks stay sharp. The shadow map is not redrawn every frame (`autoUpdate = false`), only when the sun has moved or a shadow caster has changed.

### Weather and time of day

There are five atmosphere presets: overcast day, sunset, morning fog, moonlit night and thunderstorm. Each is a set of sky, fog and light colours plus rain intensity, cloud shadow and lightning. The time-of-day slider does not switch presets; it blends the two neighbouring ones into an intermediate preset on every `setTimeOfDay(t)` call.

The storm is several coordinated parts: a jagged bolt made of `LineSegments`, a flash of the sky dome, a brief kick to exposure and environment lighting, then thunder with a delay, as from a real distance to the strike. The stone gets wet gradually, and drops fall from the beams and chains.

Eye adaptation works like this: a separate pass renders the HDR frame into a 16×16 target, the controller reads it with `readRenderTargetPixelsAsync` and eases exposure within 0.85–1.2. On entering the dark vault the picture brightens over a second or two, not instantly.

## Post-processing

The frame goes through an `EffectComposer`. The passes, in order:

1. `RenderPass` renders the scene into a half-float HDR buffer.
2. `GTAOPass` adds occlusion in the block joints, under beams and on the steps; 65 % resolution, 8 samples.
3. `SunShaftsPass` draws screen-space shafts from the sun or moon at half resolution.
4. `DistanceBlurShader` applies a light depth of field only to geometry beyond 55–140 m; it reuses the depth buffer already computed for GTAO.
5. `UnrealBloomPass` adds a restrained glow at quarter resolution; it is skipped on a plain overcast day.
6. `LuminanceMeterPass` measures brightness for eye adaptation.
7. `CinematicGradeShader` applies vignette, grain and split toning of highlights and shadows.
8. `OutputPass` applies the Khronos PBR Neutral tone curve and outputs sRGB.
9. `SMAAPass` anti-aliases the finished image.

That last step came out of a measurement. Anti-aliasing was originally hardware 4× MSAA on the HDR buffers. A per-effect cost breakdown on a real graphics card (1440×812, pixel ratio 1.5) showed MSAA to be the most expensive part of the frame: 68 ms of 102. GTAO together with depth of field came second at 58 ms. Multisampling half-float buffers four times cost more than the rest of the render put together. Replacing it with SMAA on the final image removed most of that load.

The tone curve changed too. With ACES the stone near the torches went brick red, so Neutral is used now, and a URL parameter, `?tm=aces` or `?tm=agx`, is kept for comparison.

## A living scene

A static hill looks like a scale model, so the scene has a lot of small motion, nearly all of it computed on the graphics card:

- grass is one `InstancedMesh` and one draw call; the sway is computed in the vertex shader;
- tree limbs and foliage move through a shared `windSway.ts` module that is chained onto existing materials;
- ravens circle above the pillars and perch on the beams: they peck, hop and call, and each call is tied to a specific bird;
- travellers walk the road, windmills turn near distant Paris, smoke rises from chimneys, and windows glow at night and in storms;
- chains swing with the wind strength set by a slider in the interface.

The raven, bone and traveller models are GLB files from Poly Pizza; the skull is meshopt-compressed (676 → 304 KB). Everything else is built in code.

There is also a first-person free view: mouse and `W A S D`, and on a phone one finger looks while two fingers move. The limits live in `FREE_VIEW_LIMITS`: no lower than 1.7 m above the terrain, no higher than 55 m, no further than 88 m from the mound. The podium and pillars are solid, though you can fly over them.

![View from the mound towards medieval Paris](/assets/share/parisView.jpg)
*The view towards Paris. The city is drawn about 260 m from the mound, not the 3.5 km it really was: the scene is compressed for framing.*

## Sound without a single audio file

All sound is synthesised in the Web Audio API. Wind is filtered pink noise whose volume and timbre are modulated by a low-frequency oscillator, plus random gusts. Chain creaks and raven calls are assembled from oscillators and noise bursts. Thunder is a low thump with a long noise tail.

The sources are placed in space: calls and creaks go through a `PannerNode` with the HRTF model, and the controller passes the camera pose to `setListener` every frame. Fly around the monument and the chains are heard from the side where they hang.

## Performance: from measurements to decisions

Nearly every decision in this section followed a measurement instead of preceding it. Four tools are built into the scene:

| Key | What it does |
| --- | --- |
| `P` | overlay: frames per second, frame time, GPU time, draw calls, triangles |
| `B` | automated run across all cameras and weather presets |
| `G` | cost breakdown: median frame time with each effect disabled in turn |
| `J` | hitch probe: frames longer than 2.5 medians and what they coincide with |

GPU time comes from the `EXT_disjoint_timer_query_webgl2` extension (Chrome and Edge). This matters: when a laptop in low-power mode caps the rate at 30 frames, frame time says nothing about the real load, and GPU time does.

### What the measurements led to

**Draw calls.** The profiler showed 1,200–1,800 calls per frame: every twig, chain link and house of distant Paris was its own mesh. `mergeStaticByMaterial` walks a subtree, groups meshes by material, shadow flags and attribute layout, and bakes their transforms into one geometry. Animated and toggled groups are flagged `userData.noMerge`. The result: about 500 scene objects instead of 3,040, and 440–640 calls.

**Fill rate.** After merging it became clear that the frame is limited by the fragment shader, not by geometry. Hence the pixel-ratio cap of 1.5 on desktop, GTAO at 65 % resolution, and distance culling of the stone shader's fine layers: pores, lichen and streaks are not computed beyond 24–60 m.

**Start-up.** Initialisation used to run as one synchronous block, and the user stared at a black screen for a second or two. `init()` is now split into stages (renderer, materials, terrain, monument, surroundings, shaders, textures) with control handed back to the browser between them:

```ts
function yieldFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}
```

The loader shows the stage and a percentage in three languages, and textures download in parallel with geometry construction.

### The adaptive quality governor

The graphics card cannot be guessed in advance, so quality is tuned on the fly. There are five tiers:

| Tier | Pixel ratio | Anti-aliasing | Depth of field | GTAO and shafts | Bloom | Stone detail |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 1.5 | SMAA | yes | yes | yes | 1 |
| 1 | 1.25 | SMAA | no | yes | yes | 1 |
| 2 | 1.0 | SMAA | no | yes | yes | 0.5 |
| 3 | 1.0 | SMAA | no | no | yes | 0.5 |
| 4 | 0.8 | none | no | no | no | 0 |

The governor averages frame time over 45-frame windows. Above 21 ms on average the tier drops; below 10.5 ms it rises, but no sooner than 45 seconds after a drop, so quality does not bounce back and forth:

```ts
if (avgMs > 21 && this.qualityTier < QUALITY_TIERS.length - 1) {
  this.qualityNoUpgradeUntil = now + 45000;
  this.applyQualityTier(this.qualityTier + 1);
} else if (avgMs < 10.5 && this.qualityTier > 0 && now > this.qualityNoUpgradeUntil) {
  this.qualityNoUpgradeUntil = now + 20000;
  this.applyQualityTier(this.qualityTier - 1);
}
```

During a camera flight and while the user is dragging the scene, the window is reset: those frames are not representative. Three frames in a row longer than half a second drop a tier at once. The `Q` key pins a tier by hand.

Honest numbers: the last measurement on a laptop gave 14–18 frames per second at tier 0 and 34–46 at tier 2. That was before MSAA was replaced with SMAA, and the re-measurement is still to come. The goal, a steady 60 frames on the automatic tier of a mid-range laptop, is not confirmed yet.

### Phones and software rendering

Devices with a coarse pointer or a narrow screen get a lighter profile: pixel ratio no higher than 1.25, 1024×1024 shadows, 1K textures, no parallax and no post-processing chain. If the browser renders in software (SwiftShader or llvmpipe), pixel ratio falls to 1 and shadows are switched off. While the tab is hidden, rendering is paused.

## The site around the scene

A WebGL scene on its own is invisible to search engines and link previews, so a small static layer surrounds it.

- **Language in the URL.** Russian lives at the root, English at `/en/`, French at `/fr/`. After the build, `scripts/prerender.ts` writes a separate `index.html` per language with its own title, description, `hreflang`, JSON-LD and the history text inside `#root`. React replaces that text with the app on load.
- **Deep links.** `#vault`, `#entrance`, `#parisView` and the id of any marker open that view. The address follows the current view.
- **A preview per view.** A URL fragment never reaches the server, so the seven views have tiny `/view/<id>/` pages with their own Open Graph image. They forward to the app and are excluded from indexing.
- **Fonts** are served from the same domain (`@fontsource`), with no third-party requests at load.

### Visual tests

`npm run e2e` runs Playwright in headless Chromium on software WebGL. The test opens each of the seven views, checks that the camera landed on the preset and that the console is clean, and compares the canvas with a baseline screenshot, with a 10 % tolerance for clouds and walking travellers.

There was a trap here: on slow software rendering the governor lowered the quality, and the same view differed from the baseline by 15 %. Tests are now shot at a pinned tier. The console check also found a real bug: the compressed skull with Int16 attributes could not be merged with the other bones in Float32, and `mergeStaticByMaterial` had to learn to expand such attributes.

## What did not work and what comes next

- **Three.js is pinned at 0.187.** Version 0.188 removed the WebGL `GTAOPass` and kept only the WebGPU variant. Moving on means writing a custom occlusion pass or migrating to the WebGPU renderer.
- **KTX2 is not done.** The remaining 2K sets (limestone, wood, iron, about 3.3 MB) are still WebP: no Basis encoder is wired into the build.
- **Hitches are unexplained.** The `B` run showed a 95th percentile of 150–200 ms against a 40 ms average frame. The `J` key was written for exactly this, but the cause has not been found.
- **Puddle reflections** currently come from the environment map only. Real screen-space or planar reflections are planned.
- **Primary sources.** The texts are checked against French and English Wikipedia, but Sauval's figures and the capacity still need checking against Sauval himself.

The project is released under CC BY-NC-SA 4.0. The Poly Haven textures are CC0. Source code, the changelog and the source-by-source comparison are in the [repository](https://github.com/iposho/montfaucon-gibbet-3d).
