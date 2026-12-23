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

1. **Real-GPU performance baseline.** Run `Q` once (fixed tier 0), then `B` and `G` in Chrome/Edge on mains power with Low Power Mode off (the GPU column is independent of a frame-rate cap) on a normal desktop with the tab
   visible, and store the tables (e.g. in `docs/perf/`). Everything below that adds GPU work should be costed against
   it; the target is a steady 60 fps on the auto tier of a mid-range laptop. The last user-measured run was 14–18 fps at
   tier 0 and 34–46 fps at tier 2.
2. **Primary-source pass.** The history texts now match FR/EN Wikipedia (see the log in `HISTORICAL_SOURCES.md`); still to
   check against Sauval and Viollet-le-Duc themselves (the 40 × 30 royal-foot figure, capacity) and to add a source link per
   statement in the UI. The two Wikipedias disagree on the 16-pillar date (FR 1416, EN under Charles IV).
3. **Real-device pass.** Test a real phone (portrait FOV, touch controls, quality tier it settles on) and a second
   desktop GPU. Check the engraving overlay alignment (it flies to the *Road* view) after the camera-limit change.

## Next

- **SEO & sharing (language URLs, hreflang, JSON-LD, prerendered text: done):** deep links and persisted time of day also done; per-view share previews done; still open — a "copy link to this view" button in the UI that uses the `/view/<id>/` pages.
- **Load weight (~8 MB after the 1K ground/road and meshopt skull):** KTX2/Basis for the remaining 2K sets needs an encoder (`toktx`/`basisu`) that is not set up yet.
- **Cheaper rendering:** (SMAA replaces MSAA: done, re-measure with `G`) TAA, cheaper GTAO (fewer samples / smaller buffer on tier 0); hitches (p95 150–200 ms in `B`) still unexplained; bake the stone-shader noise into a texture; try
  half-rate shadows for the far field.
- **Figures:** folds, hands, hair and secondary cloth motion for the hanged figures (real skinned models would need
  approved CC0 assets).
- **Quality of life:** run `npm run e2e` in CI (needs Chromium and ~6 min on software GL), (self-hosted fonts, 404, favicon.ico and manifest are done).

## Later

- Reflections in puddles (screen-space or planar) and rain splashes / ripples; heat shimmer for torches (the flame shader is done).
- Montmartre / Belleville ridges, bridges and boats on the Seine, carts and people on the Paris road; gate cues when flying to
  the Entrance and Road views (footsteps are done); a smooth crossfade of the sky environment map during the time-of-day slider.
- `three` ≥ 0.188 is blocked: it removed the WebGL `GTAOPass` (only the WebGPU/TSL `GTAONode` is left), which our post-processing chain uses. Moving on means either a custom WebGL AO pass or a WebGPU renderer migration; stay on 0.187 until then.
- A note in the help text that Paris is drawn closer than the ~3.5 km it really was (the scene is compressed for framing).

## Known gaps & risks

- Audio, raven behaviour, drips, eye adaptation and the thunderstorm were verified by code and screenshots, not by ear or
  by eye on a real display.
- The browser preview in this environment is a shared, often overloaded GPU; its fps numbers are only relative.
- OrbitControls keeps the look-at target within 92 m of the camera, so far-away targets (Paris) must be aimed ~80 m
  ahead along the line to the subject.
