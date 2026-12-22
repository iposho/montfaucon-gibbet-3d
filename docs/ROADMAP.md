# Roadmap — Gibet de Montfaucon 3D

What shipped is recorded in [`CHANGELOG.md`](../CHANGELOG.md). This file is only about what comes next, ordered by
priority. Move an item to the changelog once it is done; add new ideas at the bottom of the right section.

## Where we are

A complete, historically grounded 3D reconstruction with 7 camera views, 5 weather presets plus a continuous time of
day, 8 annotated markers in three languages, an archive, an engraving overlay, spatial procedural audio, an adaptive
quality governor and built-in profiling tools. Realism work (materials, atmosphere, living details, a far Paris
backdrop) has reached the point where **measured performance on real hardware and trustworthy presentation matter more
than another effect**.

## Now (do first)

1. **Real-GPU performance baseline.** Run `Q` once (fixed tier 0), then `B` and `G` on a normal desktop with the tab
   visible, and store the tables (e.g. in `docs/perf/`). Everything below that adds GPU work should be costed against
   it; the target is a steady 60 fps on the auto tier of a mid-range laptop. The last user-measured run was 14–18 fps at
   tier 0 and 34–46 fps at tier 2.
2. **Replace misleading images.** The no-WebGL fallback, *Plate 04 — artistic reconstruction* and the Open Graph image
   show a closed four-sided gallows without a stair; the model and Viollet-le-Duc show a U-shaped colonnade with a stair.
   Use renders of our own model (the *Engraving* view works well), keep the OG image ≤ 300 KB with one version per language,
   and label Plate 04 as an illustration not based on the plans (or remove it).
3. **Source the history texts.** Corrections from the audit are in, but they were not independently checked against the
   FR/EN Wikipedia articles. Verify each claim and add a source link per statement.
4. **Real-device pass.** Test a real phone (portrait FOV, touch controls, quality tier it settles on) and a second
   desktop GPU. Check the engraving overlay alignment (it flies to the *Road* view) after the camera-limit change.

## Next

- **SEO & sharing:** language in the URL (`/en/`, `/fr/`) with `hreflang`, translated meta tags, static help text in the
  HTML for crawlers, JSON-LD; deep links to views (e.g. `#crypt`) and persisted time of day / quality tier.
- **Load weight (~14.7 MB today):** ground and road at 1K or KTX2/Basis (UASTC for normals), Draco or meshopt for
  `skull.glb`, lazy-load the remaining heavy assets.
- **Cheaper rendering:** SMAA/TAA instead of MSAA on the HDR targets; bake the stone-shader noise into a texture; try
  half-rate shadows for the far field.
- **Figures:** folds, hands, hair and secondary cloth motion for the hanged figures (real skinned models would need
  approved CC0 assets).
- **Quality of life:** visual regression tests (Playwright screenshots of every preset in CI), self-hosted fonts, a
  custom 404 page, `favicon.ico` and a web manifest.

## Later

- Reflections in puddles (screen-space or planar) and rain splashes / ripples; flame shader and heat shimmer for torches.
- The Seine, Montmartre / Belleville ridges, carts and people on the Paris road; footsteps and gate cues when flying to
  the Entrance and Road views; a smooth crossfade of the sky environment map during the time-of-day slider.
- Dependency upgrades that need a visual check: `three` 0.188, `lucide-react` 1.x.
- A note in the help text that Paris is drawn closer than the ~3.5 km it really was (the scene is compressed for framing).

## Known gaps & risks

- Audio, raven behaviour, drips, eye adaptation and the thunderstorm were verified by code and screenshots, not by ear or
  by eye on a real display.
- The browser preview in this environment is a shared, often overloaded GPU; its fps numbers are only relative.
- OrbitControls keeps the look-at target within 92 m of the camera, so far-away targets (Paris) must be aimed ~80 m
  ahead along the line to the subject.
