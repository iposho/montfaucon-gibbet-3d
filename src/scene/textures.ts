import * as THREE from 'three';
import { createBarkMaps } from './proceduralSurfaces';

export interface MaterialLibrary {
  podiumStone: THREE.MeshStandardMaterial;
  podiumCutawayStone: THREE.MeshStandardMaterial;
  pillarStone: THREE.MeshStandardMaterial;
  ashlarStone: THREE.MeshStandardMaterial;
  corniceStone: THREE.MeshStandardMaterial;
  courtyardStone: THREE.MeshStandardMaterial;
  vaultInteriorStone: THREE.MeshStandardMaterial;
  agedOak: THREE.MeshStandardMaterial;
  gateOak: THREE.MeshStandardMaterial;
  wroughtIron: THREE.MeshStandardMaterial;
  hempRope: THREE.MeshStandardMaterial;
  crossStone: THREE.MeshStandardMaterial;
  parisWallStone: THREE.MeshStandardMaterial;
  parisSlateRoof: THREE.MeshStandardMaterial;
  parisRampartStone: THREE.MeshStandardMaterial;
  parisClayRoof: THREE.MeshStandardMaterial;
  treeBark: THREE.MeshStandardMaterial;
  rockStone: THREE.MeshStandardMaterial;
  /** Disposes procedural textures not referenced by `used` and removes them from the library. */
  pruneUnusedTextures: (used: ReadonlySet<THREE.Texture>) => void;
  dispose: () => void;
}

