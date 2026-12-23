import * as THREE from 'three';

/**
 * Small canvas-generated surface maps (colour + normal) for things that have no scanned PBR set:
 * tree bark and coarse wool cloth. Heights are built from tileable value noise, the normal map is
 * derived from that height field, so albedo and relief always agree.
 */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable 2D value noise lattice (wraps at `cells`). */
function makeNoise(seed: number, cells: number): (x: number, y: number) => number {
  const rand = mulberry32(seed);
  const grid = new Float32Array(cells * cells);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();
  const at = (ix: number, iy: number) => grid[((iy % cells) + cells) % cells * cells + (((ix % cells) + cells) % cells)];
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    const tx = smooth(x - fx);
    const ty = smooth(y - fy);
    const a = at(fx, fy);
    const b = at(fx + 1, fy);
    const c = at(fx, fy + 1);
    const d = at(fx + 1, fy + 1);
    return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  };
}

interface SurfaceMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

function buildMaps(
  size: number,
  height: (u: number, v: number) => number,
  shade: (h: number, u: number, v: number, out: [number, number, number]) => void,
  normalStrength: number,
  anisotropy: number,
): SurfaceMaps {
  const hmap = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) hmap[y * size + x] = height(x / size, y / size);
  }

  const albedo = document.createElement('canvas');
  albedo.width = size;
  albedo.height = size;
  const actx = albedo.getContext('2d')!;
  const aImg = actx.createImageData(size, size);

  const normal = document.createElement('canvas');
  normal.width = size;
  normal.height = size;
  const nctx = normal.getContext('2d')!;
  const nImg = nctx.createImageData(size, size);

  const rgb: [number, number, number] = [0, 0, 0];
  const H = (x: number, y: number) => hmap[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const h = hmap[y * size + x];
      shade(h, x / size, y / size, rgb);
      aImg.data[i] = rgb[0];
      aImg.data[i + 1] = rgb[1];
      aImg.data[i + 2] = rgb[2];
      aImg.data[i + 3] = 255;

      const dx = (H(x + 1, y) - H(x - 1, y)) * normalStrength;
      const dy = (H(x, y + 1) - H(x, y - 1)) * normalStrength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      nImg.data[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      nImg.data[i + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
      nImg.data[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      nImg.data[i + 3] = 255;
    }
  }
  actx.putImageData(aImg, 0, 0);
  nctx.putImageData(nImg, 0, 0);

  const map = new THREE.CanvasTexture(albedo);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = new THREE.CanvasTexture(normal);
  for (const t of [map, normalMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = anisotropy;
  }
  return { map, normalMap };
}

/**
 * Deeply furrowed oak/elm bark. TubeGeometry UVs run u along the trunk and v around it, so the
 * furrows are long in u and quickly varying in v.
 */
export function createBarkMaps(size = 256, anisotropy = 4): SurfaceMaps {
  const n1 = makeNoise(11, 6);
  const n2 = makeNoise(23, 16);
  const n3 = makeNoise(37, 48);
  return buildMaps(
    size,
    (u, v) => {
      // Ridges: |sin| of a slowly meandering coordinate around the trunk (v), stretched along u
      const warp = (n1(u * 6, v * 6) - 0.5) * 0.9 + (n2(u * 12, v * 16) - 0.5) * 0.35;
      const ridge = Math.abs(Math.sin((v * 14 + warp) * Math.PI));
      const plates = n3(u * 14, v * 48) * 0.35;
      return Math.pow(ridge, 0.8) * 0.75 + plates * 0.25;
    },
    (h, u, v, out) => {
      // Deep furrows nearly black-brown, ridges warm grey-brown with lichen speckle
      const lichen = n3(u * 40 + 3, v * 40) > 0.8 ? 0.12 : 0;
      const k = 0.18 + h * 0.82;
      out[0] = Math.min(255, (58 + 78 * k + lichen * 90) * 1.0);
      out[1] = Math.min(255, 46 + 66 * k + lichen * 110);
      out[2] = Math.min(255, 36 + 52 * k + lichen * 70);
    },
    7.5,
    anisotropy,
  );
}

/** Coarse hand-woven wool: a visible twill weave plus slub noise. Neutral grey so tints colour it. */
export function createClothMaps(size = 128, anisotropy = 4): SurfaceMaps {
  const slub = makeNoise(101, 8);
  const fine = makeNoise(103, 32);
  return buildMaps(
    size,
    (u, v) => {
      const warp = Math.sin((u * 48 + v * 16) * Math.PI) * 0.5 + 0.5;
      const weft = Math.sin((v * 48 - u * 16) * Math.PI) * 0.5 + 0.5;
      const twill = Math.max(warp, weft) * 0.6 + Math.min(warp, weft) * 0.2;
      return twill * 0.65 + (slub(u * 8, v * 8) - 0.5) * 0.3 + (fine(u * 32, v * 32) - 0.5) * 0.2;
    },
    (h, _u, _v, out) => {
      const k = 150 + h * 105;
      out[0] = k;
      out[1] = k;
      out[2] = k;
    },
    2.2,
    anisotropy,
  );
}
