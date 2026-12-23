# Changelog

All notable changes to this project are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); the project has no version numbers yet, so
entries are grouped by date. Add new work under **Unreleased** and move it under a dated heading when it ships.

## [Unreleased]

### Added
- Torch flames: animated camera-facing flame tongues (noise-licked teardrop with a hot core and flickering tip) on the three wall torches, drawn only while the torches are lit (dusk, night, storm). The old unused cone meshes stay hidden.
- Footsteps when the camera "walks" to the *Entrance* (5 dull stone knocks with a heel thump) and the *Road* (7 gravel crunches) views; they play only when the sound is on.
- The Seine: a winding pale river on the plain between the farms and the Paris ramparts, mirroring the live sky colours with drifting ripples, a sun glint, soft banks and haze; the nearby farms are laid out to leave it clear. One draw call, no textures.
- Technical article in RU/EN/FR at `/article/`, `/en/article/`, `/fr/article/`: static pages prerendered from `content/article/<lang>.md` by `scripts/article.ts` (small built-in Markdown renderer, table of contents, `hreflang`, `TechArticle` JSON-LD, the app's self-hosted fonts). Linked from the top bar (“How it works”), the archive footer, the prerendered home text and the sitemap; `vite dev` serves the same pages through a middleware. A unit test keeps the three language versions structurally identical.
- Free view: a dock button (footprints icon, `Esc` to leave) switches to a first-person camera. Mouse drag looks around, `W A S D` / arrows walk, `R` / `F` rise and sink, `Shift` sprints, the wheel moves forward/back; on touch one finger looks and two fingers move (drag = sideways and up/down, pinch = forward/back). Limits: at least 1.7 m above the terrain, ceiling 55 m, no further than 88 m from the hill, pitch ±77°, and the building (podium + pillars, and the stair with its parapets) is solid up to the roof — flying over it is allowed. Trees, rocks and the stair steps are not collidable, so the deck cannot be walked onto. A preset, hotspot or monk tap leaves free view; a short how-to toast (RU/EN/FR) appears for 9 s. Limits are in `FREE_VIEW_LIMITS`.
- Archive: three earlier depictions of the gibbet as plates (Jean Fouquet's miniature c. 1455–1460, Claude Chastillon's 1608 view of the Hôpital Saint-Louis, Vassalieu's 1609 plan; `public/assets/sources/`), a “Sources and how the model compares” list on the History tab in RU/EN/FR, and the Lacoste jeune engraving attributed to Maillard's 1863 book. `docs/HISTORICAL_SOURCES.md` gains a source-by-source comparison with the render (main difference: three tiers of beams in the model against two in every source older than Viollet-le-Duc).
- Hitch probe (key `J`): records 8 s of frames, then 8 s with the eye-adaptation luminance readback off, and reports how many frames take > 2.5× the median, how often they repeat, and whether they line up with the readback, a shadow-map redraw or time inside the JS tick. Built to find out why `B` showed p95 150–200 ms against a 40 ms average at tier 0.
- Pointed-arch gateway over the stair foot, joining the two newel piers (the "Arched Portal & Staircase" view had no arch): coursed-ashlar spandrel wall trimmed around the opening, moulded archivolt ring, keystone and a cornice slab; it springs above the oak leaves.
- Easter-egg monk, reworked: the portrait is cropped to face + cowl rim so the face fills the hood, framed by a rolled cowl rim and lifted by a little emissive so it reads in overcast shade and on dim phone screens. Tap or click the monk (any device; invisible finger-sized hit volume, a faint golden ring at his feet hints at him) and the camera flies to a face close-up with a short RU/EN/FR toast. The portrait loads at once on tap, otherwise ~3 s after start-up.
- Roadside travellers now have faces (skin, hair, beard or a pilgrim's felt hat, hood worn back) and wear a coarse wool weave with relief instead of flat colour (`proceduralSurfaces.ts`).
- Procedural tree bark: furrowed albedo + normal map from one height field (`createBarkMaps`), replacing the smooth tan tube.
- GPU frame timer (`EXT_disjoint_timer_query_webgl2`, Chrome/Edge): the `P` overlay shows `gpu x.x ms`, the `B` benchmark adds a gpu column and the `G` cost breakdown measures savings in GPU time instead of frame time. When nearly every frame lasts exactly one refresh interval while the GPU needs far less, the benchmark prints a warning that the frame rate is capped (Low Power Mode, vsync, 30 Hz) — the 30 fps / 0 ms screenshots from 2026-12-23 were exactly that.
- Visual regression tests: `npm run e2e` (Playwright, headless Chromium on software GL) opens every camera view, checks the camera lands on the preset, that the console is error-free, and compares the canvas with a baseline in `e2e/__screenshots__` (10 % pixel tolerance for drifting clouds and walkers). `npm run e2e:update` regenerates the baselines.
- Per-view share previews: `public/assets/share/<view>.jpg` (1200×630, 69–163 KB, rendered from the model) and prerendered share pages `/view/<id>/`, `/en/view/<id>/`, `/fr/view/<id>/` that carry the view's own Open Graph image and forward people to the app at `#<id>` (noindex). Regenerate the images with `SHARE=1 npx playwright test share-images`, then convert to JPEG.
- Deep links: `#vault` (alias `#crypt`), `#panorama`, `#engraving`, `#entrance`, `#parisView`, `#aerial`, `#roadWalk` and every marker id (`#pillars`, `#well`, …) open that view on load; the hash follows the current view. The chosen time of day is remembered between visits (the quality tier is deliberately not: the auto governor picks it per device).
- Self-hosted fonts (`@fontsource`, latin + cyrillic subsets) instead of Google Fonts, `favicon.ico`, a web manifest and a static `404.html`; hashed `.woff2` files get the immutable cache header.
- SEO and sharing: the language lives in the URL (`/` ru, `/en/`, `/fr/`; path > `?lang` > saved choice), switching language updates the address, `<html lang>`, canonical and share tags. `npm run build` now runs `scripts/prerender.ts`, which writes a separate `index.html` per language with its own title/description/Open Graph text, `hreflang` alternates, JSON-LD (WebSite + WebApplication) and the history text inside `#root` for crawlers. The sitemap lists all three URLs with alternates.

### Changed
- Cutaway follows the camera when it was switched on by a preset or hotspot (e.g. the vault view): it turns off beyond 25 m from the vault and comes back inside 18 m. Turning it on with the button yourself is never reverted. Checks are skipped during scripted camera flights.
- Trees: thicker, more tapered trunks with a wider root flare and rounder cross-section, stouter limbs, and roughly 60 % more foliage cards (larger, plus inner crown fill) so oaks and elms read as full crowns instead of a ring of cards.
- Anti-aliasing: hardware MSAA on the half-float HDR buffers (4× on tiers 0–1, 2× on tiers 2–3) is replaced by an SMAA pass on the tone-mapped image (tiers 0–3; tier 4 has none). The user's GPU cost breakdown at tier 0 (1440×812, dpr 1.5) showed MSAA as the single biggest cost, 68 ms of 102 ms (67 %), followed by GTAO + DoF 58 ms (57 %). The `G` breakdown now has `SMAA off` and `old: MSAA x4, no SMAA` rows to measure the new cost.
- `lucide-react` 0.546 → 1.95 (no code changes needed; build, tests and all seven e2e views pass). `three` stays at 0.187: 0.188 removed `GTAOPass`, which the post-processing chain depends on.
- Load weight: ground and road PBR sets always load from `textures/1k` (was 2K on desktop, ≈7.8 MB → ≈1.8 MB for the pair), and `skull.glb` is meshopt-compressed (676 KB → 304 KB; decoder registered on the GLTFLoader). ≈6.4 MB less to download in total.
- The WebGL fallback, *Plate 04* and the Open Graph image no longer show the unattributed closed four-sided gallows: they are now captures of the project's own model (*Engraving* view, U-shaped colonnade with the open stair). `model-render.webp` (112 KB) serves the fallback and Plate 04, `og-image.jpg` is 1200×630 / 120 KB (was a 1.1 MB PNG). Plate 04 is labelled in RU/EN/FR as an illustration of this project, not a historical source.

### Fixed
- e2e screenshots are now taken at the fixed high quality tier (the adaptive governor dropped tiers on slow software GL, which made the same view differ by 15 %); baselines regenerated, `entrance.jpg` share image refreshed.
- Moss on the stone: removed the flattened instanced blobs on the west face (they rendered as black specks) and rewrote the shader moss. It used to paint whole blocks one flat saturated green with hard edges; it now uses three noise scales (zone / clump / speckle), gathers in dark joints (follows the stone's own brightness), keeps the stone's texture through a dull olive tint, and is weaker overall.
- The compressed `skull.glb` (quantized Int16 attributes) could not be merged with the Float32 bones/skeleton meshes (console errors, risk of clamped vertices); `mergeStaticByMaterial` now expands such attributes to Float32 first. Found by the new e2e console check.
- History texts verified claim by claim against the French and English Wikipedia articles (log in `docs/HISTORICAL_SOURCES.md`): 1425 enclosure and whitewashing, plaque street name, the 1954 find, Pierre Rémy's role, Villon (now *La Repeue faicte auprès de Montfaulcon*, the poem actually cited).

### Removed
- Unused files: the 2K ground and road sets (7.5 MB, no longer loaded), `models/door` (FBX + 5 JPG, never loaded) and the dead `FBXLoader` import. KTX2/Basis was not done: no `toktx`/`basisu` encoder is installed, and the remaining 2K sets (limestone, wood, iron ≈ 3.3 MB) are the monument's own stone.
- `public/assets/aistudio/image_8f1935d1.png` (5.2 MB generated image) and `public/assets/og-image.png`.

## 2026-12-22

### Added
- **Weather & time:** *Thunderstorm* preset (heavy rain, double-strike lightning with a jagged bolt, sky flash, delayed synthesized thunder) and a continuous time-of-day slider (night → dawn → day → dusk → night).
- **Night & city:** twinkling stars and a mottled moon disc, glowing windows across distant Paris at night and in storms, chimney smoke tinted by the haze, windmills with turning sails.
- **Realism:** Khronos Neutral tone mapping with split-toning and chromatic aberration, patchy moss on shaded damp stone, wet clearcoat on oak and iron, sun in-scattering fog, drifting cloud shadows, sky-reflecting puddles, sun-ward self-shadowed cloud lighting, light distance depth-of-field, eye adaptation, rain that soaks the stone gradually and drips from beams and chains.
- **Living scene:** GPU wind in tree limbs and foliage, walking road travelers, instanced pebbles and mud, five hanged-figure archetypes with cloth relief and rope twist, perched ravens that peck, hop and call, a painted Notre-Dame west facade, contact shadow that hugs the podium footprint.
- **Audio:** HRTF-spatialised raven caws (synced to the calling bird) and chain creaks, random wind gusts, thunder.
- **Tools:** `P` FPS / draw-call overlay, `B` automated benchmark across all presets, `G` per-effect GPU cost breakdown, `Q` quality override, dev-only `window.__mf`.
- **Quality:** adaptive 5-tier governor (render scale, MSAA, depth-of-field, GTAO, sun shafts, bloom, stone-shader detail) with a slow-frame fast path.
- **Site:** `robots.txt`, `sitemap.xml`, canonical link, Russian meta description, `CHANGELOG.md`.
- **Textures (Poly Haven CC0, 1K WebP):** `worn_plaster_wall`, `roof_slates_02`, `castle_brick_02_white`, `clay_roof_tiles_02`.

### Changed
- **Distant Paris** pushed back from 150 to ~261 m with a flat plain, a 760 m terrain, 420 m sky dome and aerial-perspective haze; the city layout no longer overlaps the wall, towers, cathedral or itself; gabled roofs replace pyramids.
- **Camera:** polar-angle limit relaxed (0.495π → 0.62π) so Panorama, Engraving and Road land on their coordinates instead of being lifted 5–9 m; *На Париж* and the Paris marker now actually face the city; portrait screens keep a usable horizontal field of view.
- **Stairs:** newel piers and parapet flanks are dressed with the same instanced ashlar as the podium; grass tufts rebuilt as curved lit blades.
- **History texts (RU/EN/FR)** softened and corrected per the audit: Fulco name, Marigny attribution and the 1416 16-pillar portico, Pierre Rémy repairs, podium dimensions, Jean de Montagu, plaques and the 1954 find, Villon; Olivier le Daim added.
- **Torches** use a softer warm-white light so stone is not brick-red at night under Neutral tone mapping.
- Ossuary GLBs and the easter-egg portrait load ~6 s after start-up; `THREE.Clock` replaced by `THREE.Timer`.
- GitHub button now links to the real repository; archive and engraving controls have translated accessible names; the control dock is hidden without WebGL.

### Performance
- Static meshes merged per material (`mergeStatic.ts`): ~3040 → ~500 scene objects, ~1200–1800 → ~440–640 draw calls per frame.
- Stone-shader distance LOD and `uDetail` tiers, quarter-resolution bloom (skipped in plain overcast), vault fill light only in cutaway mode.

### Security
- `esbuild` 0.27.x → 0.28.2 (Dependabot alert #1, low), `vite` 8.4.5; `npm audit` reports 0 vulnerabilities.

## 2026-12-21

### Added
- Poly Pizza GLB ravens, ossuary skulls / bones / skeletons and a hooded traveler; PBR-textured medieval cellar door.
- Aspect-dependent weathering, rain wetness, arris wear, torch soot, ochre limestone variation, layered iron rust, distance-culled POM, coiled chains and rope by hatch C.

### Changed
- Open stairwell cut into the deck and stair cheeks sealed; pointed arch fitted to the crypt door; hatch shaft, vent window and cone mound refined.
- 2K PBR maps converted from JPG to WebP (19.5 MB → 10.6 MB); GTAO at 65 % / 8 samples; scene lazy-loaded; half-res sun shafts, reactive shadows, 1K mobile textures.
- All project documentation translated to English.