// Deterministic PRNG for reproducible photorealistic textures
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fast tileable 2D value noise + FBM for natural limestone pitting, lichen & timber grain
function hash2(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function tileableNoise(u: number, v: number, period: number, seed: number): number {
  const fx = u * period;
  const fy = v * period;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);

  const n00 = hash2(ix, iy, period, seed);
  const n10 = hash2(ix + 1, iy, period, seed);
  const n01 = hash2(ix, iy + 1, period, seed);
  const n11 = hash2(ix + 1, iy + 1, period, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function tileableFbm(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += tileableNoise(u, v, p, seed + o * 97) * amp;
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

interface PBRTextureSet {
  map: THREE.DataTexture | THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  aoMap: THREE.DataTexture;
  metalnessMap?: THREE.DataTexture;
}

function finalizeDataTexture(
  data: Uint8Array,
  size: number,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  // 8× anisotropic filtering is visually indistinguishable from 16× on stone at these
  // tiling scales while cutting texture fetch cost on integrated GPUs.
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a continuous tileable Float32 heightmap [0..1] into a crisp tangent-space Normal Map
 * using a Sobel filter so directional and sky light catches every stone chamfer, crack & pit.
 */
function buildNormalFromHeight(
  height: Float32Array,
  size: number,
  strength: number,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
): THREE.DataTexture {
  const out = new Uint8Array(size * size * 4);
  const mask = size - 1; // size is power-of-two (512 or 1024)

  for (let y = 0; y < size; y++) {
    const ym = (y - 1) & mask;
    const yp = (y + 1) & mask;
    const rowM = ym * size;
    const row0 = y * size;
    const rowP = yp * size;

    for (let x = 0; x < size; x++) {
      const xm = (x - 1) & mask;
      const xp = (x + 1) & mask;

      const tl = height[rowM + xm];
      const t = height[rowM + x];
      const tr = height[rowM + xp];
      const l = height[row0 + xm];
      const r = height[row0 + xp];
      const bl = height[rowP + xm];
      const b = height[rowP + x];
      const br = height[rowP + xp];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;

      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = dz * invLen;

      const idx = (row0 + x) * 4;
      out[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  return finalizeDataTexture(out, size, false, repeatX, repeatY, maxAnisotropy);
}

/**
 * Generates photorealistic 1024×1024 medieval Parisian Lutetian ashlar masonry PBR maps:
 * - Irregular coursed blocks with natural bevels, chipped/spalled edges & recessed mortar
 * - Multi-octave sedimentary limestone grain, pitting, chisel tool lines & hairline cracks
 * - Rainwater runoff streaks, soot pockets, and damp olive-brown moss/lichen along joints
 * - True Sobel Normal Map + Crevice AO Map + Micro-Roughness Map
 */
function createPhotorealStonePBR(
  opts: {
    seed: number;
    size: number;
    rows: number;
    cols: number;
    baseTone: [number, number, number];
    warmVariance: number;
    valueVariance: number;
    mossAmount: number;
    bottomDampness: boolean;
    rainStreaks: number;
    normalStrength: number;
    repeatX: number;
    repeatY: number;
  },
  maxAnisotropy: number,
): PBRTextureSet {
  const { size, rows, cols } = opts;
  const rand = mulberry32(opts.seed);

  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  // Precompute variable row heights & per-block stone characteristics
  const rowHeights: number[] = [];
  let sumH = 0;
  for (let r = 0; r < rows; r++) {
    const rh = 0.84 + rand() * 0.34;
    rowHeights.push(rh);
    sumH += rh;
  }
  const rowStartPx: number[] = [];
  const rowEndPx: number[] = [];
  let acc = 0;
  for (let r = 0; r < rows; r++) {
    rowStartPx.push((acc / sumH) * size);
    acc += rowHeights[r];
    rowEndPx.push((acc / sumH) * size);
  }

  interface StoneBlockMeta {
    x0: number;
    x1: number;
    toneR: number;
    toneG: number;
    toneB: number;
    heightBias: number;
    tiltX: number;
    tiltY: number;
    roughBias: number;
    hasCrack: boolean;
    crackU: number;
    crackSlope: number;
    stainDark: number;
  }

  const rowBlocks: StoneBlockMeta[][] = [];
  for (let r = 0; r < rows; r++) {
    const blocks: StoneBlockMeta[] = [];
    const offset = ((r % 2) * 0.5 + (rand() - 0.5) * 0.14) * (size / cols);
    const widths: number[] = [];
    let wSum = 0;
    for (let c = 0; c < cols; c++) {
      const w = 0.72 + rand() * 0.58;
      widths.push(w);
      wSum += w;
    }

    let cursor = 0;
    for (let c = 0; c < cols; c++) {
      const wPx = (widths[c] / wSum) * size;
      const vShift = (rand() - 0.48) * opts.valueVariance;
      const wShift = (rand() - 0.46) * opts.warmVariance;
      // Occasional darker soot-weathered or pale chalky limestone ashlar
      const accent = rand();
      const extraDark = accent < 0.14 ? -24 : accent > 0.88 ? 16 : 0;

      blocks.push({
        x0: cursor + offset,
        x1: cursor + wPx + offset,
        toneR: opts.baseTone[0] + vShift + wShift + extraDark,
        toneG: opts.baseTone[1] + vShift + wShift * 0.52 + extraDark,
        toneB: opts.baseTone[2] + vShift - wShift * 0.35 + extraDark * 0.9,
        heightBias: 0.76 + rand() * 0.16,
        tiltX: (rand() - 0.5) * 0.06,
        tiltY: (rand() - 0.5) * 0.05,
        roughBias: (rand() - 0.5) * 0.12,
        hasCrack: rand() < 0.24,
        crackU: 0.2 + rand() * 0.6,
        crackSlope: (rand() - 0.5) * 0.55,
        stainDark: rand() < 0.32 ? 0.12 + rand() * 0.18 : 0,
      });
      cursor += wPx;
    }
    rowBlocks.push(blocks);
  }

  // Precompute vertical rain streak bands
  const streakCenters: number[] = [];
  const streakWidths: number[] = [];
  const streakStrengths: number[] = [];
  for (let s = 0; s < opts.rainStreaks; s++) {
    streakCenters.push(rand());
    streakWidths.push(0.012 + rand() * 0.042);
    streakStrengths.push(0.08 + rand() * 0.22);
  }

  const mortarHalfPx = Math.max(1.6, (size / rows) * 0.032);
  const bevelPx = Math.max(5.0, (size / rows) * 0.12);

  for (let y = 0; y < size; y++) {
    const v = y / size;

    // Locate masonry course row
    let r = 0;
    while (r < rows - 1 && y >= rowEndPx[r]) r++;
    const y0 = rowStartPx[r];
    const y1 = rowEndPx[r];
    const rowH = Math.max(1, y1 - y0);
    const blocks = rowBlocks[r];

    // Damp gradient near bottom of podium (Note: DataTexture v=0 is bottom in WebGL)
    const bottomWet = opts.bottomDampness
      ? Math.pow(Math.max(0, 1.0 - v * 2.45), 1.65)
      : 0;

    for (let x = 0; x < size; x++) {
      const u = x / size;

      // Multi-scale limestone noise
      const macroNoise = tileableFbm(u, v, 8, 3, opts.seed + 11);
      const midNoise = tileableFbm(u, v, 24, 3, opts.seed + 37);
      const microNoise = tileableNoise(u, v, 96, opts.seed + 71);
      const grainNoise = tileableNoise(u, v, 192, opts.seed + 113);

      // Slightly wobble mortar line coordinates so stone edges look hand-hewn & weathered
      const edgeWarpX = (midNoise - 0.5) * 4.8 + (microNoise - 0.5) * 1.8;
      const edgeWarpY = (midNoise - 0.5) * 3.4 + (microNoise - 0.5) * 1.5;

      const wy = y + edgeWarpY;
      const distTop = wy - y0;
      const distBot = y1 - wy;
      const distY = Math.min(distTop, distBot);

      // Find block horizontally with seamless wrap
      const wrappedX = ((x + edgeWarpX) % size + size) % size;
      let blk = blocks[0];
      let localX = 0;
      let blkW = size / cols;
      for (let b = 0; b < blocks.length; b++) {
        const candidate = blocks[b];
        let lx = wrappedX - candidate.x0;
        if (lx < -size * 0.5) lx += size;
        if (lx > size * 0.5) lx -= size;
        const w = candidate.x1 - candidate.x0;
        if (lx >= 0 && lx <= w) {
          blk = candidate;
          localX = lx;
          blkW = w;
          break;
        }
        // Handle wrap crossing seam
        const lxWrap = wrappedX + size - candidate.x0;
        if (lxWrap >= 0 && lxWrap <= w) {
          blk = candidate;
          localX = lxWrap;
          blkW = w;
          break;
        }
      }

      const distX = Math.min(localX, blkW - localX);
      const distEdge = Math.min(distX, distY);

      // Corner chipping & spalling where horizontal and vertical joints meet
      const cornerFactor = Math.max(0, 1.0 - Math.hypot(distX, distY) / (bevelPx * 1.65));
      const chipCut = cornerFactor * Math.max(0, midNoise - 0.42) * 5.2;
      const effDist = distEdge - chipCut;

      const uLocal = localX / Math.max(1, blkW);
      const vLocal = (y - y0) / rowH;

      let hVal: number;
      let cr: number;
      let cg: number;
      let cb: number;
      let rVal: number;
      let aoVal: number;

      if (effDist < mortarHalfPx) {
        // Deep recessed weathered lime mortar joint
        const mortarDepth = 0.12 + midNoise * 0.14 + microNoise * 0.08;
        hVal = mortarDepth;
        const mShade = 72 + midNoise * 24 + grainNoise * 12;
        cr = mShade * 1.03;
        cg = mShade * 0.99;
        cb = mShade * 0.91;
        rVal = 0.97;
        aoVal = 0.24 + (effDist / Math.max(0.01, mortarHalfPx)) * 0.18;
      } else {
        // Stone face with chamfered natural bevel around perimeter
        const bevelT = Math.min(1.0, (effDist - mortarHalfPx) / bevelPx);
        const smoothBevel = bevelT * bevelT * (3 - 2 * bevelT);

        // Chiseled sedimentary horizontal stone strata & porous pits
        const strata = Math.sin((vLocal * 7.0 + macroNoise * 2.2) * Math.PI) * 0.025;
        const pitMask = microNoise < 0.21 ? (0.21 - microNoise) * 1.65 : 0;
        const chiselMark =
          Math.sin(u * 420 + midNoise * 12) * 0.008 * (0.4 + 0.6 * grainNoise);

        // Hairline diagonal stone crack on selected blocks
        let crackDepth = 0;
        if (blk.hasCrack) {
          const expectedU = blk.crackU + (vLocal - 0.5) * blk.crackSlope + (midNoise - 0.5) * 0.08;
          const dCrack = Math.abs(uLocal - expectedU);
          if (dCrack < 0.012) {
            crackDepth = (1.0 - dCrack / 0.012) * 0.28;
          }
        }

        const faceHeight =
          blk.heightBias +
          (uLocal - 0.5) * blk.tiltX +
          (vLocal - 0.5) * blk.tiltY +
          (macroNoise - 0.5) * 0.11 +
          (midNoise - 0.5) * 0.075 +
          (grainNoise - 0.5) * 0.04 +
          strata -
          pitMask * 0.18 -
          crackDepth +
          chiselMark;

        hVal = 0.24 + smoothBevel * (Math.max(0.32, Math.min(1.0, faceHeight)) - 0.24);

        // Photographic color shading: subtle top highlight / bottom shadow on each stone face
        const faceShade =
          1.0 +
          (vLocal - 0.45) * 0.09 +
          (macroNoise - 0.5) * 0.18 +
          (midNoise - 0.5) * 0.12 +
          (grainNoise - 0.5) * 0.07 -
          pitMask * 0.24 -
          crackDepth * 0.75 -
          blk.stainDark * (0.45 + 0.55 * macroNoise);

        cr = blk.toneR * faceShade;
        cg = blk.toneG * faceShade;
        cb = blk.toneB * faceShade;

        // Subtle pale chalky highlight along chipped bevel lip
        const lipGlow = bevelT > 0.15 && bevelT < 0.65 ? (1.0 - Math.abs(bevelT - 0.4) / 0.25) * 10 : 0;
        cr += lipGlow;
        cg += lipGlow * 0.96;
        cb += lipGlow * 0.88;

        rVal = 0.82 + blk.roughBias + (1.0 - midNoise) * 0.12 + pitMask * 0.1;
        aoVal = 0.48 + smoothBevel * 0.52 - pitMask * 0.22 - crackDepth * 0.65;
      }

      // Vertical rainwater soot streaks dripping down the stonework
      let rainDark = 0;
      for (let s = 0; s < streakCenters.length; s++) {
        let du = Math.abs(u - streakCenters[s]);
        if (du > 0.5) du = 1.0 - du;
        if (du < streakWidths[s]) {
          const t = 1.0 - du / streakWidths[s];
          const verticalMod = 0.45 + 0.55 * tileableFbm(u * 2, v * 0.5, 6, 2, opts.seed + 211);
          rainDark += t * t * streakStrengths[s] * verticalMod;
        }
      }
      if (rainDark > 0.01) {
        const rd = Math.min(0.42, rainDark);
        cr *= 1.0 - rd * 0.72;
        cg *= 1.0 - rd * 0.7;
        cb *= 1.0 - rd * 0.64;
        rVal -= rd * 0.22; // Rain-washed streaks slightly smoother
      }

      // Moss & weathered olive lichen creeping in mortar crevices and damp lower stones
      const jointProximity = effDist < bevelPx * 1.15 ? 1.0 - Math.max(0, effDist) / (bevelPx * 1.15) : 0;
      const mossNoise = tileableFbm(u, v, 14, 3, opts.seed + 307);
      const mossMask = Math.max(
        0,
        (mossNoise - 0.48) * 1.8 * opts.mossAmount * (0.35 + jointProximity * 0.9 + bottomWet * 1.65),
      );
      if (mossMask > 0.02) {
        const mm = Math.min(0.76, mossMask);
        const mossR = 78 + midNoise * 24;
        const mossG = 86 + midNoise * 26;
        const mossB = 56 + midNoise * 16;
        cr = cr * (1 - mm) + mossR * mm;
        cg = cg * (1 - mm) + mossG * mm;
        cb = cb * (1 - mm) + mossB * mm;
        rVal = rVal * (1 - mm) + 0.93 * mm;
      }

      // Basal soil splash & damp darkening along podium base
      if (bottomWet > 0.01) {
        const bw = bottomWet * (0.48 + 0.52 * macroNoise);
        cr *= 1.0 - bw * 0.3;
        cg *= 1.0 - bw * 0.27;
        cb *= 1.0 - bw * 0.29;
        rVal -= bw * 0.16;
        aoVal *= 1.0 - bw * 0.26;
      }

      const idx = (y * size + x) * 4;
      height[y * size + x] = Math.max(0, Math.min(1, hVal));

      albedo[idx] = Math.max(12, Math.min(248, Math.round(cr)));
      albedo[idx + 1] = Math.max(12, Math.min(245, Math.round(cg)));
      albedo[idx + 2] = Math.max(10, Math.min(240, Math.round(cb)));
      albedo[idx + 3] = 255;

      const rByte = Math.max(95, Math.min(252, Math.round(rVal * 255)));
      rough[idx] = rByte;
      rough[idx + 1] = rByte;
      rough[idx + 2] = rByte;
      rough[idx + 3] = 255;

      const aoByte = Math.max(45, Math.min(255, Math.round(aoVal * 255)));
      ao[idx] = aoByte;
      ao[idx + 1] = aoByte;
      ao[idx + 2] = aoByte;
      ao[idx + 3] = 255;
    }
  }

  return {
    map: finalizeDataTexture(albedo, size, true, opts.repeatX, opts.repeatY, maxAnisotropy),
    normalMap: buildNormalFromHeight(height, size, opts.normalStrength, opts.repeatX, opts.repeatY, maxAnisotropy),
    roughnessMap: finalizeDataTexture(rough, size, false, opts.repeatX, opts.repeatY, maxAnisotropy),
    aoMap: finalizeDataTexture(ao, size, false, opts.repeatX, opts.repeatY, maxAnisotropy),
  };
}

/**
 * Generates a seamless, joint-free Lutetian limestone surface for individual physical 3D blocks.
 * The geometric blocks already provide real bevels and mortar gaps, so this map must contain only
 * organic stone grain, strata, pitting and hairline cracks — no baked masonry grid.
 */
function createSeamlessLimestonePBR(
  seed: number,
  size: number,
  baseTone: [number, number, number],
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
): PBRTextureSet {
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = tileableFbm(u, v, 5, 4, seed + 7);
      const mid = tileableFbm(u, v, 16, 3, seed + 29);
      const micro = tileableNoise(u, v, 72, seed + 53);
      const grain = tileableNoise(u, v, 160, seed + 89);

      // Soft sedimentary bedding planes & porous weathering pits
      const strata = Math.sin((v * 7.0 + macro * 1.7) * Math.PI * 2) * 0.5 + 0.5;
      const pitMask = micro < 0.17 ? (0.17 - micro) * 2.1 : 0;

      // Sparse hairline fissures wandering across the dressed face
      const crackField = tileableFbm(u, v, 9, 3, seed + 127);
      const crackDist = Math.abs(crackField - 0.5);
      const crack = crackDist < 0.0045 ? (0.0045 - crackDist) / 0.0045 : 0;

      // Broad mineral mottling: pale chalky patches vs slightly darker damp veining
      const mottle = tileableFbm(u, v, 3, 3, seed + 163);
      const mottleShade = (mottle - 0.5) * 0.16;

      const hVal = Math.max(
        0.02,
        Math.min(
          1.0,
          0.58 +
            (macro - 0.5) * 0.14 +
            (mid - 0.5) * 0.1 +
            (grain - 0.5) * 0.07 +
            (strata - 0.5) * 0.04 -
            pitMask * 0.24 -
            crack * 0.36,
        ),
      );

      const shade =
        0.92 +
        (macro - 0.5) * 0.15 +
        (mid - 0.5) * 0.09 +
        (grain - 0.5) * 0.06 +
        mottleShade +
        (strata - 0.5) * 0.035 -
        pitMask * 0.2 -
        crack * 0.34;

      // Subtle warm ochre vs cool grey drift across the slab
      const warmth = (tileableFbm(u, v, 4, 2, seed + 211) - 0.5) * 0.06;
      const cr = baseTone[0] * shade * (1 + warmth);
      const cg = baseTone[1] * shade * (1 + warmth * 0.35);
      const cb = baseTone[2] * shade * (1 - warmth * 0.65);

      const rVal = 0.86 + (1 - macro) * 0.1 + pitMask * 0.1 - crack * 0.08;
      const aoVal = 0.82 - pitMask * 0.34 - crack * 0.46 - (1 - mid) * 0.08;

      const idx = (y * size + x) * 4;
      height[y * size + x] = hVal;

      albedo[idx] = Math.max(24, Math.min(240, Math.round(cr)));
      albedo[idx + 1] = Math.max(24, Math.min(238, Math.round(cg)));
      albedo[idx + 2] = Math.max(22, Math.min(232, Math.round(cb)));
      albedo[idx + 3] = 255;

      const rByte = Math.max(105, Math.min(250, Math.round(rVal * 255)));
      rough[idx] = rByte;
      rough[idx + 1] = rByte;
      rough[idx + 2] = rByte;
      rough[idx + 3] = 255;

      const aoByte = Math.max(70, Math.min(255, Math.round(aoVal * 255)));
      ao[idx] = aoByte;
      ao[idx + 1] = aoByte;
      ao[idx + 2] = aoByte;
      ao[idx + 3] = 255;
    }
  }

  return {
    map: finalizeDataTexture(albedo, size, true, repeatX, repeatY, maxAnisotropy),
    normalMap: buildNormalFromHeight(height, size, 2.6, repeatX, repeatY, maxAnisotropy),
    roughnessMap: finalizeDataTexture(rough, size, false, repeatX, repeatY, maxAnisotropy),
    aoMap: finalizeDataTexture(ao, size, false, repeatX, repeatY, maxAnisotropy),
  };
}

/**
 * Generates photorealistic 512×512 weathered ancient oak timber PBR maps (albedo, normal, roughness, AO):
 * silvered-brown medieval heartwood, deep longitudinal checks/cracks, growth rings & plank joints.
 */
function createPhotorealOakPBR(
  seed: number,
  darker: boolean,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
): PBRTextureSet {
  const size = 512;
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  const baseR = darker ? 66 : 88;
  const baseG = darker ? 54 : 73;
  const baseB = darker ? 43 : 58;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    // Subtle plank/beam check grooves along length
    const plankEdge = Math.min((v * 3) % 1, 1 - ((v * 3) % 1));
    const plankGroove = plankEdge < 0.025 ? 1.0 - plankEdge / 0.025 : 0;

    for (let x = 0; x < size; x++) {
      const u = x / size;

      // Elongated anisotropic wood fiber flow
      const warp = tileableFbm(u, v, 4, 3, seed + 13) * 0.25;
      const ringWave = Math.sin((v * 22.0 + warp * 14.0) * Math.PI * 2) * 0.5 + 0.5;
      const fineFiber = tileableFbm(u * 0.5, v * 4.0, 16, 3, seed + 41);
      const weatherPatch = tileableFbm(u, v, 6, 3, seed + 79);

      // Deep longitudinal drying splits in ancient timber
      const crackNoise = tileableFbm(u * 0.4, v * 5.0, 12, 2, seed + 109);
      const crack = crackNoise < 0.24 ? (0.24 - crackNoise) / 0.24 : 0;

      const hVal = Math.max(
        0.04,
        Math.min(
          1.0,
          0.62 +
            ringWave * 0.14 +
            (fineFiber - 0.5) * 0.22 -
            crack * 0.52 -
            plankGroove * 0.42,
        ),
      );

      // Sun-bleached silvered grey highlights mixed with rich dark damp oak fibers
      const silverMix = Math.max(0, (weatherPatch - 0.52) * 0.72);
      const fiberShade = 0.78 + ringWave * 0.22 + (fineFiber - 0.5) * 0.24;

      let cr = baseR * fiberShade * (1 - silverMix) + 124 * silverMix;
      let cg = baseG * fiberShade * (1 - silverMix) + 118 * silverMix;
      let cb = baseB * fiberShade * (1 - silverMix) + 108 * silverMix;

      // Darken inside drying splits & plank joints
      const crevice = Math.min(1.0, crack * 1.1 + plankGroove * 0.9);
      cr *= 1.0 - crevice * 0.72;
      cg *= 1.0 - crevice * 0.74;
      cb *= 1.0 - crevice * 0.76;

      const rVal = 0.8 + (1.0 - ringWave) * 0.12 + crevice * 0.15;
      const aoVal = 1.0 - crevice * 0.72 - (1.0 - fineFiber) * 0.14;

      const idx = (y * size + x) * 4;
      height[y * size + x] = hVal;

      albedo[idx] = Math.max(10, Math.min(230, Math.round(cr)));
      albedo[idx + 1] = Math.max(9, Math.min(225, Math.round(cg)));
      albedo[idx + 2] = Math.max(8, Math.min(220, Math.round(cb)));
      albedo[idx + 3] = 255;

      const rByte = Math.max(120, Math.min(252, Math.round(rVal * 255)));
      rough[idx] = rByte;
      rough[idx + 1] = rByte;
      rough[idx + 2] = rByte;
      rough[idx + 3] = 255;

      const aoByte = Math.max(38, Math.min(255, Math.round(aoVal * 255)));
      ao[idx] = aoByte;
      ao[idx + 1] = aoByte;
      ao[idx + 2] = aoByte;
      ao[idx + 3] = 255;
    }
  }

  return {
    map: finalizeDataTexture(albedo, size, true, repeatX, repeatY, maxAnisotropy),
    normalMap: buildNormalFromHeight(height, size, 3.2, repeatX, repeatY, maxAnisotropy),
    roughnessMap: finalizeDataTexture(rough, size, false, repeatX, repeatY, maxAnisotropy),
    aoMap: finalizeDataTexture(ao, size, false, repeatX, repeatY, maxAnisotropy),
  };
}

/**
 * Generates photorealistic forged wrought-iron PBR maps with hammer dimples & oxidized rust patina.
 */
function createPhotorealIronPBR(maxAnisotropy: number): PBRTextureSet {
  const size = 256;
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const metal = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const hammer = tileableFbm(u, v, 10, 3, 911);
      const rustField = tileableFbm(u, v, 6, 3, 977);
      const pit = tileableNoise(u, v, 32, 991);

      const rustMask = Math.max(0, Math.min(1, (rustField - 0.54) * 2.8));
      const hVal = 0.55 + (hammer - 0.5) * 0.34 - rustMask * 0.14 + (pit - 0.5) * 0.1;

      // Dark hammered charcoal iron blended with warm burnt-sienna iron oxide
      const ironVal = 42 + hammer * 24;
      const cr = ironVal * (1 - rustMask) + (112 + pit * 26) * rustMask;
      const cg = ironVal * (1 - rustMask) + (56 + pit * 18) * rustMask;
      const cb = (ironVal + 4) * (1 - rustMask) + (32 + pit * 10) * rustMask;

      const rVal = 0.36 + (1 - hammer) * 0.18 + rustMask * 0.48;
      const mVal = 0.9 - rustMask * 0.72;
      const aoVal = 0.78 + hammer * 0.22 - rustMask * 0.15;

      const idx = (y * size + x) * 4;
      height[y * size + x] = Math.max(0, Math.min(1, hVal));

      albedo[idx] = Math.round(cr);
      albedo[idx + 1] = Math.round(cg);
      albedo[idx + 2] = Math.round(cb);
      albedo[idx + 3] = 255;

      const rByte = Math.round(Math.min(1, rVal) * 255);
      rough[idx] = rByte;
      rough[idx + 1] = rByte;
      rough[idx + 2] = rByte;
      rough[idx + 3] = 255;

      const mByte = Math.round(Math.max(0, Math.min(1, mVal)) * 255);
      metal[idx] = mByte;
      metal[idx + 1] = mByte;
      metal[idx + 2] = mByte;
      metal[idx + 3] = 255;

      const aoByte = Math.round(Math.max(0.3, Math.min(1, aoVal)) * 255);
      ao[idx] = aoByte;
      ao[idx + 1] = aoByte;
      ao[idx + 2] = aoByte;
      ao[idx + 3] = 255;
    }
  }

  return {
    map: finalizeDataTexture(albedo, size, true, 1, 1, maxAnisotropy),
    normalMap: buildNormalFromHeight(height, size, 2.6, 1, 1, maxAnisotropy),
    roughnessMap: finalizeDataTexture(rough, size, false, 1, 1, maxAnisotropy),
    aoMap: finalizeDataTexture(ao, size, false, 1, 1, maxAnisotropy),
    metalnessMap: finalizeDataTexture(metal, size, false, 1, 1, maxAnisotropy),
  };
}

/**
 * Injects continuous non-repeating world-space architectural weathering directly into
 * Three.js MeshStandardMaterial via onBeforeCompile:
 * - Multi-meter limestone tone clouds (completely eliminates any tile repetition)
 * - Basal dampness, soil splash & creeping olive-brown moss near ground level (y = 0..2.5m)
 * - Dark rainwater runoff curtains dripping down from under the podium cornice & beam tiers
 * - Subtle upward-facing dust/lichen accumulation on stone ledges & capitals
 */
function injectWorldWeathering(
  material: THREE.MeshStandardMaterial,
  opts: {
    mossHeight: number;
    mossStrength: number;
    streakStrength: number;
    macroVariation: number;
    isWood?: boolean;
  },
): void {
  const key = `mw_${opts.mossHeight}_${opts.mossStrength}_${opts.streakStrength}_${opts.isWood ? 1 : 0}`;
  material.customProgramCacheKey = () => key;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMossHeight = { value: opts.mossHeight };
    shader.uniforms.uMossStrength = { value: opts.mossStrength };
    shader.uniforms.uStreakStrength = { value: opts.streakStrength };
    shader.uniforms.uMacroVar = { value: opts.macroVariation };
    shader.uniforms.uIsWood = { value: opts.isWood ? 1.0 : 0.0 };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMwWorldPos;
        varying vec3 vMwWorldNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 mwWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mwWp = instanceMatrix * mwWp;
        #endif
        mwWp = modelMatrix * mwWp;
        vMwWorldPos = mwWp.xyz;
        vec3 mwWn = objectNormal;
        #ifdef USE_INSTANCING
          mwWn = mat3(instanceMatrix) * mwWn;
        #endif
        vMwWorldNormal = normalize(mat3(modelMatrix) * mwWn);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uMossHeight;
        uniform float uMossStrength;
        uniform float uStreakStrength;
        uniform float uMacroVar;
        uniform float uIsWood;
        varying vec3 vMwWorldPos;
        varying vec3 vMwWorldNormal;

        float mwHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float mwNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mwHash(i), mwHash(i + vec2(1.0, 0.0)), u.x),
            mix(mwHash(i + vec2(0.0, 1.0)), mwHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float mwFbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * mwNoise(p);
            p = p * 2.07 + vec2(17.3, 9.1);
            a *= 0.5;
          }
          return v;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 mwPos = vMwWorldPos;
        vec3 mwNrm = normalize(vMwWorldNormal);
        float mwHorizCoord = abs(mwNrm.x) > abs(mwNrm.z) ? mwPos.z : mwPos.x;

        // 1. Multi-meter non-repeating mineral & soot mottling across entire monument
        float macroA = mwFbm(vec2(mwHorizCoord * 0.24 + mwPos.y * 0.08, mwPos.y * 0.22));
        float macroB = mwFbm(vec2(mwPos.x * 0.52 + mwPos.z * 0.52, mwPos.y * 0.45));
        float toneMod = 1.0 + (macroA - 0.5) * uMacroVar + (macroB - 0.5) * (uMacroVar * 0.55);
        diffuseColor.rgb *= toneMod;

        // Subtle warm ochre vs cool slate limestone shift by world region
        vec3 coolTint = vec3(0.93, 0.95, 0.97);
        vec3 warmTint = vec3(1.04, 1.0, 0.93);
        diffuseColor.rgb *= mix(coolTint, warmTint, smoothstep(0.32, 0.72, macroA));

        // 2. Vertical rainwater runoff curtains under cornice (y=4.6) & pillar tiers (y=7.75, 11.05, 14.35)
        float streakField = mwFbm(vec2(mwHorizCoord * 1.45 + 3.1, mwPos.y * 0.16));
        float fineStreak = mwNoise(vec2(mwHorizCoord * 4.2, mwPos.y * 0.28));
        float streakMask = smoothstep(0.46, 0.82, streakField * 0.72 + fineStreak * 0.28);

        float underCornice = smoothstep(4.45, 4.15, mwPos.y) * smoothstep(1.3, 4.15, mwPos.y);
        float underTopCap = smoothstep(12.95, 12.35, mwPos.y) * smoothstep(10.0, 12.35, mwPos.y);
        float underTier2 = smoothstep(9.85, 9.45, mwPos.y) * smoothstep(7.6, 9.45, mwPos.y);
        float underTier1 = smoothstep(7.15, 6.75, mwPos.y) * smoothstep(4.9, 6.75, mwPos.y);
        float ledgeDrip = max(max(underCornice, underTopCap), max(underTier1, underTier2)) * 0.85 + 0.25;

        float rainSoot = streakMask * ledgeDrip * uStreakStrength * (1.0 - abs(mwNrm.y) * 0.85);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.5, 0.51, 0.47), clamp(rainSoot, 0.0, 0.58));

        // 3. Basal soil dampness & creeping olive-brown moss rising irregularly from y = 0
        float mossNoise = mwFbm(vec2(mwHorizCoord * 0.85 + 11.4, mwPos.y * 0.95));
        float localMossH = uMossHeight * (0.45 + mossNoise * 1.1);
        float basalMask = (1.0 - smoothstep(0.0, max(0.05, localMossH), mwPos.y)) * uMossStrength;
        vec3 dampMossCol = mix(vec3(0.3, 0.32, 0.22), vec3(0.4, 0.4, 0.29), mossNoise);
        diffuseColor.rgb = mix(diffuseColor.rgb, dampMossCol, clamp(basalMask * (0.55 + mossNoise * 0.55), 0.0, 0.66));

        // 4. Upward-facing stone ledge weathering & moss dust (or wood sun-bleach)
        float upFace = smoothstep(0.55, 0.96, mwNrm.y);
        if (uIsWood < 0.5) {
          vec3 topLichen = mix(vec3(0.38, 0.4, 0.32), vec3(0.56, 0.55, 0.49), macroB);
          diffuseColor.rgb = mix(diffuseColor.rgb, topLichen, upFace * (0.14 + macroB * 0.16));
        } else {
          // Sun-bleached silvered upper oak face & darker damp underside
          diffuseColor.rgb *= mix(0.68, 1.14, smoothstep(-0.6, 0.75, mwNrm.y));
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Slightly lower roughness along damp basal stone & wet rain streaks for subtle overcast sheen
        float mwWet = clamp((1.0 - smoothstep(0.0, max(0.05, uMossHeight * 0.8), vMwWorldPos.y)) * uMossStrength * 0.35, 0.0, 0.28);
        roughnessFactor = clamp(roughnessFactor - mwWet, 0.45, 0.98);`,
      );
  };
}

/**
 * Applies per-instance UV offset/rotation to ashlar blocks so scanned seamless textures
 * never repeat the same motif from block to block. Requires the `aStoneUv` instanced attribute.
 */
function injectBlockUvRandomization(material: THREE.MeshStandardMaterial): void {
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey.bind(material);

  material.customProgramCacheKey = () => `${prevKey()}_blockuv`;
  material.onBeforeCompile = (shader, renderer) => {
    prevCompile.call(material, shader, renderer);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 aStoneUv;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        #ifdef USE_INSTANCING
          vec2 mwStoneUv = uv - 0.5;
          float mwStoneCs = cos(aStoneUv.z);
          float mwStoneSn = sin(aStoneUv.z);
          mwStoneUv = mat2(mwStoneCs, -mwStoneSn, mwStoneSn, mwStoneCs) * mwStoneUv;
          mwStoneUv = mwStoneUv * 0.62 + 0.5 + aStoneUv.xy;
          #ifdef USE_MAP
            vMapUv = mwStoneUv;
          #endif
          #ifdef USE_AOMAP
            vAoMapUv = mwStoneUv;
          #endif
          #ifdef USE_NORMALMAP
            vNormalMapUv = mwStoneUv;
          #endif
          #ifdef USE_ROUGHNESSMAP
            vRoughnessMapUv = mwStoneUv;
          #endif
          #ifdef USE_METALNESSMAP
            vMetalnessMapUv = mwStoneUv;
          #endif
        #endif`,
      );
  };
}

