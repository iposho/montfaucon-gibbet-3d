# External PBR Textures

All scanned PBR sets in this folder are sourced from **Poly Haven** (https://polyhaven.com)
and are released under **CC0 1.0 Universal** (public domain).

| Folder | Source asset | Poly Haven URL | Maps |
| :--- | :--- | :--- | :--- |
| `limestone/` | Rock 05 | https://polyhaven.com/a/rock_05 | diffuse (graded), normal GL, ARM (AO/Roughness/Metalness) |
| `ground/` | Grass Ground | https://polyhaven.com/a/grass_ground | diffuse (graded), normal GL, ARM |
| `road/` | Gravel Ground 01 | https://polyhaven.com/a/gravel_ground_01 | diffuse (graded), normal GL, ARM |
| `wood/` | Rough Wood | https://polyhaven.com/a/rough_wood | diffuse, normal GL, ARM |
| `iron/` | Rusty Metal 02 | https://polyhaven.com/a/rusty_metal_02 | diffuse, normal GL, ARM |
| `paris_wall/` | Worn Plaster Wall | https://polyhaven.com/a/worn_plaster_wall | diffuse, normal GL, ARM (1K, converted to WebP) |
| `paris_roof/` | Roof Slates 02 | https://polyhaven.com/a/roof_slates_02 | diffuse, normal GL, ARM (1K, converted to WebP) |
| `paris_rampart/` | Castle Brick 02 White | https://polyhaven.com/a/castle_brick_02_white | diffuse, normal GL, ARM (1K, converted to WebP) |
| `paris_clay/` | Clay Roof Tiles 02 | https://polyhaven.com/a/clay_roof_tiles_02 | diffuse, normal GL, ARM (1K, converted to WebP) |

The diffuse maps were colour-graded locally with ImageMagick (desaturated/lightened/brightened)
so they multiply cleanly with the terrain vertex-colour masks and the world-space weathering
shader. Normal and ARM maps are the original Poly Haven 2K JPEG maps.

`1k/` contains 1024×1024 downscales of every set (originals for `wood`/`iron`, which are
already 1K), served to mobile devices to cut texture transfer by ~75% and VRAM by ~4x.

If any file is missing or fails to load, the application automatically keeps its procedural
PBR maps (see `src/scene/pbrTextures.ts`).
