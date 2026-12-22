# Roadmap — Gibet de Montfaucon 3D

## Completed

- [x] 3D reconstruction of Montfaucon with instanced limestone masonry (3 chipped-block variants + micro-jitter), 16 pillars (9.8 m), 3 equal-height tiers of oak crossbeams, underground ossuary (`B`), and charnel hatch (`C`)
- [x] Historical verification against Sauval, Viollet-le-Duc, and Wikipedia (`14.4 × 12.4 m`, total height `14.4 m`), horizontal beams without diagonal braces, 1 centered chain/figure per bay, and open stairwell leading cleanly onto the upper courtyard
- [x] Entrance portal & ironwork: 3D ashlar cladding, overhanging cornice, prominent keystone, arched oak doors with forged hinges/rivets/rings/bolt, stone threshold, beam corbels, and portal bounce light
- [x] Ossuary interior (`B`): dusty debris mound beneath hatch `C`, instanced bones/skulls, shrouded silhouettes, interior door hardware, and soft feathered daylight shafts from the western grate
- [x] Hybrid PBR pipeline: procedural 1024×1024 maps + 2K scanned Poly Haven CC0 sets (`limestone`, `wood`, `iron`, `ground`, `road`, `paris_wall`, `paris_roof`)
- [x] Outdoor sky-driven PMREM IBL with cloud breaks + 2-layer clouds with Mie silver-lining scattering
- [x] Post-processing (`EffectComposer`): 4× MSAA HDR target, `GTAOPass` (0.65× resolution, 8 samples), screen-space volumetric sun/moon shafts (`SunShaftsShader`), restrained `UnrealBloomPass`, film grain/vignette, split-toning and radial chromatic aberration, and `OutputPass` (`NeutralToneMapping` (Khronos PBR Neutral; `?tm=aces|agx` for A/B))
- [x] World-space weathering GLSL (`realismShaders.ts`): anti-tiling macro-noise, aspect-dependent sun/north weathering, dynamic wetness roughness, local arris edge wear, under-cornice & pillar-base grime, rust streaks, torch soot plumes, *Caloplaca* lichen, worn staircase treads, wet puddles, distance-culled POM (`< 18 m`), and valley height-fog
- [x] Living surroundings (`atmosphereEffects.ts`, `surroundings.ts`): 1850/750 GPU-swayed instanced grass tufts, wind dust, torch embers/glow halos, ravens perched across all 3 beam tiers, rubble, roadside stakes, cart wheel, and monk easter egg
- [x] **Engraving Comparison Overlay** with opacity slider and automatic camera flight
- [x] Performance & production: staged trilingual loader with parallel texture downloads, reactive 2048² shadows, `visibilitychange` background pause, viewport/hotspot caching, Vite code-splitting (`three-core` / `react-vendor`), Vercel HTTP caching (`vercel.json`), `localStorage` settings persistence, mobile adaptation (`dvh`, safe-area, scrollable chips, mobile GPU profile), logo/favicon/OG-image, and deployment to Vercel + Cloudflare (`https://monfaucon.kuzyak.in`)
- [x] 7 camera presets, 5 atmosphere presets (plus a continuous time of day), 8 interactive markers (`RU` / `EN` / `FR`), archive modal, unit tests (`npm test`), and English documentation
- [x] Realism pass: Khronos Neutral tone mapping with split-toning and chromatic aberration, patchy moss on shaded damp stone, wet clearcoat on oak and iron, sun in-scattering fog, drifting cloud shadows, sky-reflecting puddles, volumetric-style cloud lighting
- [x] Living scene: GPU wind in tree limbs and foliage, chimney smoke over Paris, walking road travelers, instanced pebbles and mud patches, rope-twisting hanged figures in five archetypes with cloth relief, painted Notre-Dame west facade
- [x] Weather: *Thunderstorm* preset (heavy rain, lightning bolts, sky flash, delayed synthesized thunder) and a continuous time-of-day slider (night → dawn → day → dusk → night)
- [x] Spatial Web Audio: HRTF raven caws and chain creaks, random wind gusts, thunder
- [x] Performance: static meshes merged per material (`mergeStatic.ts`) — ~3040 → ~500 scene objects, ~1200–1800 → ~440–640 draw calls; adaptive 5-tier quality governor; quarter-res bloom; stone-shader distance LOD; distance-only depth-of-field
- [x] Profiling tools: `P` overlay, `B` automated benchmark, `G` per-effect cost breakdown, `Q` quality override

---

## Future Ideas

- [ ] **Perf baseline:** record `B` (and `G`) tables on a real GPU at fixed tier 0 (`Q` once) so each future effect can be costed; aim for a steady 60 fps on the auto tier of a mid-range laptop
- [ ] **Cheaper antialiasing:** replace MSAA on the HDR targets with SMAA/TAA, and bake or cache the stone-shader noise into a 3D/2D noise texture
- [ ] **Screen-space or planar reflections** for puddles (currently sky IBL only) and rain splashes / ripples
- [ ] **Visual regression tests:** Playwright screenshots of key camera presets in CI
- [ ] **Interactive audio cues:** Subtle footsteps / creaking gate audio when flying to the Entrance or Road presets
- [ ] **Persisted time of day and quality tier** in `localStorage`; smooth crossfade of the sky environment map during the time-of-day slider