/**
 * Shared configuration for every physical ashlar block material (and its cutaway clone).
 */
export function configureAshlarMaterial(material: THREE.MeshStandardMaterial): void {
  injectWorldWeathering(material, {
    mossHeight: 2.0,
    mossStrength: 0.78,
    streakStrength: 1.0,
    macroVariation: 0.36,
  });
  injectBlockUvRandomization(material);
}

export function createMaterialLibrary(
  renderer: THREE.WebGLRenderer,
  isMobile = false,
): MaterialLibrary {
  const maxAnisotropy = Math.min(
    renderer.capabilities.getMaxAnisotropy(),
    isMobile ? 4 : 8,
  );
  const ownedTextures: THREE.Texture[] = [];

  const track = (set: PBRTextureSet): PBRTextureSet => {
    ownedTextures.push(set.map, set.normalMap, set.roughnessMap, set.aoMap);
    if (set.metalnessMap) ownedTextures.push(set.metalnessMap);
    return set;
  };

  // High-resolution 1024×1024 photorealistic Lutetian limestone for the massive podium
  const podiumPBR = track(
    createPhotorealStonePBR(
      {
        seed: 1335,
        size: 1024,
        rows: 10,
        cols: 6,
        baseTone: [150, 145, 133],
        warmVariance: 14,
        valueVariance: 28,
        mossAmount: 0.55,
        bottomDampness: true,
        rainStreaks: 14,
        normalStrength: 3.8,
        repeatX: 1,
        repeatY: 1,
      },
      maxAnisotropy,
    ),
  );

  // High-resolution 1024×1024 stacked ashlar blocks for the 16 monumental pillars
  const pillarPBR = track(
    createPhotorealStonePBR(
      {
        seed: 1412,
        size: 1024,
        rows: 10,
        cols: 4,
        baseTone: [156, 151, 139],
        warmVariance: 14,
        valueVariance: 26,
        mossAmount: 0.42,
        bottomDampness: false,
        rainStreaks: 12,
        normalStrength: 3.8,
        repeatX: 1,
        repeatY: 1,
      },
      maxAnisotropy,
    ),
  );

  // Weathered flagstones for the upper platform & staircase treads
  const flagstonePBR = track(
    createPhotorealStonePBR(
      {
        seed: 1276,
        size: 512,
        rows: 7,
        cols: 7,
        baseTone: [152, 146, 134],
        warmVariance: 12,
        valueVariance: 20,
        mossAmount: 0.6,
        bottomDampness: false,
        rainStreaks: 8,
        normalStrength: 3.2,
        repeatX: 1,
        repeatY: 1,
      },
      maxAnisotropy,
    ),
  );

  // Dark damp soot-stained stone for the interior Gothic vaulted charnel cellar
  const vaultPBR = track(
    createPhotorealStonePBR(
      {
        seed: 1550,
        size: 512,
        rows: 9,
        cols: 6,
        baseTone: [112, 106, 96],
        warmVariance: 12,
        valueVariance: 24,
        mossAmount: 0.8,
        bottomDampness: true,
        rainStreaks: 12,
        normalStrength: 3.6,
        repeatX: 1,
        repeatY: 1,
      },
      maxAnisotropy,
    ),
  );

  // Carved chiseled coping/ashlar block stone (used on individual physical 3D stone blocks!)
  const cornicePBR = track(
    createPhotorealStonePBR(
      {
        seed: 1399,
        size: 512,
        rows: 2,
        cols: 2,
        baseTone: [170, 165, 152],
        warmVariance: 14,
        valueVariance: 22,
        mossAmount: 0.45,
        bottomDampness: false,
        rainStreaks: 8,
        normalStrength: 3.4,
        repeatX: 1,
        repeatY: 1,
      },
      maxAnisotropy,
    ),
  );

  const oakPBR = track(createPhotorealOakPBR(404, false, 1, 1, maxAnisotropy));
  const gateOakPBR = track(createPhotorealOakPBR(505, true, 1, 1, maxAnisotropy));
  const ironPBR = track(createPhotorealIronPBR(maxAnisotropy));
  const ashlarPBR = track(createSeamlessLimestonePBR(1611, 512, [145, 141, 131], maxAnisotropy));

  const podiumStone = new THREE.MeshStandardMaterial({
    map: podiumPBR.map,
    normalMap: podiumPBR.normalMap,
    normalScale: new THREE.Vector2(1.6, 1.6),
    roughnessMap: podiumPBR.roughnessMap,
    aoMap: podiumPBR.aoMap,
    aoMapIntensity: 0.92,
    roughness: 1.0,
    metalness: 0.02,
    envMapIntensity: 0.48,
  });
  injectWorldWeathering(podiumStone, {
    mossHeight: 2.0,
    mossStrength: 0.72,
    streakStrength: 0.78,
    macroVariation: 0.32,
  });

  const podiumCutawayStone = new THREE.MeshStandardMaterial({
    map: podiumPBR.map,
    normalMap: podiumPBR.normalMap,
    normalScale: new THREE.Vector2(1.6, 1.6),
    roughnessMap: podiumPBR.roughnessMap,
    aoMap: podiumPBR.aoMap,
    aoMapIntensity: 0.92,
    roughness: 1.0,
    metalness: 0.02,
    envMapIntensity: 0.48,
    transparent: true,
    opacity: 1.0,
  });
  injectWorldWeathering(podiumCutawayStone, {
    mossHeight: 2.0,
    mossStrength: 0.52,
    streakStrength: 0.52,
    macroVariation: 0.24,
  });

  const pillarStone = new THREE.MeshStandardMaterial({
    map: pillarPBR.map,
    normalMap: pillarPBR.normalMap,
    normalScale: new THREE.Vector2(1.65, 1.65),
    roughnessMap: pillarPBR.roughnessMap,
    aoMap: pillarPBR.aoMap,
    aoMapIntensity: 0.9,
    roughness: 1.0,
    metalness: 0.02,
    envMapIntensity: 0.48,
  });
  injectWorldWeathering(pillarStone, {
    mossHeight: 1.7,
    mossStrength: 0.45,
    streakStrength: 0.68,
    macroVariation: 0.3,
  });

  const ashlarStone = new THREE.MeshStandardMaterial({
    map: ashlarPBR.map,
    normalMap: ashlarPBR.normalMap,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: ashlarPBR.roughnessMap,
    aoMap: ashlarPBR.aoMap,
    aoMapIntensity: 0.55,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.42,
  });
  configureAshlarMaterial(ashlarStone);

  const corniceStone = new THREE.MeshStandardMaterial({
    map: cornicePBR.map,
    normalMap: cornicePBR.normalMap,
    normalScale: new THREE.Vector2(1.45, 1.45),
    roughnessMap: cornicePBR.roughnessMap,
    aoMap: cornicePBR.aoMap,
    aoMapIntensity: 0.84,
    roughness: 0.98,
    metalness: 0.02,
    envMapIntensity: 0.48,
  });
  injectWorldWeathering(corniceStone, {
    mossHeight: 2.0,
    mossStrength: 0.45,
    streakStrength: 0.5,
    macroVariation: 0.24,
  });

  const courtyardStone = new THREE.MeshStandardMaterial({
    map: flagstonePBR.map,
    normalMap: flagstonePBR.normalMap,
    normalScale: new THREE.Vector2(1.35, 1.35),
    roughnessMap: flagstonePBR.roughnessMap,
    aoMap: flagstonePBR.aoMap,
    aoMapIntensity: 0.88,
    roughness: 1.0,
    metalness: 0.02,
    envMapIntensity: 0.45,
  });

  const vaultInteriorStone = new THREE.MeshStandardMaterial({
    map: vaultPBR.map,
    normalMap: vaultPBR.normalMap,
    normalScale: new THREE.Vector2(1.5, 1.5),
    roughnessMap: vaultPBR.roughnessMap,
    aoMap: vaultPBR.aoMap,
    aoMapIntensity: 0.95,
    roughness: 1.0,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const agedOak = new THREE.MeshPhysicalMaterial({
    // Wet-sheen clearcoat is driven per frame by the active weather (never exactly 0: no recompiles)
    clearcoat: 0.02,
    clearcoatRoughness: 0.28,
    map: oakPBR.map,
    normalMap: oakPBR.normalMap,
    normalScale: new THREE.Vector2(1.55, 1.55),
    roughnessMap: oakPBR.roughnessMap,
    aoMap: oakPBR.aoMap,
    aoMapIntensity: 0.88,
    roughness: 1.0,
    metalness: 0.02,
    envMapIntensity: 0.38,
  });
  injectWorldWeathering(agedOak, {
    mossHeight: 0.0,
    mossStrength: 0.0,
    streakStrength: 0.25,
    macroVariation: 0.26,
    isWood: true,
  });

  const gateOak = new THREE.MeshPhysicalMaterial({
    // Wet-sheen clearcoat is driven per frame by the active weather (never exactly 0: no recompiles)
    clearcoat: 0.02,
    clearcoatRoughness: 0.28,
    map: gateOakPBR.map,
    normalMap: gateOakPBR.normalMap,
    normalScale: new THREE.Vector2(1.55, 1.55),
    roughnessMap: gateOakPBR.roughnessMap,
    aoMap: gateOakPBR.aoMap,
    aoMapIntensity: 0.9,
    roughness: 1.0,
    metalness: 0.03,
    envMapIntensity: 0.38,
  });

  const wroughtIron = new THREE.MeshPhysicalMaterial({
    // Wet-sheen clearcoat is driven per frame by the active weather (never exactly 0: no recompiles)
    clearcoat: 0.02,
    clearcoatRoughness: 0.28,
    map: ironPBR.map,
    normalMap: ironPBR.normalMap,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughnessMap: ironPBR.roughnessMap,
    metalnessMap: ironPBR.metalnessMap,
    aoMap: ironPBR.aoMap,
    aoMapIntensity: 0.78,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.05,
  });

  const hempRope = new THREE.MeshStandardMaterial({
    color: 0x867459,
    normalMap: oakPBR.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.96,
    metalness: 0.0,
  });

  const crossStone = new THREE.MeshStandardMaterial({
    color: 0xa7a092,
    map: cornicePBR.map,
    normalMap: cornicePBR.normalMap,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughnessMap: cornicePBR.roughnessMap,
    roughness: 0.95,
    metalness: 0.02,
  });

  const parisWallStone = new THREE.MeshStandardMaterial({
    color: 0xb7ae9c,
    roughness: 0.92,
    metalness: 0.02,
  });

  const parisSlateRoof = new THREE.MeshStandardMaterial({
    color: 0x454d58,
    roughness: 0.65,
    metalness: 0.12,
  });

  // Charles V rampart ashlar and terracotta roofs (upgraded to scanned PBR sets once loaded)
  const parisRampartStone = new THREE.MeshStandardMaterial({
    color: 0xa59d8c,
    roughness: 0.93,
    metalness: 0.02,
  });
  const parisClayRoof = new THREE.MeshStandardMaterial({
    color: 0x8a5a45,
    roughness: 0.82,
    metalness: 0.03,
  });

  // Procedural furrowed bark (albedo + relief from one height field); the old flat tan tube read as plastic
  const barkMaps = createBarkMaps(isMobile ? 192 : 256, Math.min(maxAnisotropy, 4));
  barkMaps.map.repeat.set(2.5, 1);
  barkMaps.normalMap.repeat.set(2.5, 1);
  ownedTextures.push(barkMaps.map, barkMaps.normalMap);
  const treeBark = new THREE.MeshStandardMaterial({
    color: 0xc4baac,
    map: barkMaps.map,
    normalMap: barkMaps.normalMap,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughness: 0.97,
    metalness: 0.0,
  });

  const rockStone = new THREE.MeshStandardMaterial({
    color: 0xb8b2a4,
    normalMap: podiumPBR.normalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.92,
    metalness: 0.02,
  });

  const allMaterials: THREE.Material[] = [
    podiumStone,
    podiumCutawayStone,
    pillarStone,
    ashlarStone,
    corniceStone,
    courtyardStone,
    vaultInteriorStone,
    agedOak,
    gateOak,
    wroughtIron,
    hempRope,
    crossStone,
    parisWallStone,
    parisSlateRoof,
    parisRampartStone,
    parisClayRoof,
    treeBark,
    rockStone,
  ];

  return {
    podiumStone,
    podiumCutawayStone,
    pillarStone,
    ashlarStone,
    corniceStone,
    courtyardStone,
    vaultInteriorStone,
    agedOak,
    gateOak,
    wroughtIron,
    hempRope,
    crossStone,
    parisWallStone,
    parisSlateRoof,
    parisRampartStone,
    parisClayRoof,
    treeBark,
    rockStone,
    pruneUnusedTextures: (used: ReadonlySet<THREE.Texture>) => {
      for (let i = ownedTextures.length - 1; i >= 0; i--) {
        const tex = ownedTextures[i];
        if (used.has(tex)) continue;
        tex.dispose();
        ownedTextures.splice(i, 1);
      }
    },
    dispose: () => {
      allMaterials.forEach((m) => m.dispose());
      ownedTextures.forEach((t) => t.dispose());
    },
  };
}
