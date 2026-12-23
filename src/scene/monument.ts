import * as THREE from 'three';
import { mergeStaticByMaterial } from './mergeStatic';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { configureAshlarMaterial, type MaterialLibrary } from './textures';

export interface SwayingChainRef {
  pivot: THREE.Object3D;
  phase: number;
  freq: number;
  amp: number;
  axisZ: boolean;
  hasFigure?: boolean;
  /** Hanged figure object and its resting yaw, slowly twisted on the rope by the wind. */
  figure?: THREE.Object3D;
  figYaw?: number;
}

export interface MonumentBuildResult {
  group: THREE.Group;
  swayingChains: SwayingChainRef[];
  cutawayWallGroup: THREE.Group;
  cutawayBlockMaterial: THREE.MeshStandardMaterial;
  torchLights: THREE.PointLight[];
  torchFlames: THREE.Mesh[];
  /** Toggles torch PointLights in/out of the scene's light list (offscreen = zero shader cost). */
  setTorchesActive: (active: boolean) => void;
  perchPoints: THREE.Vector3[];
  setFiguresVisible: (visible: boolean) => void;
  /** The ossuary fill light is only needed in cutaway mode; off it saves a light per fragment. */
  setVaultLightActive: (active: boolean) => void;
  update: (
    elapsed: number,
    delta: number,
    windStrength: number,
    cutawayTarget: number,
    torchBaseIntensity: number,
  ) => void;
  dispose: () => void;
}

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

/**
 * Creates a BoxGeometry with real-world metric UVs on all 6 faces
 * and populates `uv1` so PBR `aoMap` renders crisp mortar and crevice shadows.
 */
function createMetricBox(
  w: number,
  h: number,
  d: number,
  tileU: number,
  tileV: number,
  offsetU = 0,
  offsetV = 0,
): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const faceDims: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];

  for (let face = 0; face < 6; face++) {
    const [fw, fh] = faceDims[face];
    const scaleU = fw / tileU;
    const scaleV = fh / tileV;
    for (let v = 0; v < 4; v++) {
      const idx = face * 4 + v;
      uv.setXY(idx, uv.getX(idx) * scaleU + offsetU, uv.getY(idx) * scaleV + offsetV);
    }
  }
  uv.needsUpdate = true;
  geo.setAttribute('uv1', uv);
  return geo;
}

/**
 * Creates a subtly weathered, gravity-sagged oak crossbeam geometry with hand-hewn variation
 * so long medieval gallows beams feel aged rather than ruler-straight.
 */
function createWeatheredBeamGeo(
  w: number,
  h: number,
  d: number,
  alongX: boolean,
): THREE.BoxGeometry {
  const segX = alongX ? 8 : 1;
  const segZ = alongX ? 1 : 8;
  const geo = new THREE.BoxGeometry(w, h, d, segX, 1, segZ);
  const pos = geo.attributes.position;
  const halfSpan = (alongX ? w : d) * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    const along = alongX ? x : z;
    const t = Math.min(1, Math.abs(along) / Math.max(0.01, halfSpan));
    const sag = (1 - t * t) * 0.032;
    const hewn = Math.sin(along * 4.3 + y * 9.0) * 0.005;
    y -= sag + hewn;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  geo.setAttribute('uv1', geo.attributes.uv);
  return geo;
}

/**
 * Creates an organically chamfered, hand-hewn medieval limestone ashlar block geometry (unit 1×1×1).
 * Supports 3 distinct weathering variants (0: dressed, 1: chipped corner, 2: pitted/cracked)
 * so pillars and podium courses have an authentic, non-repeating 14th-century silhouette.
 */
function createSculptedStoneBlockGeo(variant = 0): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(1, 1, 1, 3, 2, 3);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const ax = Math.abs(x);
    const ay = Math.abs(y);
    const az = Math.abs(z);

    // Count how many axes are at the outer shell (±0.5) to round/chamfer edges & corners
    const onEdgeX = ax > 0.49 ? 1 : 0;
    const onEdgeY = ay > 0.49 ? 1 : 0;
    const onEdgeZ = az > 0.49 ? 1 : 0;
    const edgeCount = onEdgeX + onEdgeY + onEdgeZ;

    if (edgeCount === 2) {
      x *= onEdgeX ? 0.962 : 1.0;
      y *= onEdgeY ? 0.942 : 1.0;
      z *= onEdgeZ ? 0.962 : 1.0;
    } else if (edgeCount === 3) {
      x *= 0.94;
      y *= 0.915;
      z *= 0.94;
    }

    // Variant 1: noticeable chipped top-right corner & worn upper edge
    if (variant === 1 && x > 0.25 && y > 0.2 && z > 0.25) {
      x *= 0.87;
      y *= 0.86;
      z *= 0.88;
    }
    // Variant 2: diagonal fracture notch & pitted face
    if (variant === 2 && x < -0.22 && y < -0.18 && z > 0.2) {
      x *= 0.88;
      y *= 0.88;
      z *= 0.86;
    }

    // Subtle hand-dressed chisel irregularity
    const phase = variant * 2.1;
    const chiseled =
      Math.sin(x * 13.7 + y * 9.3 + z * 11.1 + phase) * 0.015 +
      Math.cos(x * 23.1 - z * 19.7 - phase) * 0.009;
    x += Math.sign(x || 1) * chiseled * 0.65;
    y += Math.sign(y || 1) * chiseled * 0.48;
    z += Math.sign(z || 1) * chiseled * 0.65;

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  geo.setAttribute('uv1', geo.attributes.uv);
  return geo;
}

function syncAoUv1(geo: THREE.BufferGeometry): void {
  if (geo.attributes.uv) {
    geo.setAttribute('uv1', geo.attributes.uv);
  }
}

function createContactShadowTexture(
  footW: number,
  footD: number,
  planeW: number,
  planeD: number,
  footShiftZ: number,
): THREE.CanvasTexture {
  const ppm = 24; // pixels per metre
  const cw = Math.round(planeW * ppm);
  const ch = Math.round(planeD * ppm);
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  const cx = cw / 2;
  const cy = ch / 2 - footShiftZ * ppm; // plane is shifted south; canvas up = world -Z
  const reach = 3.4; // metres of soft falloff beyond the plinth
  const steps = 34;
  // Concentric rounded rectangles hugging the real footprint: alpha accumulates toward the wall,
  // giving a tight dark contact line that fades smoothly instead of a round blob.
  for (let i = steps; i >= 0; i--) {
    const e = (i / steps) * reach;
    const w = (footW + e * 2) * ppm;
    const h = (footD + e * 2) * ppm;
    const r = Math.min(w, h) * 0.5 * Math.min(1, (0.04 + e * 0.22));
    ctx.fillStyle = 'rgba(9, 8, 6, 0.034)';
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, cy - h / 2, w, h, r);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface BlockPlacement {
  pos: [number, number, number];
  scale: [number, number, number];
  rot: [number, number, number];
  colorHex: number;
}

/**
 * Generates an organic Lutetian limestone tint variation per physical block
 * (cool slate grey, pale chalky buff, warm weathered ochre, occasional dark soot stone).
 */
function pickLimestoneBlockTint(rand: () => number, yWorld: number): number {
  const c = new THREE.Color();
  const roll = rand();
  if (roll < 0.12) {
    c.setRGB(0.8, 0.8, 0.77);
  } else if (roll < 0.3) {
    c.setRGB(0.89, 0.89, 0.86);
  } else if (roll < 0.54) {
    c.setRGB(1.03, 1.01, 0.95);
  } else if (roll > 0.86) {
    c.setRGB(1.07, 1.05, 0.99);
  } else {
    const v = 0.92 + rand() * 0.14;
    c.setRGB(v * 1.01, v, v * 0.97);
  }
  // Slightly darker & earthier on the lower plinth courses near the ground
  if (yWorld < 1.1) {
    c.multiplyScalar(0.88 + rand() * 0.1);
  }
  return c.getHex();
}

/**
 * Builds the complete photorealistic architectural 3D reconstruction of the Gibet de Montfaucon (c. 1335)
 * with physical 3D instanced dressed-limestone blocks across the entire podium and all 16 pillars.
 */
export function buildMontfauconMonument(materials: MaterialLibrary): MonumentBuildResult {
  const group = new THREE.Group();
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTex: THREE.Texture[] = [];
  const swayingChains: SwayingChainRef[] = [];
  const torchLights: THREE.PointLight[] = [];
  const torchFlames: THREE.Mesh[] = [];
  const perchPoints: THREE.Vector3[] = [];
  const rand = mulberry32(1335);

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };

  // Core dimensions (meters) — aligned with Viollet-le-Duc's plate (1) & plan (b):
  // ~14×12 m masonry podium, 4.6 m high, 16 piers of ~9.8 m, a straight open staircase
  // cut into the front (+Z) face between two high coped parapets, and the pointed-arch
  // charnel doorway on the west (-X) face.
  const W = 14.4;
  const D = 12.4;
  // Viollet-le-Duc's plan: caveau B and its orifice C sit ~1.1 m north (-Z) of the podium centre line,
  // C exactly at the centre of B; the drain door D opens ~1.1 m further north (-Z).
  const CZ = -1.1;
  const H_PODIUM = 4.6;

  const PODIUM_TILE_U = 5.4;
  const PODIUM_TILE_V = H_PODIUM;
  const CORNICE_TILE = 2.4;
  const OAK_TILE_U = 2.6;
  const OAK_TILE_V = 0.8;

  // Podium articulation: projecting plinth course, coursed ashlar wall, overhanging cornice
  const PLINTH_H = 0.5;
  const PLINTH_OUT = 0.16;
  const CORNICE_H = 0.34;
  const WALL_TOP_Y = H_PODIUM - CORNICE_H;
  const CORE_BOTTOM_Y = -0.7;

  // Stair well per Viollet-le-Duc plan (a): 3.2 m slot cut through the front face between
  // the two front corner piers, flanked by projecting coped parapets ending in newel piers
  const stairSlotHalfW = 1.6;
  const stairInnerZ = 2.3;
  const stairFootZ = 8.9;
  const stairStepCount = 20;
  const stairStepRise = H_PODIUM / stairStepCount;
  const stairStepRun = (stairFootZ - stairInnerZ) / stairStepCount;
  const stairTreadW = stairSlotHalfW * 2 - 0.2;
  const parapetT = 0.55;
  const parapetOuterX = stairSlotHalfW + parapetT;
  const parapetEndZ = 9.35;
  const parapetTopY = H_PODIUM + 0.06;

  // Dark recessed mortar core material (sits slightly recessed behind physical 3D stone blocks!)
  const mortarCoreMat = new THREE.MeshStandardMaterial({
    color: 0x59534a,
    roughness: 0.98,
    metalness: 0.0,
  });
  ownedMats.push(mortarCoreMat);

  // Subtle ground contact ambient occlusion plane under podium perimeter
  const contactTex = createContactShadowTexture(W + 2 * PLINTH_OUT, D + 2 * PLINTH_OUT, W + 8.4, D + 10.4, -1.4);
  ownedTex.push(contactTex);
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  ownedMats.push(contactMat);
  const contactPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(W + 8.4, D + 10.4)), contactMat);
  contactPlane.rotation.x = -Math.PI / 2;
  contactPlane.position.set(0, 0.03, 1.4);
  group.add(contactPlane);

  // =========================================================================
  // 1. MASSIVE STONE MASONRY PODIUM (recessed core + physical 3D ashlar blocks)
  // =========================================================================
  const podiumGroup = new THREE.Group();
  group.add(podiumGroup);

  // Buried footing course (kept below grade so no slab ledge ever reads at the base)
  const foundation = new THREE.Mesh(
    trackGeo(createMetricBox(W + 0.34, 1.5, D + 0.34, PODIUM_TILE_U, PODIUM_TILE_V)),
    materials.podiumStone,
  );
  foundation.position.set(0, -0.75, 0);
  foundation.receiveShadow = true;
  foundation.castShadow = true;
  podiumGroup.add(foundation);

  const wallT = 1.35;

  // Slightly recessed inner backing walls (so physical 3D stone courses cast real micro-shadows
  // into real recessed dark mortar seams with zero light leaks!)
  const coreInset = 0.06;
  const coreH = WALL_TOP_Y - CORE_BOTTOM_Y;
  const coreMidY = (WALL_TOP_Y + CORE_BOTTOM_Y) / 2;

  const backWall = new THREE.Mesh(
    trackGeo(createMetricBox(W - coreInset * 2, coreH, wallT, PODIUM_TILE_U, PODIUM_TILE_V)),
    mortarCoreMat,
  );
  backWall.position.set(0, coreMidY, -D / 2 + wallT / 2 + coreInset);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  podiumGroup.add(backWall);

  const rightWall = new THREE.Mesh(
    trackGeo(createMetricBox(wallT, coreH, D - wallT * 2 + 0.1, PODIUM_TILE_U, PODIUM_TILE_V)),
    mortarCoreMat,
  );
  rightWall.position.set(W / 2 - wallT / 2 - coreInset, coreMidY, 0);
  rightWall.castShadow = true;
  rightWall.receiveShadow = true;
  podiumGroup.add(rightWall);

  // Small horizontal stone-framed ventilation window on the right (+X) podium wall into the ossuary
  const winZ = CZ;
  const winY = 2.45;
  const winW = 0.88;
  const winH = 0.42;
  const winX = W / 2 + 0.14;
  const winDarkMat = new THREE.MeshStandardMaterial({
    color: 0x161411,
    roughness: 0.98,
    metalness: 0.0,
  });
  ownedMats.push(winDarkMat);
  const winRecess = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.06, winH, winW)),
    winDarkMat,
  );
  winRecess.position.set(winX, winY, winZ);
  podiumGroup.add(winRecess);

  const winFrameDepth = 0.18;
  const winFrameX = winX + 0.04;
  const winSill = new THREE.Mesh(
    trackGeo(createMetricBox(winFrameDepth, 0.1, winW + 0.24, CORNICE_TILE, CORNICE_TILE)),
    materials.ashlarStone,
  );
  winSill.position.set(winFrameX, winY - winH / 2 - 0.04, winZ);
  winSill.castShadow = true;
  podiumGroup.add(winSill);

  const winLintel = new THREE.Mesh(
    trackGeo(createMetricBox(winFrameDepth, 0.1, winW + 0.24, CORNICE_TILE, CORNICE_TILE)),
    materials.ashlarStone,
  );
  winLintel.position.set(winFrameX, winY + winH / 2 + 0.04, winZ);
  winLintel.castShadow = true;
  podiumGroup.add(winLintel);

  for (const s of [-1, 1] as const) {
    const jamb = new THREE.Mesh(
      trackGeo(createMetricBox(winFrameDepth, winH + 0.02, 0.1, CORNICE_TILE, CORNICE_TILE)),
      materials.ashlarStone,
    );
    jamb.position.set(winFrameX, winY, winZ + s * (winW / 2 + 0.06));
    jamb.castShadow = true;
    podiumGroup.add(jamb);
  }

  for (const bOff of [-0.24, 0, 0.24]) {
    const wBar = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.018, 0.018, winH, 6)),
      materials.wroughtIron,
    );
    wBar.position.set(winX + 0.06, winY, winZ + bOff);
    podiumGroup.add(wBar);
  }

  // Front (+Z) core walls flank the open stair slot
  const frontSideW = W / 2 - stairSlotHalfW;
  for (const side of [-1, 1] as const) {
    const frontWall = new THREE.Mesh(
      trackGeo(createMetricBox(frontSideW - coreInset, coreH, wallT, PODIUM_TILE_U, PODIUM_TILE_V)),
      mortarCoreMat,
    );
    frontWall.position.set(
      side * (stairSlotHalfW + (frontSideW - coreInset) / 2),
      coreMidY,
      D / 2 - wallT / 2 - coreInset,
    );
    frontWall.castShadow = true;
    frontWall.receiveShadow = true;
    podiumGroup.add(frontWall);
  }

  // Stair-slot side walls inside the podium (the vault's own +Z wall seals the slot end)
  const slotCoreLen = D / 2 - wallT - coreInset - stairInnerZ + 0.1;
  for (const side of [-1, 1] as const) {
    const slotWall = new THREE.Mesh(
      trackGeo(createMetricBox(0.4, coreH, slotCoreLen, PODIUM_TILE_U, PODIUM_TILE_V)),
      mortarCoreMat,
    );
    slotWall.position.set(side * (stairSlotHalfW + 0.2), coreMidY, stairInnerZ - 0.05 + slotCoreLen / 2);
    slotWall.castShadow = true;
    slotWall.receiveShadow = true;
    podiumGroup.add(slotWall);
  }

  // Collect all physical 3D ashlar blocks for solid podium + pillars (rendered in 1 InstancedMesh!)
  const solidBlocks: BlockPlacement[] = [];
  const cutawayBlocks: BlockPlacement[] = [];

  // Helper to populate a horizontal masonry wall face with staggered hand-hewn stone courses
  function addWallAshlarCourses(
    targetList: BlockPlacement[],
    opts: {
      axis: 'x' | 'z'; // direction wall runs
      start: number;
      end: number;
      fixedCoord: number;
      normalSign: 1 | -1;
      yStart: number;
      yEnd: number;
      rows: number;
      thickness: number;
      avoid?: (y: number) => [number, number] | null;
    },
  ) {
    const rowH = (opts.yEnd - opts.yStart) / opts.rows;
    const mortarGap = 0.018;

    for (let r = 0; r < opts.rows; r++) {
      const yCenter = opts.yStart + (r + 0.5) * rowH;
      const isPlinth = yCenter < PLINTH_H + 0.05;
      const avgBlockLen = isPlinth ? 1.35 : 0.92;
      const stagger = (r % 2) * (avgBlockLen * 0.48);
      const avoidRange = opts.avoid ? opts.avoid(yCenter) : null;

      let cursor = opts.start - stagger;
      while (cursor < opts.end - 0.05) {
        const rawLen = avgBlockLen * (0.72 + rand() * 0.54);
        const segStart = Math.max(opts.start, cursor);
        const segEnd = Math.min(opts.end, cursor + rawLen);
        cursor += rawLen;

        // Trim the segment against an opening (e.g. the pointed cellar arch) so no block pokes into it
        const pieces: [number, number][] = [];
        if (avoidRange && segEnd > avoidRange[0] && segStart < avoidRange[1]) {
          if (segStart < avoidRange[0]) pieces.push([segStart, avoidRange[0]]);
          if (segEnd > avoidRange[1]) pieces.push([avoidRange[1], segEnd]);
        } else {
          pieces.push([segStart, segEnd]);
        }

        for (const [p0, p1] of pieces) {
          const len = p1 - p0;
          if (len < 0.24) continue;

          const mid = (p0 + p1) * 0.5;

          // Organic hand-laid physical relief (±2.6cm protrusion variance & tiny tilt)
          const protrude = (rand() - 0.45) * 0.048 + (isPlinth ? 0.14 : 0);
          const depth = opts.thickness;
          const posNormal = opts.fixedCoord + opts.normalSign * (protrude - depth * 0.35);

          const pos: [number, number, number] =
            opts.axis === 'x' ? [mid, yCenter, posNormal] : [posNormal, yCenter, mid];
          const scale: [number, number, number] =
            opts.axis === 'x'
              ? [len - mortarGap, rowH - mortarGap, depth]
              : [depth, rowH - mortarGap, len - mortarGap];
          const rot: [number, number, number] = [
            (rand() - 0.5) * 0.018,
            (rand() - 0.5) * 0.018,
            (rand() - 0.5) * 0.018,
          ];

          targetList.push({
            pos,
            scale,
            rot,
            colorHex: pickLimestoneBlockTint(rand, yCenter),
          });
        }
      }
    }
  }

  // Drain door D: ~2.2 m north of the centre line (plan), centred in its relieving arch.
  const doorZ = CZ - 1.1;
  const archCenterZ = doorZ;
  // Pointed relieving arch of the west face filled with flush ashlar. Outer outline (incl. archivolt ring)
  // is ~2.8 m wide and ~3.2 m tall — deliberately well below the plate's ~3.8 x 4 m so it does not dominate
  // the 12.4 m face; the open (inner) arch is that outline minus the ring on each side.
  const ARCH_RING_W = 0.3;
  const archR = 1.4 - ARCH_RING_W;
  const archSpringY = 1.4;
  const archApexY = 3.2 - ARCH_RING_W;
  // Small drain door D set inside that arch (~1 x 2 m)
  const doorR = 0.56;
  const doorSpringY = 1.72;
  const doorApexY = 2.08;

  const pointedArchHalfSpanAtY = (y: number): number => {
    if (y <= doorSpringY) return doorR;
    if (y >= doorApexY) return 0;
    const t = Math.min(1, Math.max(0, (y - doorSpringY) / (doorApexY - doorSpringY)));
    return doorR * Math.pow(1 - t, 0.72);
  };

  // Common plinth/high-wall course bookkeeping per facade
  const plinthY0 = -0.15;
  const plinthY1 = PLINTH_H;
  const wallRows = 9;

  // Populate Back (-Z) podium facade: projecting plinth course + 9 main courses
  addWallAshlarCourses(solidBlocks, {
    axis: 'x',
    start: -W / 2 - 0.08,
    end: W / 2 + 0.08,
    fixedCoord: -D / 2,
    normalSign: -1,
    yStart: plinthY0,
    yEnd: plinthY1,
    rows: 1,
    thickness: 0.42,
  });
  addWallAshlarCourses(solidBlocks, {
    axis: 'x',
    start: -W / 2 - 0.04,
    end: W / 2 + 0.04,
    fixedCoord: -D / 2,
    normalSign: -1,
    yStart: PLINTH_H,
    yEnd: WALL_TOP_Y,
    rows: wallRows,
    thickness: 0.32,
  });

  // Populate Right (+X) podium facade
  addWallAshlarCourses(solidBlocks, {
    axis: 'z',
    start: -D / 2 - 0.08,
    end: D / 2 + 0.08,
    fixedCoord: W / 2,
    normalSign: 1,
    yStart: plinthY0,
    yEnd: plinthY1,
    rows: 1,
    thickness: 0.42,
  });
  addWallAshlarCourses(solidBlocks, {
    axis: 'z',
    start: -D / 2 - 0.04,
    end: D / 2 + 0.04,
    fixedCoord: W / 2,
    normalSign: 1,
    yStart: PLINTH_H,
    yEnd: WALL_TOP_Y,
    rows: wallRows,
    thickness: 0.32,
  });

  // Populate Front (+Z) podium facade: split around the open stair slot and its parapets
  for (const [xs, xe] of [
    [-W / 2 - 0.06, -parapetOuterX],
    [parapetOuterX, W / 2 + 0.06],
  ]) {
    addWallAshlarCourses(solidBlocks, {
      axis: 'x',
      start: xs,
      end: xe,
      fixedCoord: D / 2,
      normalSign: 1,
      yStart: plinthY0,
      yEnd: plinthY1,
      rows: 1,
      thickness: 0.42,
    });
    addWallAshlarCourses(solidBlocks, {
      axis: 'x',
      start: xs,
      end: xe,
      fixedCoord: D / 2,
      normalSign: 1,
      yStart: PLINTH_H,
      yEnd: WALL_TOP_Y,
      rows: wallRows,
      thickness: 0.32,
    });
  }

  // Projecting stair parapets: outer faces (+/-X) and slot-lining inner faces
  for (const side of [-1, 1] as const) {
    addWallAshlarCourses(solidBlocks, {
      axis: 'z',
      start: D / 2 - 0.08,
      end: parapetEndZ - 0.02,
      fixedCoord: side * parapetOuterX,
      normalSign: side,
      yStart: plinthY0,
      yEnd: plinthY1,
      rows: 1,
      thickness: 0.42,
    });
    addWallAshlarCourses(solidBlocks, {
      axis: 'z',
      start: D / 2 - 0.04,
      end: parapetEndZ - 0.02,
      fixedCoord: side * parapetOuterX,
      normalSign: side,
      yStart: PLINTH_H,
      yEnd: parapetTopY,
      rows: wallRows,
      thickness: 0.32,
    });
    addWallAshlarCourses(solidBlocks, {
      axis: 'z',
      start: stairInnerZ,
      end: D / 2 - 0.02,
      fixedCoord: side * stairSlotHalfW,
      normalSign: (-side) as 1 | -1,
      yStart: PLINTH_H,
      yEnd: H_PODIUM,
      rows: wallRows,
      thickness: 0.3,
    });
    addWallAshlarCourses(solidBlocks, {
      axis: 'z',
      start: D / 2 - 0.02,
      end: parapetEndZ - 0.02,
      fixedCoord: side * stairSlotHalfW,
      normalSign: (-side) as 1 | -1,
      yStart: PLINTH_H,
      yEnd: parapetTopY,
      rows: wallRows,
      thickness: 0.3,
    });
  }

  // Heavy overhanging weathered cornice slabs ringing the top of the podium (y = 4.26..4.60)
  const corniceY = H_PODIUM - CORNICE_H / 2;
  const corniceDepth = 0.62;
  const addCorniceRun = (
    target: BlockPlacement[],
    axis: 'x' | 'z',
    start: number,
    end: number,
    faceCoord: number,
    normalSign: 1 | -1,
  ) => {
    const centerOff = faceCoord + normalSign * (PLINTH_OUT - corniceDepth / 2);
    let cursor = start;
    while (cursor < end - 0.2) {
      const len = Math.min(1.18, end - cursor);
      if (len < 0.3) break;
      const mid = cursor + len / 2;
      target.push({
        pos: axis === 'x' ? [mid, corniceY, centerOff] : [centerOff, corniceY, mid],
        scale: axis === 'x' ? [len - 0.02, CORNICE_H, corniceDepth] : [corniceDepth, CORNICE_H, len - 0.02],
        rot: [(rand() - 0.5) * 0.014, (rand() - 0.5) * 0.012, (rand() - 0.5) * 0.012],
        colorHex: pickLimestoneBlockTint(rand, corniceY),
      });
      cursor += len;
    }
  };
  addCorniceRun(solidBlocks, 'x', -W / 2 - PLINTH_OUT, W / 2 + PLINTH_OUT, -D / 2, -1);
  addCorniceRun(cutawayBlocks, 'z', -D / 2 + PLINTH_OUT, D / 2 - PLINTH_OUT, -W / 2, -1);
  addCorniceRun(solidBlocks, 'z', -D / 2 + PLINTH_OUT, D / 2 - PLINTH_OUT, W / 2, 1);
  addCorniceRun(solidBlocks, 'x', -W / 2 - PLINTH_OUT, -parapetOuterX - 0.02, D / 2, 1);
  addCorniceRun(solidBlocks, 'x', parapetOuterX + 0.02, W / 2 + PLINTH_OUT, D / 2, 1);

  // Left (-X) wall with the pointed-arch charnel doorway (D on Viollet-le-Duc's plan).
  // Whole group fades out in cutaway mode to reveal the cellar vault.
  const cutawayWallGroup = new THREE.Group();
  podiumGroup.add(cutawayWallGroup);

  const leftWallShape = new THREE.Shape();
  const lwHalf = D / 2 - wallT + 0.25;
  leftWallShape.moveTo(-lwHalf, 0);
  leftWallShape.lineTo(lwHalf, 0);
  leftWallShape.lineTo(lwHalf, H_PODIUM);
  leftWallShape.lineTo(-lwHalf, H_PODIUM);
  leftWallShape.closePath();

  // rotateY(+PI/2) maps shape +X to world -Z, so negate archCenterZ in shape coordinates
  const shapeArchX = -archCenterZ;
  const tracePointedArch = (halfSpan: number, springY: number, apexY: number, cx: number = shapeArchX): THREE.Path => {
    const p = new THREE.Path();
    const rise = apexY - springY;
    p.moveTo(cx - halfSpan, 0);
    p.lineTo(cx - halfSpan, springY);
    p.quadraticCurveTo(cx - halfSpan * 0.86, springY + rise * 0.78, cx, apexY);
    p.quadraticCurveTo(cx + halfSpan * 0.86, springY + rise * 0.78, cx + halfSpan, springY);
    p.lineTo(cx + halfSpan, 0);
    p.closePath();
    return p;
  };
  leftWallShape.holes.push(tracePointedArch(doorR, doorSpringY, doorApexY, -doorZ));

  const leftWallGeo = trackGeo(
    new THREE.ExtrudeGeometry(leftWallShape, {
      depth: wallT,
      bevelEnabled: false,
      curveSegments: 18,
    }),
  );
  leftWallGeo.rotateY(Math.PI / 2);
  const lwUv = leftWallGeo.attributes.uv;
  for (let i = 0; i < lwUv.count; i++) {
    lwUv.setXY(i, lwUv.getX(i) / PODIUM_TILE_U, lwUv.getY(i) / PODIUM_TILE_V);
  }
  syncAoUv1(leftWallGeo);
  const leftWallMesh = new THREE.Mesh(leftWallGeo, materials.podiumCutawayStone);
  leftWallMesh.position.set(-W / 2 + coreInset, 0, 0);
  leftWallMesh.castShadow = true;
  leftWallMesh.receiveShadow = true;
  cutawayWallGroup.add(leftWallMesh);

  // Physical 3D ashlar blocks wrapping the Left (-X) wall, neatly trimmed around the pointed portal
  const avoidLeftOpening = (y: number): [number, number] | null => {
    if (y > doorApexY) return null;
    const halfSpan = pointedArchHalfSpanAtY(y);
    if (halfSpan < 0.01) return null;
    return [doorZ - halfSpan - 0.02, doorZ + halfSpan + 0.02];
  };
  addWallAshlarCourses(cutawayBlocks, {
    axis: 'z',
    start: -D / 2 - 0.08,
    end: D / 2 + 0.08,
    fixedCoord: -W / 2,
    normalSign: -1,
    yStart: plinthY0,
    yEnd: plinthY1,
    rows: 1,
    thickness: 0.42,
    avoid: (y) => {
      const r = avoidLeftOpening(y);
      return r ? [r[0] - 0.45, r[1] + 0.45] : null;
    },
  });
  addWallAshlarCourses(cutawayBlocks, {
    axis: 'z',
    start: -D / 2 - 0.04,
    end: D / 2 + 0.04,
    fixedCoord: -W / 2,
    normalSign: -1,
    yStart: PLINTH_H,
    yEnd: WALL_TOP_Y,
    rows: wallRows,
    thickness: 0.32,
    avoid: avoidLeftOpening,
  });

  // Moulded pointed archivolt ring projecting from the west face (plate 1)
  const outerArchR = archR + ARCH_RING_W;
  const outerArchApex = archApexY + ARCH_RING_W;
  const outerArchRise = outerArchApex - archSpringY;
  const archRingShape = new THREE.Shape();
  archRingShape.moveTo(shapeArchX - outerArchR, 0);
  archRingShape.lineTo(shapeArchX - outerArchR, archSpringY);
  archRingShape.quadraticCurveTo(shapeArchX - outerArchR * 0.86, archSpringY + outerArchRise * 0.78, shapeArchX, outerArchApex);
  archRingShape.quadraticCurveTo(shapeArchX + outerArchR * 0.86, archSpringY + outerArchRise * 0.78, shapeArchX + outerArchR, archSpringY);
  archRingShape.lineTo(shapeArchX + outerArchR, 0);
  archRingShape.closePath();
  archRingShape.holes.push(tracePointedArch(archR - 0.04, archSpringY, archApexY - 0.04));

  const archRingGeo = trackGeo(
    new THREE.ExtrudeGeometry(archRingShape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 2,
      curveSegments: 20,
    }),
  );
  archRingGeo.rotateY(Math.PI / 2);
  const arUv = archRingGeo.attributes.uv;
  for (let i = 0; i < arUv.count; i++) {
    arUv.setXY(i, arUv.getX(i) / CORNICE_TILE, arUv.getY(i) / CORNICE_TILE);
  }
  syncAoUv1(archRingGeo);
  const archRing = new THREE.Mesh(archRingGeo, materials.podiumCutawayStone);
  archRing.position.set(-W / 2 - 0.2, 0, 0);
  archRing.castShadow = true;
  archRing.receiveShadow = true;
  cutawayWallGroup.add(archRing);

  // Carved keystone at the apex of the pointed arch
  cutawayBlocks.push({
    pos: [-W / 2 - 0.06, outerArchApex - 0.16, archCenterZ],
    scale: [0.4, 0.62, 0.46],
    rot: [0, 0, 0],
    colorHex: pickLimestoneBlockTint(rand, outerArchApex - 0.16),
  });

  // Heavy threshold sill at the foot of the charnel arch
  const archSill = new THREE.Mesh(
    trackGeo(createMetricBox(0.85, 0.18, archR * 2 + 0.7, CORNICE_TILE, CORNICE_TILE)),
    materials.podiumCutawayStone,
  );
  archSill.position.set(-W / 2 - 0.05, 0.07, archCenterZ);
  archSill.castShadow = true;
  archSill.receiveShadow = true;
  cutawayWallGroup.add(archSill);

  // Passage D leads into the vaulted ossuary B, closed by a recessed oak plank door with diagonal brace (Viollet-le-Duc)
  const cellarDoorGroup = new THREE.Group();
  cutawayWallGroup.add(cellarDoorGroup);

  const cellarDoorW = 1.0;
  const cellarDoorR = cellarDoorW / 2;
  const cellarDoorStraightH = 1.7;
  const cellarDoorApexY = 2.04;
  const cellarDoorShape = new THREE.Shape();
  cellarDoorShape.moveTo(-cellarDoorR, 0);
  cellarDoorShape.lineTo(cellarDoorR, 0);
  cellarDoorShape.lineTo(cellarDoorR, cellarDoorStraightH);
  cellarDoorShape.quadraticCurveTo(cellarDoorR * 0.86, cellarDoorStraightH + (cellarDoorApexY - cellarDoorStraightH) * 0.78, 0, cellarDoorApexY);
  cellarDoorShape.quadraticCurveTo(-cellarDoorR * 0.86, cellarDoorStraightH + (cellarDoorApexY - cellarDoorStraightH) * 0.78, -cellarDoorR, cellarDoorStraightH);
  cellarDoorShape.closePath();
  const cellarDoorGeo = trackGeo(
    new THREE.ExtrudeGeometry(cellarDoorShape, {
      depth: 0.1,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2,
      curveSegments: 16,
    }),
  );
  syncAoUv1(cellarDoorGeo);
  const cellarDoorMesh = new THREE.Mesh(cellarDoorGeo, materials.gateOak);
  cellarDoorMesh.rotation.y = Math.PI / 2;
  cellarDoorMesh.position.set(-W / 2 + 0.55, 0.06, doorZ);
  cellarDoorMesh.castShadow = true;
  cellarDoorMesh.receiveShadow = true;
  cellarDoorGroup.add(cellarDoorMesh);

  const battenCount = 6;
  const battenGeo = trackGeo(new THREE.BoxGeometry(0.035, cellarDoorStraightH - 0.08, 0.165));
  syncAoUv1(battenGeo);
  for (let b = 0; b < battenCount; b++) {
    const batt = new THREE.Mesh(battenGeo, materials.gateOak);
    batt.position.set(
      -W / 2 + 0.485,
      0.06 + (cellarDoorStraightH - 0.08) / 2 + 0.03,
      doorZ - cellarDoorR + 0.11 + b * ((cellarDoorW - 0.22) / (battenCount - 1)),
    );
    cellarDoorGroup.add(batt);
  }

  const doorStrapGeo = trackGeo(new THREE.BoxGeometry(0.035, 0.075, cellarDoorW - 0.12));
  syncAoUv1(doorStrapGeo);
  for (const sy of [0.55, 1.32]) {
    const strap = new THREE.Mesh(doorStrapGeo, materials.wroughtIron);
    strap.position.set(-W / 2 + 0.45, sy, doorZ);
    cellarDoorGroup.add(strap);
  }
  const diagLen = Math.hypot(1.25, 1.0);
  const doorDiagGeo = trackGeo(new THREE.BoxGeometry(0.035, 0.075, diagLen));
  syncAoUv1(doorDiagGeo);
  const doorDiag = new THREE.Mesh(doorDiagGeo, materials.wroughtIron);
  doorDiag.position.set(-W / 2 + 0.45, 0.98, doorZ);
  doorDiag.rotation.x = -Math.atan2(1.25, 1.0);
  cellarDoorGroup.add(doorDiag);
  const doorRingGeo = trackGeo(new THREE.TorusGeometry(0.075, 0.016, 6, 14));
  syncAoUv1(doorRingGeo);
  const doorRing = new THREE.Mesh(doorRingGeo, materials.wroughtIron);
  doorRing.rotation.y = Math.PI / 2;
  doorRing.position.set(-W / 2 + 0.425, 0.92, doorZ + 0.38);
  cellarDoorGroup.add(doorRing);

  // Upper flagged stone courtyard deck with the stair slot (a) and central hatch C cut through
  const deckW = W - 0.24;
  const deckD = D - 0.24;
  const deckHalfW = deckW / 2;
  const deckHalfD = deckD / 2;

  // Cut a real square opening for central charnel hatch C (x=0, z=CZ) so it is visible from inside the crypt
  const hatchOpenHalf = 0.68;
  const hatchZ = CZ;
  const deckShape = new THREE.Shape();
  deckShape.moveTo(-deckHalfW, -deckHalfD);
  deckShape.lineTo(deckHalfW, -deckHalfD);
  deckShape.lineTo(deckHalfW, deckHalfD);
  deckShape.lineTo(stairSlotHalfW, deckHalfD);
  deckShape.lineTo(stairSlotHalfW, stairInnerZ);
  deckShape.lineTo(-stairSlotHalfW, stairInnerZ);
  deckShape.lineTo(-stairSlotHalfW, deckHalfD);
  deckShape.lineTo(-deckHalfW, deckHalfD);
  deckShape.closePath();

  const hatchHole = new THREE.Path();
  hatchHole.moveTo(-hatchOpenHalf, hatchZ - hatchOpenHalf);
  hatchHole.lineTo(hatchOpenHalf, hatchZ - hatchOpenHalf);
  hatchHole.lineTo(hatchOpenHalf, hatchZ + hatchOpenHalf);
  hatchHole.lineTo(-hatchOpenHalf, hatchZ + hatchOpenHalf);
  hatchHole.closePath();
  deckShape.holes.push(hatchHole);

  const deckGeo = trackGeo(
    new THREE.ExtrudeGeometry(deckShape, {
      depth: 0.34,
      bevelEnabled: false,
    }),
  );
  deckGeo.rotateX(Math.PI / 2);
  const dbUv = deckGeo.attributes.uv;
  for (let i = 0; i < dbUv.count; i++) {
    dbUv.setXY(i, dbUv.getX(i) / 4.2, dbUv.getY(i) / 4.2);
  }
  syncAoUv1(deckGeo);
  const deck = new THREE.Mesh(deckGeo, materials.courtyardStone);
  deck.position.set(0, H_PODIUM, 0);
  deck.receiveShadow = true;
  podiumGroup.add(deck);

  // Stone hatch shaft lining visible from inside the crypt vault apex looking up at hatch C
  const shaftThickness = 0.22;
  const shaftHeight = 0.92;
  const shaftCenterY = H_PODIUM - shaftHeight / 2 + 0.02;
  const shaftWalls: [[number, number, number], [number, number, number]][] = [
    [[hatchOpenHalf * 2 + shaftThickness * 2, shaftHeight, shaftThickness], [0, shaftCenterY, hatchZ - hatchOpenHalf - shaftThickness / 2]],
    [[hatchOpenHalf * 2 + shaftThickness * 2, shaftHeight, shaftThickness], [0, shaftCenterY, hatchZ + hatchOpenHalf + shaftThickness / 2]],
    [[shaftThickness, shaftHeight, hatchOpenHalf * 2], [-hatchOpenHalf - shaftThickness / 2, shaftCenterY, hatchZ]],
    [[shaftThickness, shaftHeight, hatchOpenHalf * 2], [hatchOpenHalf + shaftThickness / 2, shaftCenterY, hatchZ]],
  ];
  for (const [dim, pos] of shaftWalls) {
    const sw = new THREE.Mesh(
      trackGeo(createMetricBox(dim[0], dim[1], dim[2], CORNICE_TILE, CORNICE_TILE)),
      materials.ashlarStone,
    );
    sw.position.set(pos[0], pos[1], pos[2]);
    sw.receiveShadow = true;
    podiumGroup.add(sw);
  }

  // Uneven 14th-century hand-laid limestone flagstones across the upper courtyard (1 InstancedMesh)
  const flagCoords: [number, number][] = [];
  for (let fx = -4.6; fx <= 4.6; fx += 1.42) {
    for (let fz = -4.0; fz <= 4.0; fz += 1.28) {
      // Leave clear around central hatch C (0, CZ) and entrance stair opening (+Z)
      if (Math.abs(fx) < 1.15 && Math.abs(fz - CZ) < 1.15) continue;
      if (fz > 2.05 && Math.abs(fx) < 1.85) continue;
      flagCoords.push([fx, fz]);
    }
  }
  const flagGeo = trackGeo(createSculptedStoneBlockGeo(0));
  const flagInst = new THREE.InstancedMesh(flagGeo, materials.courtyardStone, flagCoords.length);
  flagInst.castShadow = false;
  flagInst.receiveShadow = true;
  const fDummy = new THREE.Object3D();
  const fCol = new THREE.Color();
  for (let i = 0; i < flagCoords.length; i++) {
    const [fx, fz] = flagCoords[i];
    const jx = (rand() - 0.5) * 0.12;
    const jz = (rand() - 0.5) * 0.12;
    const sy = 0.055 + rand() * 0.032;
    fDummy.position.set(fx + jx, H_PODIUM + 0.045 + (rand() - 0.5) * 0.016, fz + jz);
    fDummy.rotation.set((rand() - 0.5) * 0.02, (rand() - 0.5) * 0.06, (rand() - 0.5) * 0.02);
    fDummy.scale.set(1.24 + rand() * 0.14, sy, 1.12 + rand() * 0.14);
    fDummy.updateMatrix();
    flagInst.setMatrixAt(i, fDummy.matrix);
    fCol.setHex(pickLimestoneBlockTint(rand, H_PODIUM));
    flagInst.setColorAt(i, fCol);
  }
  flagInst.instanceMatrix.needsUpdate = true;
  if (flagInst.instanceColor) flagInst.instanceColor.needsUpdate = true;
  podiumGroup.add(flagInst);

  // (No geometry moss: flattened blobs on the west face rendered as black specks. Moss is drawn by the stone shader.)

  // =========================================================================
  // 2. INTERIOR GOTHIC POINTED VAULTED CHARNEL CELLAR
  // =========================================================================
  const vaultGroup = new THREE.Group();
  podiumGroup.add(vaultGroup);

  const cellarFloor = new THREE.Mesh(
    trackGeo(createMetricBox(W - wallT * 2 + 0.2, 0.24, D - wallT * 2 + 0.2, 3.8, 3.8)),
    materials.vaultInteriorStone,
  );
  cellarFloor.position.set(0, 0.12, 0);
  cellarFloor.receiveShadow = true;
  vaultGroup.add(cellarFloor);

  const vaultSpan = 5.4;
  const vaultLen = 8.8;
  const vaultWallH = 1.45;
  const vaultApexY = 3.95;

  const vaultOuter = new THREE.Shape();
  vaultOuter.moveTo(-vaultSpan / 2 - 0.45, 0);
  vaultOuter.lineTo(-vaultSpan / 2 - 0.45, vaultWallH);
  vaultOuter.quadraticCurveTo(-vaultSpan * 0.38, vaultApexY * 0.85, 0, vaultApexY + 0.35);
  vaultOuter.quadraticCurveTo(vaultSpan * 0.38, vaultApexY * 0.85, vaultSpan / 2 + 0.45, vaultWallH);
  vaultOuter.lineTo(vaultSpan / 2 + 0.45, 0);
  vaultOuter.lineTo(vaultSpan / 2, 0);
  vaultOuter.lineTo(vaultSpan / 2, vaultWallH);
  vaultOuter.quadraticCurveTo(vaultSpan * 0.32, vaultApexY * 0.82, 0, vaultApexY);
  vaultOuter.quadraticCurveTo(-vaultSpan * 0.32, vaultApexY * 0.82, -vaultSpan / 2, vaultWallH);
  vaultOuter.lineTo(-vaultSpan / 2, 0);
  vaultOuter.closePath();

  // Split the vault barrel around the central hatch C (x = -0.68..+0.68) so the hatch opening is clear from below
  const vaultLeftLen = 3.72;
  const vaultRightLen = 3.72;
  for (const [segLen, segX] of [
    [vaultLeftLen, -4.4],
    [vaultRightLen, 0.68],
  ] as const) {
    const segGeo = trackGeo(
      new THREE.ExtrudeGeometry(vaultOuter, {
        depth: segLen,
        bevelEnabled: false,
        curveSegments: 16,
      }),
    );
    segGeo.rotateY(Math.PI / 2);
    const vUv = segGeo.attributes.uv;
    for (let i = 0; i < vUv.count; i++) {
      vUv.setXY(i, vUv.getX(i) / 3.8, vUv.getY(i) / 3.8);
    }
    syncAoUv1(segGeo);
    const segMesh = new THREE.Mesh(segGeo, materials.vaultInteriorStone);
    segMesh.position.set(segX, 0.15, CZ);
    segMesh.castShadow = true;
    segMesh.receiveShadow = true;
    vaultGroup.add(segMesh);
  }

  for (const rx of [-3.6, -2.0, 1.64, 3.24]) {
    const ribGeo = trackGeo(
      new THREE.ExtrudeGeometry(vaultOuter, {
        depth: 0.36,
        bevelEnabled: false,
        curveSegments: 16,
      }),
    );
    ribGeo.rotateY(Math.PI / 2);
    const rUv = ribGeo.attributes.uv;
    for (let i = 0; i < rUv.count; i++) {
      rUv.setXY(i, rUv.getX(i) / CORNICE_TILE, rUv.getY(i) / CORNICE_TILE);
    }
    syncAoUv1(ribGeo);
    const rib = new THREE.Mesh(ribGeo, materials.ashlarStone);
    rib.position.set(rx, 0.12, CZ);
    rib.scale.set(1, 0.985, 0.985);
    vaultGroup.add(rib);
  }

  // Interior ossuary vault fill light (no floating door on the far wall — access is via arch D and hatch C)

  const vaultFillLight = new THREE.PointLight(0xd9b382, 1.4, 13, 1.8);
  vaultFillLight.position.set(0, 2.6, CZ);
  vaultFillLight.visible = false; // enabled only while the cutaway reveals the vault
  vaultGroup.add(vaultFillLight);

  // Museum-grade ossuary (charnier) remains beneath central hatch C (matching Viollet-le-Duc's section)
  const ossuaryGroup = new THREE.Group();
  const boneMat = new THREE.MeshStandardMaterial({
    color: 0xc8bfa8,
    roughness: 0.92,
    metalness: 0.0,
  });
  const shroudVaultMat = new THREE.MeshStandardMaterial({
    color: 0x52483d,
    roughness: 0.96,
    metalness: 0.0,
  });
  ownedMats.push(boneMat, shroudVaultMat);

  // Exterior charnel heap of bones & skulls spilling from the west arch (D) at its foot (plate 1)
  const heapGroup = new THREE.Group();
  cutawayWallGroup.add(heapGroup);
  const heapMound = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(1.5, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    materials.vaultInteriorStone,
  );
  heapMound.scale.set(0.2, 0.11, 0.95);
  heapMound.position.set(-W / 2 - 0.1, 0.02, archCenterZ);
  heapMound.receiveShadow = true;
  heapGroup.add(heapMound);
  const heapDummy = new THREE.Object3D();
  const heapBoneGeo = trackGeo(new THREE.CylinderGeometry(0.02, 0.024, 0.34, 6));
  const heapBones = new THREE.InstancedMesh(heapBoneGeo, boneMat, 26);
  heapBones.receiveShadow = true;
  for (let i = 0; i < 26; i++) {
    const a = rand() * Math.PI * 2;
    const rr = Math.sqrt(rand());
    heapDummy.position.set(
      -W / 2 - 0.06 - rr * 0.3,
      0.07 + (1 - rr * rr) * 0.12,
      archCenterZ + Math.sin(a) * rr * 1.3,
    );
    heapDummy.rotation.set(Math.PI / 2 + (rand() - 0.5) * 0.5, rand() * Math.PI, (rand() - 0.5) * 0.4);
    heapDummy.scale.setScalar(0.7 + rand() * 0.5);
    heapDummy.updateMatrix();
    heapBones.setMatrixAt(i, heapDummy.matrix);
  }
  heapBones.instanceMatrix.needsUpdate = true;
  heapGroup.add(heapBones);
  const heapSkullGeo = trackGeo(new THREE.DodecahedronGeometry(0.075, 1));
  const heapSkulls = new THREE.InstancedMesh(heapSkullGeo, boneMat, 8);
  heapSkulls.receiveShadow = true;
  for (let i = 0; i < 8; i++) {
    const a = rand() * Math.PI * 2;
    const rr = Math.sqrt(rand());
    heapDummy.position.set(
      -W / 2 - 0.09 - rr * 0.26,
      0.1 + (1 - rr * rr) * 0.1,
      archCenterZ + Math.sin(a) * rr * 1.2,
    );
    heapDummy.rotation.set((rand() - 0.5) * 0.6, rand() * Math.PI * 2, (rand() - 0.5) * 0.6);
    heapDummy.scale.set(0.95, 1.05, 1.1);
    heapDummy.updateMatrix();
    heapSkulls.setMatrixAt(i, heapDummy.matrix);
  }
  heapSkulls.instanceMatrix.needsUpdate = true;
  heapGroup.add(heapSkulls);

  // Conical bone/debris mound directly beneath the central charnel hatch C (x=0, z=CZ)
  const moundGeo = trackGeo(new THREE.ConeGeometry(1.95, 0.9, 18));
  const mound = new THREE.Mesh(moundGeo, materials.vaultInteriorStone);
  mound.scale.set(1.15, 1.0, 0.95);
  mound.position.set(-0.1, 0.62, CZ);
  mound.receiveShadow = true;
  ossuaryGroup.add(mound);

  // Instanced aged bones scattered across the charnel mound
  const boneCount = 56;
  const boneGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.026, 0.44, 6));
  const boneMesh = new THREE.InstancedMesh(boneGeo, boneMat, boneCount);
  boneMesh.receiveShadow = true;
  const oDummy = new THREE.Object3D();
  for (let i = 0; i < boneCount; i++) {
    const a = rand() * Math.PI * 2;
    const rad = Math.sqrt(rand()) * 2.1;
    const bx = -0.1 + Math.cos(a) * rad * 1.15;
    const bz = CZ + Math.sin(a) * rad * 0.85;
    const moundH = Math.max(0, 1 - (rad / 2.0) * (rad / 2.0)) * 0.36;
    oDummy.position.set(bx, 0.26 + moundH, bz);
    oDummy.rotation.set(
      Math.PI / 2 + (rand() - 0.5) * 0.45,
      rand() * Math.PI,
      (rand() - 0.5) * 0.4,
    );
    oDummy.scale.setScalar(0.7 + rand() * 0.55);
    oDummy.updateMatrix();
    boneMesh.setMatrixAt(i, oDummy.matrix);
  }
  boneMesh.instanceMatrix.needsUpdate = true;
  ossuaryGroup.add(boneMesh);

  // Instanced stylized aged skulls resting on the ossuary mound
  const skullCount = 16;
  const skullGeo = trackGeo(new THREE.DodecahedronGeometry(0.095, 1));
  const skullMesh = new THREE.InstancedMesh(skullGeo, boneMat, skullCount);
  skullMesh.receiveShadow = true;
  for (let i = 0; i < skullCount; i++) {
    const a = rand() * Math.PI * 2;
    const rad = 0.25 + rand() * 1.65;
    const sx = -0.1 + Math.cos(a) * rad * 1.1;
    const sz = CZ + Math.sin(a) * rad * 0.8;
    const moundH = Math.max(0, 1 - (rad / 2.0) * (rad / 2.0)) * 0.38;
    oDummy.position.set(sx, 0.31 + moundH, sz);
    oDummy.rotation.set((rand() - 0.5) * 0.5, rand() * Math.PI * 2, (rand() - 0.5) * 0.5);
    oDummy.scale.set(0.92, 1.05, 1.12);
    oDummy.updateMatrix();
    skullMesh.setMatrixAt(i, oDummy.matrix);
  }
  skullMesh.instanceMatrix.needsUpdate = true;
  ossuaryGroup.add(skullMesh);

  // Lying bodies in weathered medieval tunics/shrouds resting on the vault floor and mound slope
  const vaultBodySpecs: [number, number, number, number, number][] = [
    [-1.65, -0.95, 0.32, 0.24, 0.0],
    [0.85, -1.25, -0.45, 0.24, 0.0],
    [-0.55, 0.72, 1.18, 0.24, 0.0],
    [-2.45, 0.45, 0.85, 0.24, 0.0],
    [1.85, 0.35, -1.05, 0.24, 0.0],
    [-0.95, -1.65, -0.22, 0.24, 0.0],
    [0.35, 0.35, 2.35, 0.42, 0.28],
    [-0.75, -0.2, -2.15, 0.44, -0.26],
  ];
  const bodyTorsoGeo = trackGeo(new THREE.CapsuleGeometry(0.16, 0.82, 6, 10));
  const bodyLegGeo = trackGeo(new THREE.CapsuleGeometry(0.068, 0.56, 5, 8));
  const bodyHeadGeo = trackGeo(new THREE.SphereGeometry(0.11, 10, 8));
  for (const [vx, vz, vrot, vy, tiltZ] of vaultBodySpecs) {
    const fig = new THREE.Group();
    const torso = new THREE.Mesh(bodyTorsoGeo, shroudVaultMat);
    torso.rotation.z = Math.PI / 2;
    torso.scale.set(0.85, 1.0, 1.15);
    torso.position.y = 0.14;
    fig.add(torso);
    for (const s of [-0.09, 0.09]) {
      const leg = new THREE.Mesh(bodyLegGeo, shroudVaultMat);
      leg.rotation.z = Math.PI / 2;
      leg.position.set(-0.68, 0.1, s);
      fig.add(leg);
    }
    const head = new THREE.Mesh(bodyHeadGeo, shroudVaultMat);
    head.position.set(0.62, 0.14, 0);
    fig.add(head);
    fig.position.set(vx, vy, vz + CZ + 0.4);
    fig.rotation.set(0, vrot, tiltZ);
    ossuaryGroup.add(fig);
  }
  vaultGroup.add(ossuaryGroup);

  // Asynchronously upgrade the ossuary with real Poly Pizza GLB models (bones, skulls, skeletons)
  const gltfLoader = new GLTFLoader();
  // skull.glb is meshopt-compressed (see docs/ASSETS_AND_PBR.md).
  gltfLoader.setMeshoptDecoder(MeshoptDecoder);
  // Ossuary bones, skulls and skeletons are only seen up close in the vault: fetch them a few
  // seconds after start-up so they do not compete with the textures needed for the first view.
  const loadLater = (
    url: string,
    onLoad: (gltf: GLTF) => void,
    _progress?: undefined,
    onError?: () => void,
  ): void => {
    window.setTimeout(() => gltfLoader.load(url, onLoad, undefined, onError), 6000);
  };
  const glbOssuaryGroup = new THREE.Group();
  vaultGroup.add(glbOssuaryGroup);

  const normalizeForOssuary = (src: THREE.Object3D, targetMaxDim: number): THREE.Group => {
    const box = new THREE.Box3().setFromObject(src);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const maxDim = Math.max(0.01, size.x, size.y, size.z);
    const s = targetMaxDim / maxDim;
    src.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.material = boneMat;
        o.receiveShadow = true;
      }
    });
    const wrap = new THREE.Group();
    const clone = src.clone(true);
    clone.scale.setScalar(s);
    clone.position.set(-center.x * s, -box.min.y * s, -center.z * s);
    wrap.add(clone);
    return wrap;
  };

  loadLater(
    '/models/skull.glb',
    (gltf) => {
      skullMesh.visible = false;
      const gRand = mulberry32(7101);
      for (let i = 0; i < 14; i++) {
        const a = gRand() * Math.PI * 2;
        const rad = 0.28 + gRand() * 1.55;
        const sx = -0.1 + Math.cos(a) * rad * 1.1;
        const sz = CZ + Math.sin(a) * rad * 0.8;
        const moundH = Math.max(0, 1 - (rad / 2.0) * (rad / 2.0)) * 0.36;
        const item = normalizeForOssuary(gltf.scene, 0.14 + gRand() * 0.025);
        item.position.set(sx, 0.25 + moundH, sz);
        item.rotation.set((gRand() - 0.5) * 0.35, gRand() * Math.PI * 2, (gRand() - 0.5) * 0.35);
        glbOssuaryGroup.add(item);
      }
      // Cloned GLB meshes all share boneMat: collapse them into a few draw calls
      ownedGeos.push(...mergeStaticByMaterial(glbOssuaryGroup));
    },
    undefined,
    () => {
      // Keep procedural skulls on failure
    },
  );

  loadLater(
    '/models/bones.glb',
    (gltf) => {
      boneMesh.visible = false;
      const gRand = mulberry32(7202);
      for (let i = 0; i < 18; i++) {
        const a = gRand() * Math.PI * 2;
        const rad = Math.sqrt(gRand()) * 2.05;
        const bx = -0.1 + Math.cos(a) * rad * 1.12;
        const bz = CZ + Math.sin(a) * rad * 0.82;
        const moundH = Math.max(0, 1 - (rad / 2.0) * (rad / 2.0)) * 0.34;
        const item = normalizeForOssuary(gltf.scene, 0.26 + gRand() * 0.1);
        item.position.set(bx, 0.24 + moundH, bz);
        item.rotation.set((gRand() - 0.5) * 0.25, gRand() * Math.PI * 2, (gRand() - 0.5) * 0.25);
        glbOssuaryGroup.add(item);
      }
      // Cloned GLB meshes all share boneMat: collapse them into a few draw calls
      ownedGeos.push(...mergeStaticByMaterial(glbOssuaryGroup));
    },
    undefined,
    () => {
      // Keep procedural bones on failure
    },
  );

  loadLater(
    '/models/skeleton.glb',
    (gltf) => {
      const gRand = mulberry32(7303);
      const specs: [number, number, number][] = [
        [-1.75, -1.15, 0.42],
        [1.15, -1.35, -0.58],
        [-0.45, 0.88, 1.35],
      ];
      for (const [vx, vz, vrot] of specs) {
        const sk = normalizeForOssuary(gltf.scene, 1.15);
        sk.position.set(vx, 0.24, vz);
        sk.rotation.set(-Math.PI / 2, vrot, (gRand() - 0.5) * 0.25);
        glbOssuaryGroup.add(sk);
      }
      ownedGeos.push(...mergeStaticByMaterial(glbOssuaryGroup));
    },
    undefined,
    () => {
      // Keep procedural silhouettes on failure
    },
  );

  // Soft feathered daylight shafts slanting inward through the western cellar grate into the ossuary
  const rayCanvas = document.createElement('canvas');
  rayCanvas.width = 64;
  rayCanvas.height = 64;
  const rctx = rayCanvas.getContext('2d')!;
  const rGrad = rctx.createLinearGradient(0, 0, 64, 0);
  rGrad.addColorStop(0.0, 'rgba(232, 220, 196, 0.0)');
  rGrad.addColorStop(0.2, 'rgba(232, 220, 196, 0.65)');
  rGrad.addColorStop(0.85, 'rgba(232, 220, 196, 0.12)');
  rGrad.addColorStop(1.0, 'rgba(232, 220, 196, 0.0)');
  rctx.fillStyle = rGrad;
  rctx.fillRect(0, 0, 64, 64);
  const rayTex = new THREE.CanvasTexture(rayCanvas);
  const rayMat = new THREE.MeshBasicMaterial({
    map: rayTex,
    transparent: true,
    opacity: 0.12,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  ownedMats.push(rayMat);
  const rayGeo = trackGeo(new THREE.PlaneGeometry(4.2, 1.35));
  for (const rzOff of [-0.45, 0.0, 0.45]) {
    const ray = new THREE.Mesh(rayGeo, rayMat);
    ray.position.set(-4.3, 1.45, archCenterZ + rzOff);
    ray.rotation.set(0.18, 0.0, -0.46);
    vaultGroup.add(ray);
  }

  // Static vault shell, ribs, bone heaps and shrouded silhouettes -> a few draw calls. The GLB
  // ossuary group is filled asynchronously and must stay untouched.
  glbOssuaryGroup.userData.noMerge = true;
  ownedGeos.push(...mergeStaticByMaterial(vaultGroup));

  // Central courtyard stone hatch (C) with iron lifting ring
  const hatchFrame = new THREE.Mesh(
    trackGeo(createMetricBox(1.75, 0.14, 1.75, CORNICE_TILE, CORNICE_TILE)),
    materials.ashlarStone,
  );
  hatchFrame.position.set(0, H_PODIUM + 0.05, CZ);
  hatchFrame.receiveShadow = true;
  podiumGroup.add(hatchFrame);

  const hatchLid = new THREE.Mesh(
    trackGeo(createMetricBox(1.38, 0.12, 1.38, PODIUM_TILE_U, PODIUM_TILE_V)),
    materials.podiumStone,
  );
  hatchLid.position.set(0, H_PODIUM + 0.1, CZ);
  hatchLid.receiveShadow = true;
  podiumGroup.add(hatchLid);

  const hatchRingGeo = trackGeo(new THREE.TorusGeometry(0.16, 0.032, 8, 18));
  syncAoUv1(hatchRingGeo);
  const hatchRing = new THREE.Mesh(hatchRingGeo, materials.wroughtIron);
  hatchRing.rotation.x = Math.PI / 2;
  hatchRing.position.set(0, H_PODIUM + 0.18, CZ);
  podiumGroup.add(hatchRing);

  // Coiled rusty iron chain & coiled hemp rope resting on the flagstones beside hatch C
  const coilChainGeo = trackGeo(new THREE.TorusGeometry(0.26, 0.032, 6, 16));
  for (let c = 0; c < 3; c++) {
    const loop = new THREE.Mesh(coilChainGeo, materials.wroughtIron);
    loop.rotation.x = Math.PI / 2 + (c - 1) * 0.04;
    loop.position.set(1.32 + c * 0.03, H_PODIUM + 0.07 + c * 0.045, -0.82 - c * 0.02);
    loop.scale.setScalar(1 - c * 0.12);
    podiumGroup.add(loop);
  }
  const coilRopeGeo = trackGeo(new THREE.TorusGeometry(0.24, 0.035, 6, 16));
  for (let c = 0; c < 3; c++) {
    const rLoop = new THREE.Mesh(coilRopeGeo, materials.hempRope);
    rLoop.rotation.x = Math.PI / 2 + (c - 1) * 0.03;
    rLoop.position.set(-1.35 + c * 0.02, H_PODIUM + 0.07 + c * 0.048, 0.58 + c * 0.02);
    rLoop.scale.setScalar(1 - c * 0.14);
    podiumGroup.add(rLoop);
  }

  // =========================================================================
  // 3. OPEN STONE STAIRCASE CUT INTO THE FRONT (+Z) FACE
  //    Per Viollet-le-Duc plate 1 & plan b: 20 monolithic ashlar steps
  //    climbing in a slot between two high coped parapets ending in square
  //    newel piers at the foot.
  // =========================================================================
  const entranceGroup = new THREE.Group();
  group.add(entranceGroup);

  // Monolithic step blocks dropped to the ground form a solid stepped mass
  for (let s = 0; s < stairStepCount; s++) {
    const topY = (s + 1) * stairStepRise;
    const zFront = stairFootZ - s * stairStepRun;
    const stepDepth = stairStepRun;
    const stepH = stairStepRise + 0.45;
    const step = new THREE.Mesh(
      trackGeo(createMetricBox(stairTreadW, stepH, stepDepth, CORNICE_TILE, CORNICE_TILE, s * 0.09, 0)),
      materials.ashlarStone,
    );
    step.position.set(0, topY - stepH / 2, zFront - stepDepth / 2);
    step.castShadow = true;
    step.receiveShadow = true;
    entranceGroup.add(step);
  }

  // Wide weathered threshold landing between the newel piers at the stair foot
  const landingDepth = parapetEndZ - stairFootZ + 0.12;
  const landing = new THREE.Mesh(
    trackGeo(createMetricBox(stairSlotHalfW * 2, 0.3, landingDepth, CORNICE_TILE, CORNICE_TILE)),
    materials.ashlarStone,
  );
  landing.position.set(0, -0.01, (stairFootZ + parapetEndZ) / 2 + 0.02);
  landing.castShadow = true;
  landing.receiveShadow = true;
  entranceGroup.add(landing);

  // Projecting flanking parapet walls, copings and square newel piers
  for (const side of [-1, 1] as const) {
    const wallCenterX = side * (stairSlotHalfW + parapetT / 2);
    const coreStartZ = D / 2 - 0.25;
    const coreLen = parapetEndZ - coreStartZ;
    const parapetCore = new THREE.Mesh(
      trackGeo(createMetricBox(parapetT - 0.06, parapetTopY - CORE_BOTTOM_Y, coreLen + 0.12, PODIUM_TILE_U, PODIUM_TILE_V)),
      materials.podiumStone,
    );
    parapetCore.position.set(wallCenterX, (parapetTopY + CORE_BOTTOM_Y) / 2, coreStartZ + coreLen / 2);
    parapetCore.castShadow = true;
    parapetCore.receiveShadow = true;
    entranceGroup.add(parapetCore);

    // Coped top slab running the full length of each parapet (laps onto the podium deck edge)
    const copingStartZ = D / 2 - 0.14;
    const copingLen = parapetEndZ - copingStartZ;
    const coping = new THREE.Mesh(
      trackGeo(createMetricBox(parapetT + 0.16, 0.18, copingLen, CORNICE_TILE, CORNICE_TILE)),
      materials.ashlarStone,
    );
    coping.position.set(wallCenterX, parapetTopY + 0.09, copingStartZ + copingLen / 2);
    coping.castShadow = true;
    coping.receiveShadow = true;
    entranceGroup.add(coping);

    // Square newel pier with moulded cap crowning the stair foot (plate 1)
    const newelZ = parapetEndZ;
    const newelShaftTop = 5.08;
    const newelShaft = new THREE.Mesh(
      trackGeo(createMetricBox(0.78, newelShaftTop - CORE_BOTTOM_Y, 0.78, PODIUM_TILE_U, PODIUM_TILE_V)),
      materials.podiumStone,
    );
    newelShaft.position.set(wallCenterX, (newelShaftTop + CORE_BOTTOM_Y) / 2, newelZ);
    newelShaft.castShadow = true;
    newelShaft.receiveShadow = true;
    entranceGroup.add(newelShaft);

    // Dress the pier and both parapet faces with the same physical ashlar blocks as the podium
    // walls, so the stair foot no longer reads as a flat-textured box with different banding.
    const pierHalf = 0.45;
    const pierRows = Math.round((newelShaftTop - CORE_BOTTOM_Y) / 0.37);
    for (const nz of [-1, 1] as const) {
      addWallAshlarCourses(solidBlocks, {
        axis: 'x',
        start: wallCenterX - pierHalf - 0.03,
        end: wallCenterX + pierHalf + 0.03,
        fixedCoord: newelZ + nz * pierHalf,
        normalSign: nz,
        yStart: CORE_BOTTOM_Y,
        yEnd: newelShaftTop,
        rows: pierRows,
        thickness: 0.3,
      });
    }
    for (const nx of [-1, 1] as const) {
      addWallAshlarCourses(solidBlocks, {
        axis: 'z',
        start: newelZ - pierHalf + 0.12,
        end: newelZ + pierHalf - 0.12,
        fixedCoord: wallCenterX + nx * pierHalf,
        normalSign: nx,
        yStart: CORE_BOTTOM_Y,
        yEnd: newelShaftTop,
        rows: pierRows,
        thickness: 0.3,
      });
      // Long parapet flanks (outer and stair-side), stopping at the pier
      addWallAshlarCourses(solidBlocks, {
        axis: 'z',
        start: coreStartZ,
        end: newelZ - pierHalf,
        fixedCoord: wallCenterX + nx * (parapetT / 2 - 0.03),
        normalSign: nx,
        yStart: CORE_BOTTOM_Y,
        yEnd: parapetTopY,
        rows: Math.max(1, Math.round((parapetTopY - CORE_BOTTOM_Y) / 0.37)),
        thickness: 0.2,
      });
    }

    const newelNeck = new THREE.Mesh(
      trackGeo(createMetricBox(1.02, 0.14, 1.02, CORNICE_TILE, CORNICE_TILE)),
      materials.ashlarStone,
    );
    newelNeck.position.set(wallCenterX, newelShaftTop + 0.07, newelZ);
    newelNeck.castShadow = true;
    newelNeck.receiveShadow = true;
    entranceGroup.add(newelNeck);

    const newelCap = new THREE.Mesh(
      trackGeo(createMetricBox(1.08, 0.16, 1.08, CORNICE_TILE, CORNICE_TILE)),
      materials.ashlarStone,
    );
    newelCap.position.set(wallCenterX, newelShaftTop + 0.22, newelZ);
    newelCap.castShadow = true;
    newelCap.receiveShadow = true;
    entranceGroup.add(newelCap);

    const newelPyramidGeo = trackGeo(new THREE.ConeGeometry(0.63, 0.32, 4));
    newelPyramidGeo.rotateY(Math.PI / 4);
    syncAoUv1(newelPyramidGeo);
    const newelPyramid = new THREE.Mesh(newelPyramidGeo, materials.ashlarStone);
    newelPyramid.position.set(wallCenterX, newelShaftTop + 0.46, newelZ);
    newelPyramid.castShadow = true;
    newelPyramid.receiveShadow = true;
    entranceGroup.add(newelPyramid);
  }

  // Pointed-arch gateway joining the two newel piers over the stair foot ("arched portal & staircase"): an ashlar
  // spandrel wall between the piers, a moulded archivolt ring and a keystone, topped by a cornice slab. It springs
  // above the oak leaves (they reach y ~ 3.0) and its top meets the pier necks at y = 5.08..5.3.
  {
    const gwHalf = 1.5;
    const gwSpringY = 3.25;
    const gwApexY = 4.85;
    const gwTopY = 5.3;
    const gwRise = gwApexY - gwSpringY;
    const gwDepth = 0.78; // same as the newel shafts, so the dressed ashlar faces line up with the piers
    const pointedTo = (shape: THREE.Shape | THREE.Path, half: number, springY: number, apexY: number, fromRight: boolean) => {
      const rise = apexY - springY;
      if (fromRight) {
        shape.quadraticCurveTo(half * 0.86, springY + rise * 0.78, 0, apexY);
        shape.quadraticCurveTo(-half * 0.86, springY + rise * 0.78, -half, springY);
      } else {
        shape.quadraticCurveTo(-half * 0.86, springY + rise * 0.78, 0, apexY);
        shape.quadraticCurveTo(half * 0.86, springY + rise * 0.78, half, springY);
      }
    };
    const finishGeo = (geo: THREE.BufferGeometry, tileU = CORNICE_TILE, tileV = CORNICE_TILE) => {
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tileU, uv.getY(i) / tileV);
      syncAoUv1(geo);
      return geo;
    };

    const spandrel = new THREE.Shape();
    spandrel.moveTo(-gwHalf, gwSpringY);
    spandrel.lineTo(-gwHalf, gwTopY);
    spandrel.lineTo(gwHalf, gwTopY);
    spandrel.lineTo(gwHalf, gwSpringY);
    pointedTo(spandrel, gwHalf, gwSpringY, gwApexY, true);
    spandrel.closePath();
    const spandrelGeo = finishGeo(
      trackGeo(new THREE.ExtrudeGeometry(spandrel, { depth: gwDepth - 0.06, bevelEnabled: false, curveSegments: 24 })),
      PODIUM_TILE_U,
      PODIUM_TILE_V,
    );
    // Mortar core like the pier shafts and parapets; the dressed blocks below stand proud of it
    const spandrelMesh = new THREE.Mesh(spandrelGeo, materials.podiumStone);
    spandrelMesh.position.set(0, 0, parapetEndZ - (gwDepth - 0.06) / 2);
    spandrelMesh.castShadow = true;
    spandrelMesh.receiveShadow = true;
    entranceGroup.add(spandrelMesh);

    // Dress both faces with the same coursed ashlar as the piers, trimmed around the pointed opening
    const arcSamples: [number, number][] = [];
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const u = 1 - t;
      arcSamples.push([
        u * u * gwHalf + 2 * u * t * gwHalf * 0.86,
        u * u * gwSpringY + 2 * u * t * (gwSpringY + gwRise * 0.78) + t * t * gwApexY,
      ]);
    }
    const ringW2 = 0.17;
    const avoidGateway = (y: number): [number, number] | null => {
      if (y >= gwApexY) return null;
      let half = gwHalf;
      for (let i = 1; i < arcSamples.length; i++) {
        if (arcSamples[i][1] >= y) {
          const [x0, y0] = arcSamples[i - 1];
          const [x1, y1] = arcSamples[i];
          half = x0 + ((x1 - x0) * (y - y0)) / Math.max(1e-6, y1 - y0);
          break;
        }
      }
      const w = half + ringW2 + 0.04;
      return [-w, w];
    };
    for (const nz of [-1, 1] as const) {
      addWallAshlarCourses(solidBlocks, {
        axis: 'x',
        start: -gwHalf - 0.03,
        end: gwHalf + 0.03,
        fixedCoord: parapetEndZ + nz * 0.45,
        normalSign: nz,
        yStart: gwSpringY,
        yEnd: gwTopY,
        rows: Math.round((gwTopY - gwSpringY) / 0.37),
        thickness: 0.3,
        avoid: avoidGateway,
      });
    }

    // Archivolt: a moulded ring just inside the opening, proud of the wall on both faces
    const ringW = 0.17;
    const ring = new THREE.Shape();
    ring.moveTo(-gwHalf, gwSpringY - 0.35);
    ring.lineTo(-gwHalf, gwSpringY);
    pointedTo(ring, gwHalf, gwSpringY, gwApexY, false);
    ring.lineTo(gwHalf, gwSpringY - 0.35);
    ring.lineTo(gwHalf - ringW, gwSpringY - 0.35);
    ring.lineTo(gwHalf - ringW, gwSpringY);
    const innerRise = gwRise - ringW * 1.1;
    ring.quadraticCurveTo((gwHalf - ringW) * 0.86, gwSpringY + innerRise * 0.78, 0, gwApexY - ringW * 1.1);
    ring.quadraticCurveTo(-(gwHalf - ringW) * 0.86, gwSpringY + innerRise * 0.78, -(gwHalf - ringW), gwSpringY);
    ring.lineTo(-(gwHalf - ringW), gwSpringY - 0.35);
    ring.closePath();
    const ringGeo = finishGeo(
      trackGeo(
        new THREE.ExtrudeGeometry(ring, {
          depth: gwDepth + 0.16,
          bevelEnabled: true,
          bevelThickness: 0.025,
          bevelSize: 0.02,
          bevelSegments: 2,
          curveSegments: 24,
        }),
      ),
    );
    const ringMesh = new THREE.Mesh(ringGeo, materials.ashlarStone);
    ringMesh.position.set(0, 0, parapetEndZ - (gwDepth + 0.16) / 2);
    ringMesh.castShadow = true;
    ringMesh.receiveShadow = true;
    entranceGroup.add(ringMesh);

    // Keystone and a projecting cornice slab along the top, tying into the pier caps
    const keystone = new THREE.Mesh(
      trackGeo(createMetricBox(0.34, 0.5, gwDepth + 0.22, CORNICE_TILE, CORNICE_TILE)),
      materials.ashlarStone,
    );
    keystone.position.set(0, gwApexY - 0.2, parapetEndZ);
    keystone.castShadow = true;
    keystone.receiveShadow = true;
    entranceGroup.add(keystone);

    const gwCornice = new THREE.Mesh(
      trackGeo(createMetricBox(gwHalf * 2 + 0.2, 0.16, gwDepth + 0.26, CORNICE_TILE, CORNICE_TILE)),
      materials.ashlarStone,
    );
    gwCornice.position.set(0, gwTopY + 0.08, parapetEndZ);
    gwCornice.castShadow = true;
    gwCornice.receiveShadow = true;
    entranceGroup.add(gwCornice);
  }

  // Double-leaf oak gate (vantaux) closing the stair foot between the newel piers — Sauval's ramp
  // "que fermait une porte solide", Viollet-le-Duc's "porte, munie de vantaux". Leaves stand ajar
  // (swung outward) so the stair stays readable.
  const gateHingeX = stairSlotHalfW - 0.115;
  const gateLeafL = gateHingeX - 0.02;
  const gateH = 2.85;
  const gateBaseY = 0.16;
  const gateT = 0.08;
  const gatePlankN = 6;
  const gatePlankGeo = trackGeo(new THREE.BoxGeometry(gateLeafL / gatePlankN - 0.012, gateH, gateT));
  syncAoUv1(gatePlankGeo);
  const gateStrapGeo = trackGeo(new THREE.BoxGeometry(gateLeafL * 0.96, 0.11, 0.022));
  syncAoUv1(gateStrapGeo);
  const gateBraceLen = Math.hypot(gateLeafL * 0.9, gateH * 0.62);
  const gateBraceGeo = trackGeo(new THREE.BoxGeometry(gateBraceLen, 0.13, 0.05));
  syncAoUv1(gateBraceGeo);
  const gateRingGeo = trackGeo(new THREE.TorusGeometry(0.09, 0.018, 6, 14));
  syncAoUv1(gateRingGeo);
  for (const side of [-1, 1] as const) {
    const dir = -side; // leaf extends from the hinge towards the stair axis
    const leaf = new THREE.Group();
    leaf.position.set(side * gateHingeX, gateBaseY, parapetEndZ);
    leaf.rotation.y = side * (Math.PI * 0.42);
    for (let i = 0; i < gatePlankN; i++) {
      const plank = new THREE.Mesh(gatePlankGeo, materials.gateOak);
      plank.position.set(dir * (0.02 + (i + 0.5) * (gateLeafL / gatePlankN)), gateH / 2, 0);
      plank.castShadow = true;
      plank.receiveShadow = true;
      leaf.add(plank);
    }
    for (const sy of [0.4, gateH * 0.5, gateH - 0.4]) {
      const strap = new THREE.Mesh(gateStrapGeo, materials.wroughtIron);
      strap.position.set(dir * (0.02 + gateLeafL / 2), sy, gateT / 2 + 0.008);
      strap.castShadow = true;
      leaf.add(strap);
    }
    const brace = new THREE.Mesh(gateBraceGeo, materials.gateOak);
    brace.position.set(dir * (0.02 + gateLeafL / 2), gateH / 2, -gateT / 2 - 0.02);
    brace.rotation.z = Math.atan2(gateH * 0.62, dir * gateLeafL * 0.9);
    brace.castShadow = true;
    leaf.add(brace);
    const ring = new THREE.Mesh(gateRingGeo, materials.wroughtIron);
    ring.position.set(dir * (gateLeafL - 0.18), 1.2, gateT / 2 + 0.02);
    leaf.add(ring);
    entranceGroup.add(leaf);
  }

  // Portal ashlar details, parapets, piers, threshold: merge per material
  ownedGeos.push(...mergeStaticByMaterial(entranceGroup));

  // =========================================================================
  // 4. SIXTEEN MONUMENTAL PILLARS BUILT FROM PHYSICAL STACKED STONE COURSES
  // =========================================================================
  const pillarGroup = new THREE.Group();
  group.add(pillarGroup);

  const PILLAR_H = 9.8;
  const PILLAR_W = 1.18;
  const xCoords = [-6.3, -3.78, -1.26, 1.26, 3.78, 6.3];
  const zCoords = [-5.3, -3.18, -1.06, 1.06, 3.18, 5.3];

  const pillarCoords: [number, number][] = [];
  for (const x of xCoords) pillarCoords.push([x, zCoords[0]]);
  for (let i = 1; i < zCoords.length; i++) pillarCoords.push([xCoords[0], zCoords[i]]);
  for (let i = 1; i < zCoords.length; i++) pillarCoords.push([xCoords[xCoords.length - 1], zCoords[i]]);

  const tierHeights = [3.1, 6.32, 9.54];

  // Recessed dark mortar core column inside each pillar so gaps between physical stone blocks look deep & solid
  const coreColGeo = trackGeo(new THREE.BoxGeometry(PILLAR_W - 0.12, PILLAR_H - 0.12, PILLAR_W - 0.12));

  const courseCount = 19;
  const courseH = PILLAR_H / courseCount;
  const jointGap = 0.018;

  pillarCoords.forEach(([px, pz]) => {
    const coreMesh = new THREE.Mesh(coreColGeo, mortarCoreMat);
    coreMesh.position.set(px, H_PODIUM + PILLAR_H / 2, pz);
    coreMesh.castShadow = true;
    coreMesh.receiveShadow = true;
    pillarGroup.add(coreMesh);

    for (let c = 0; c < courseCount; c++) {
      const cy = H_PODIUM + (c + 0.5) * courseH;
      const isBaseCourse = c === 0;
      const isCapCourse = c === courseCount - 1;
      const isTierCourse = c === 5 || c === 11 || c === 17;

      if (isBaseCourse || isCapCourse || isTierCourse) {
        // Monolithic wider limestone plinth / stringcourse / capstone block
        const widen = isBaseCourse ? 0.14 : isCapCourse ? 0.1 : 0.06;
        const jx = (rand() - 0.5) * 0.025;
        const jz = (rand() - 0.5) * 0.025;
        solidBlocks.push({
          pos: [px + jx, cy, pz + jz],
          scale: [PILLAR_W + widen, courseH - jointGap * 0.8, PILLAR_W + widen],
          rot: [(rand() - 0.5) * 0.014, (rand() - 0.5) * 0.022, (rand() - 0.5) * 0.014],
          colorHex: pickLimestoneBlockTint(rand, cy),
        });
      } else {
        // Interlocking pair of hand-dressed ashlar blocks alternating orientation every course!
        const splitAlongX = c % 2 === 0;
        const splitFrac = 0.42 + rand() * 0.16;
        const w1 = PILLAR_W * splitFrac;
        const w2 = PILLAR_W * (1.0 - splitFrac);

        if (splitAlongX) {
          const x1 = px - PILLAR_W / 2 + w1 / 2 + (rand() - 0.5) * 0.028;
          const x2 = px + PILLAR_W / 2 - w2 / 2 + (rand() - 0.5) * 0.028;
          const dz1 = (rand() - 0.5) * 0.036;
          const dz2 = (rand() - 0.5) * 0.036;

          solidBlocks.push({
            pos: [x1, cy, pz + dz1],
            scale: [w1 - jointGap, courseH - jointGap, PILLAR_W + (rand() - 0.45) * 0.04],
            rot: [(rand() - 0.5) * 0.018, (rand() - 0.5) * 0.024, (rand() - 0.5) * 0.018],
            colorHex: pickLimestoneBlockTint(rand, cy),
          });
          solidBlocks.push({
            pos: [x2, cy, pz + dz2],
            scale: [w2 - jointGap, courseH - jointGap, PILLAR_W + (rand() - 0.45) * 0.04],
            rot: [(rand() - 0.5) * 0.018, (rand() - 0.5) * 0.024, (rand() - 0.5) * 0.018],
            colorHex: pickLimestoneBlockTint(rand, cy),
          });
        } else {
          const z1 = pz - PILLAR_W / 2 + w1 / 2 + (rand() - 0.5) * 0.028;
          const z2 = pz + PILLAR_W / 2 - w2 / 2 + (rand() - 0.5) * 0.028;
          const dx1 = (rand() - 0.5) * 0.036;
          const dx2 = (rand() - 0.5) * 0.036;

          solidBlocks.push({
            pos: [px + dx1, cy, z1],
            scale: [PILLAR_W + (rand() - 0.45) * 0.04, courseH - jointGap, w1 - jointGap],
            rot: [(rand() - 0.5) * 0.018, (rand() - 0.5) * 0.024, (rand() - 0.5) * 0.018],
            colorHex: pickLimestoneBlockTint(rand, cy),
          });
          solidBlocks.push({
            pos: [px + dx2, cy, z2],
            scale: [PILLAR_W + (rand() - 0.45) * 0.04, courseH - jointGap, w2 - jointGap],
            rot: [(rand() - 0.5) * 0.018, (rand() - 0.5) * 0.024, (rand() - 0.5) * 0.018],
            colorHex: pickLimestoneBlockTint(rand, cy),
          });
        }
      }
    }

    perchPoints.push(new THREE.Vector3(px, H_PODIUM + PILLAR_H + 0.04, pz));
  });

  // Build the two high-efficiency InstancedMeshes for ALL physical 3D stone ashlar blocks!
  // 3 distinct sculpted limestone block variants (dressed, chipped corner, pitted/cracked)
  const blockVariants = [
    trackGeo(createSculptedStoneBlockGeo(0)),
    trackGeo(createSculptedStoneBlockGeo(1)),
    trackGeo(createSculptedStoneBlockGeo(2)),
  ];
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();

  function createInstancedMasonry(
    list: BlockPlacement[],
    mat: THREE.Material,
  ): THREE.Group {
    const grp = new THREE.Group();
    const uvRand = mulberry32(48271);
    const buckets: BlockPlacement[][] = [[], [], []];
    for (let i = 0; i < list.length; i++) {
      const r = uvRand();
      const vIdx = r < 0.56 ? 0 : r < 0.8 ? 1 : 2;
      buckets[vIdx].push(list[i]);
    }

    for (let vIdx = 0; vIdx < 3; vIdx++) {
      const sub = buckets[vIdx];
      if (sub.length === 0) continue;
      const blockGeo = trackGeo(blockVariants[vIdx].clone());
      const uvOffsets = new Float32Array(sub.length * 3);
      for (let i = 0; i < sub.length; i++) {
        uvOffsets[i * 3] = uvRand();
        uvOffsets[i * 3 + 1] = uvRand();
        uvOffsets[i * 3 + 2] = uvRand() * Math.PI * 2;
      }
      blockGeo.setAttribute('aStoneUv', new THREE.InstancedBufferAttribute(uvOffsets, 3));

      const inst = new THREE.InstancedMesh(blockGeo, mat, sub.length);
      inst.castShadow = true;
      inst.receiveShadow = true;

      for (let i = 0; i < sub.length; i++) {
        const b = sub[i];
        // Subtle hand-laid medieval micro-jitter in position & tilt
        const jx = (uvRand() - 0.5) * 0.022;
        const jy = (uvRand() - 0.5) * 0.014;
        const jz = (uvRand() - 0.5) * 0.022;
        const jrot = (uvRand() - 0.5) * 0.024;
        dummy.position.set(b.pos[0] + jx, b.pos[1] + jy, b.pos[2] + jz);
        dummy.rotation.set(b.rot[0] + jrot * 0.5, b.rot[1] + jrot, b.rot[2] + jrot * 0.5);
        dummy.scale.set(b.scale[0], b.scale[1], b.scale[2]);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        cTmp.setHex(b.colorHex);
        inst.setColorAt(i, cTmp);
      }

      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      grp.add(inst);
    }

    return grp;
  }

  // Solid podium & 16 pillars physical 3D stone courses
  podiumGroup.add(createInstancedMasonry(solidBlocks, materials.ashlarStone));

  // Cutaway wall physical 3D stone courses (inherits smooth transparency/fade!)
  const cutawayBlockMat = materials.ashlarStone.clone();
  cutawayBlockMat.transparent = true;
  cutawayBlockMat.opacity = 1.0;
  configureAshlarMaterial(cutawayBlockMat);
  ownedMats.push(cutawayBlockMat);
  cutawayWallGroup.add(createInstancedMasonry(cutawayBlocks, cutawayBlockMat));

  // =========================================================================
  // 5. THREE TIERS OF ROUGH-HEWN OAK CROSSBEAMS, ROPE LASHINGS, CHAINS & LADDERS
  // =========================================================================
  const beamsGroup = new THREE.Group();
  group.add(beamsGroup);

  const linkGeo = trackGeo(new THREE.TorusGeometry(0.055, 0.017, 6, 10));
  syncAoUv1(linkGeo);
  const hookCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.18, 0),
    new THREE.Vector3(0.09, -0.27, 0),
    new THREE.Vector3(0.14, -0.17, 0),
  ]);
  const hookGeo = trackGeo(new THREE.TubeGeometry(hookCurve, 10, 0.02, 6, false));
  syncAoUv1(hookGeo);
  const ropeSegGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 1.0, 6));
  const nooseRingGeo = trackGeo(new THREE.TorusGeometry(0.14, 0.022, 6, 14));
  const lashingRingGeo = trackGeo(new THREE.TorusGeometry(0.22, 0.024, 6, 14));

  // Shared geometries & weathered medieval wool/burlap materials for toggleable historical figures
  const figureClothMats = [0x3c362e, 0x484036, 0x312d28, 0x51493f, 0x3a3734].map((hex) => {
    const mat = new THREE.MeshStandardMaterial({
      color: hex,
      roughness: 0.94,
      metalness: 0.02,
    });
    ownedMats.push(mat);
    return mat;
  });
  // Woven-cloth micro relief shared by all garments (twill diagonal + slub noise)
  const clothCanvas = document.createElement('canvas');
  clothCanvas.width = 128;
  clothCanvas.height = 128;
  const cctx = clothCanvas.getContext('2d')!;
  const clothImg = cctx.createImageData(128, 128);
  const clothRand = mulberry32(5150);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const twill = Math.sin((x + y) * 1.2) * 0.5 + Math.sin((x - y) * 0.45) * 0.25;
      const v = Math.max(0, Math.min(255, 128 + twill * 55 + (clothRand() - 0.5) * 46));
      const i = (y * 128 + x) * 4;
      clothImg.data[i] = clothImg.data[i + 1] = clothImg.data[i + 2] = v;
      clothImg.data[i + 3] = 255;
    }
  }
  cctx.putImageData(clothImg, 0, 0);
  const clothBump = new THREE.CanvasTexture(clothCanvas);
  clothBump.wrapS = clothBump.wrapT = THREE.RepeatWrapping;
  clothBump.repeat.set(3, 3);
  ownedTex.push(clothBump);
  for (const mat of figureClothMats) {
    mat.bumpMap = clothBump;
    mat.bumpScale = 1.6;
  }

  const figureLeatherMat = new THREE.MeshStandardMaterial({
    color: 0x26211c,
    roughness: 0.88,
    metalness: 0.04,
  });
  ownedMats.push(figureLeatherMat);

  const figureSkinMat = new THREE.MeshStandardMaterial({ color: 0x8c8374, roughness: 0.85, metalness: 0.0 });
  const figureHairMat = new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.95, metalness: 0.0 });
  const figureBoneMat = new THREE.MeshStandardMaterial({ color: 0xcdc4ac, roughness: 0.72, metalness: 0.0 });
  ownedMats.push(figureSkinMat, figureHairMat, figureBoneMat);

  const figHeadGeo = trackGeo(new THREE.SphereGeometry(0.115, 8, 7));
  const figHoodGeo = trackGeo(new THREE.ConeGeometry(0.135, 0.24, 7));
  const figHairGeo = trackGeo(new THREE.SphereGeometry(0.122, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.58));
  const figNeckGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.05, 0.14, 6));
  const figShouldersGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.2, 0.26, 8));
  const figTunicGeo = trackGeo(new THREE.CylinderGeometry(0.165, 0.21, 0.72, 8));
  const figArmGeo = trackGeo(new THREE.CylinderGeometry(0.052, 0.042, 0.62, 6));
  const figLegGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.048, 0.66, 6));
  const figBootGeo = trackGeo(new THREE.BoxGeometry(0.09, 0.14, 0.17));
  const figFootGeo = trackGeo(new THREE.BoxGeometry(0.075, 0.06, 0.17));
  const figBeltGeo = trackGeo(new THREE.TorusGeometry(0.175, 0.018, 5, 12));
  const figRagGeo = trackGeo(new THREE.ConeGeometry(0.07, 0.34, 4));
  const figSkullGeo = trackGeo(new THREE.SphereGeometry(0.095, 8, 7));
  const figJawGeo = trackGeo(new THREE.BoxGeometry(0.07, 0.04, 0.08));
  const figBoneGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.014, 0.36, 5));
  const figRibGeo = trackGeo(new THREE.TorusGeometry(0.105, 0.011, 4, 10));
  const figPelvisGeo = trackGeo(new THREE.BoxGeometry(0.2, 0.09, 0.1));

  const hangedFigures: THREE.Group[] = [];
  let figuresVisible = false;
  let rigCounter = 0;

  type FigureVariant = 'hooded' | 'bareheaded' | 'bound' | 'shirt' | 'remains';

  function pickFigureVariant(r: number): FigureVariant {
    if (r < 0.24) return 'hooded';
    if (r < 0.5) return 'bareheaded';
    if (r < 0.66) return 'bound';
    if (r < 0.86) return 'shirt';
    return 'remains';
  }

  /**
   * Builds one hanging victim. Five archetypes (hooded robe, bareheaded tunic, bound with hands
   * behind, barefoot in shirt and breeches, weathered skeletal remains) with seeded variation in
   * stature, head tilt, arm and leg pose so no two figures on the gibbet read the same.
   * The group origin is the knot / hook; the body hangs along -Y.
   */
  function buildHistoricalSilhouette(
    clothMat: THREE.Material,
    seedRand: () => number,
    isChain: boolean,
  ): THREE.Group {
    const fig = new THREE.Group();
    const variant = pickFigureVariant(seedRand());
    const stature = 0.9 + seedRand() * 0.16;
    const width = 0.86 + seedRand() * 0.26;
    const tilt = (seedRand() - 0.5) * (variant === 'remains' ? 1.1 : 0.8);
    const nod = 0.12 + seedRand() * 0.5;

    const put = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      shadow = true,
    ): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = shadow;
      parent.add(m);
      return m;
    };

    // --- Head & neck pivot: head slumps sideways and forward under the noose ---
    const headPivot = new THREE.Group();
    headPivot.position.set(0, -0.22, 0.02);
    headPivot.rotation.set(nod, 0, tilt);
    fig.add(headPivot);

    if (variant === 'remains') {
      put(headPivot, figSkullGeo, figureBoneMat, 0, 0.1, 0.01);
      const jaw = put(headPivot, figJawGeo, figureBoneMat, 0, 0.0, 0.035);
      jaw.rotation.x = 0.3 + seedRand() * 0.35; // jaw hanging open
    } else {
      put(headPivot, figNeckGeo, figureSkinMat, 0, 0.03, 0, false);
      const headMat = variant === 'hooded' ? clothMat : figureSkinMat;
      const head = put(headPivot, figHeadGeo, headMat, 0, 0.13, 0.015);
      head.scale.set(0.92, 1.05, 0.96);
      if (variant === 'hooded') {
        const hood = put(headPivot, figHoodGeo, clothMat, 0, 0.19, -0.02, false);
        hood.rotation.x = 0.22;
      } else {
        const hair = put(headPivot, figHairGeo, figureHairMat, 0, 0.145, -0.005, false);
        hair.rotation.x = -0.15;
        hair.scale.setScalar(0.96 + seedRand() * 0.12);
      }
    }

    // --- Torso ---
    const tunicLen = variant === 'shirt' ? 0.78 : 0.82 + seedRand() * 0.3;
    if (variant === 'remains') {
      // Spine, rib cage and pelvis with a few rags still clinging to the shoulders
      put(fig, figBoneGeo, figureBoneMat, 0, -0.55, 0).scale.set(1, 1.3, 1);
      for (let r = 0; r < 5; r++) {
        const rib = put(fig, figRibGeo, figureBoneMat, 0, -0.34 - r * 0.075, 0.0);
        rib.rotation.x = Math.PI / 2;
        rib.scale.set(1 - r * 0.08, 0.75, 1);
      }
      put(fig, figPelvisGeo, figureBoneMat, 0, -0.98, 0);
      for (const side of [-1, 1]) {
        const rag = put(fig, figRagGeo, clothMat, side * 0.1, -0.42, 0.02, false);
        rag.rotation.set(0.1, 0, side * (0.2 + seedRand() * 0.3));
        rag.scale.set(1, 0.6 + seedRand() * 0.9, 1);
      }
    } else {
      const shoulders = put(fig, figShouldersGeo, clothMat, 0, -0.32, 0);
      shoulders.scale.set(1.18 * width, 1.0, 0.72);
      const tunic = put(fig, figTunicGeo, clothMat, 0, -0.42 - 0.36 * tunicLen, 0);
      tunic.scale.set(1.06 * width, tunicLen, 0.74);
      if (variant === 'bareheaded' || variant === 'bound') {
        const belt = put(
          fig,
          figBeltGeo,
          variant === 'bound' ? materials.hempRope : figureLeatherMat,
          0,
          -0.78 - seedRand() * 0.06,
          0,
          false,
        );
        belt.rotation.x = Math.PI / 2;
        belt.scale.set(1.0 * width, 0.72, 1);
      }
      if (isChain) {
        const band = put(fig, figBeltGeo, materials.wroughtIron, 0, -0.45, 0, false);
        band.rotation.x = Math.PI / 2;
        band.scale.set(1.04 * width, 0.8, 1.4);
      }
    }

    // --- Arms ---
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.21 * width, -0.36, 0.0);
      fig.add(pivot);
      let spread = 0.05 + seedRand() * 0.15;
      let fwd = (seedRand() - 0.4) * 0.45;
      if (variant === 'bound') {
        spread = 0.02;
        fwd = 0.55; // wrists tied behind the back
        pivot.position.z = -0.03;
      } else if (variant === 'shirt' && seedRand() > 0.5) {
        spread = 0.5 + seedRand() * 0.3; // one arm flung out by the drop
      }
      pivot.rotation.set(fwd, 0, side * spread);
      if (variant === 'remains') {
        const upper = put(pivot, figBoneGeo, figureBoneMat, 0, -0.17, 0);
        upper.scale.set(1, 0.9, 1);
        const lower = put(pivot, figBoneGeo, figureBoneMat, 0, -0.5, 0.04);
        lower.rotation.x = 0.35 * (seedRand() - 0.2);
      } else {
        const sleeve = variant === 'shirt' ? figureSkinMat : clothMat;
        put(pivot, figArmGeo, variant === 'shirt' ? clothMat : sleeve, 0, -0.31, 0);
      }
    }

    // --- Legs & feet (toes point downwards, dead weight) ---
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.085 * width, -0.96 - (tunicLen - 1) * 0.2, 0);
      pivot.rotation.set((seedRand() - 0.5) * 0.25, 0, side * (0.02 + seedRand() * 0.1));
      fig.add(pivot);

      if (variant === 'remains') {
        put(pivot, figBoneGeo, figureBoneMat, 0, -0.18, 0).scale.set(1, 1.1, 1);
        put(pivot, figBoneGeo, figureBoneMat, 0, -0.52, 0.01).scale.set(1, 0.95, 1);
        continue;
      }
      const barefoot = variant === 'shirt' || variant === 'bound';
      const legMat = variant === 'shirt' ? figureSkinMat : variant === 'bound' ? clothMat : figureLeatherMat;
      put(pivot, figLegGeo, legMat, 0, -0.33, 0);
      if (barefoot) {
        const foot = put(pivot, figFootGeo, figureSkinMat, 0, -0.7, 0.04);
        foot.rotation.x = 0.9 + seedRand() * 0.3;
      } else {
        const boot = put(pivot, figBootGeo, figureLeatherMat, 0.005, -0.7, 0.04);
        boot.rotation.x = 0.3 + seedRand() * 0.35;
      }
    }

    fig.scale.set(stature * (0.96 + seedRand() * 0.08), stature, stature);
    fig.rotation.y = (seedRand() - 0.5) * 1.8;
    fig.visible = figuresVisible;
    // Collapse the ~15 parts per figure; the group stays intact so it can still be toggled
    ownedGeos.push(...mergeStaticByMaterial(fig));
    fig.userData.noMerge = true;
    return fig;
  }

  function addHangingRig(
    wx: number,
    wy: number,
    wz: number,
    isChain: boolean,
    length: number,
    axisZ: boolean,
  ) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, wy, wz);

    // Select roughly every second rig (about 18–20 across all 3 tiers) to carry a toggleable silhouette
    const idx = rigCounter++;
    const carriesFigure = idx % 2 === 1 && hangedFigures.length < 20;
    const effectiveLen = carriesFigure ? Math.min(length, 0.48 + rand() * 0.22) : length;

    // Multi-turn coiled hemp rope lashing or forged iron band wrapped around the oak beam
    if (isChain) {
      const collar = new THREE.Mesh(
        trackGeo(createMetricBox(axisZ ? 0.42 : 0.14, 0.42, axisZ ? 0.14 : 0.42, 0.6, 0.6)),
        materials.wroughtIron,
      );
      collar.position.y = 0.12;
      pivot.add(collar);
    } else {
      for (const offset of [-0.045, 0, 0.045]) {
        const coil = new THREE.Mesh(lashingRingGeo, materials.hempRope);
        coil.position.set(axisZ ? 0 : offset, 0.12, axisZ ? offset : 0);
        if (!axisZ) coil.rotation.y = Math.PI / 2;
        pivot.add(coil);
      }
    }

    let bottomY = -0.14 - effectiveLen;
    if (isChain) {
      const links = Math.max(5, Math.floor(effectiveLen / 0.1));
      for (let i = 0; i < links; i++) {
        const link = new THREE.Mesh(linkGeo, materials.wroughtIron);
        link.position.y = -0.14 - i * 0.095;
        link.rotation.y = (i % 2) * (Math.PI / 2);
        pivot.add(link);
      }
      const hook = new THREE.Mesh(hookGeo, materials.wroughtIron);
      hook.position.y = -0.14 - links * 0.095;
      pivot.add(hook);
      bottomY = hook.position.y - 0.14;
    } else {
      const rope = new THREE.Mesh(ropeSegGeo, materials.hempRope);
      rope.scale.y = effectiveLen;
      rope.position.y = -0.12 - effectiveLen / 2;
      pivot.add(rope);

      const loop = new THREE.Mesh(nooseRingGeo, materials.hempRope);
      loop.position.y = -0.16 - effectiveLen - 0.1;
      loop.rotation.y = rand() * Math.PI;
      pivot.add(loop);
      bottomY = loop.position.y - 0.04;
    }

    if (carriesFigure) {
      const clothMat = figureClothMats[hangedFigures.length % figureClothMats.length];
      const fig = buildHistoricalSilhouette(clothMat, rand, isChain);
      fig.position.y = bottomY;
      pivot.add(fig);
      hangedFigures.push(fig);
    }

    // Chain links, collars, rope coils: one mesh per material while the pivot keeps swaying
    ownedGeos.push(...mergeStaticByMaterial(pivot));
    pivot.userData.noMerge = true;
    beamsGroup.add(pivot);
    swayingChains.push({
      pivot,
      phase: rand() * Math.PI * 2,
      freq: 0.85 + rand() * 0.55,
      amp: 0.045 + rand() * 0.04,
      axisZ,
      hasFigure: carriesFigure,
      figure: carriesFigure ? hangedFigures[hangedFigures.length - 1] : undefined,
      figYaw: carriesFigure ? hangedFigures[hangedFigures.length - 1].rotation.y : 0,
    });
  }

  function buildBaySpan(p1: [number, number], p2: [number, number], bayIndex: number) {
    const dx = p2[0] - p1[0];
    const dz = p2[1] - p1[1];
    const spanLen = Math.hypot(dx, dz);
    const clearSpan = spanLen - PILLAR_W;
    const midX = (p1[0] + p2[0]) / 2;
    const midZ = (p1[1] + p2[1]) / 2;
    const alongX = Math.abs(dx) > Math.abs(dz);

    for (let t = 0; t < tierHeights.length; t++) {
      const by = H_PODIUM + tierHeights[t];

      // Heavy medieval rough-hewn oak crossbeam with subtle gravity sag
      const beamW = alongX ? spanLen : 0.38;
      const beamH = 0.38;
      const beamD = alongX ? 0.38 : spanLen;
      const beam = new THREE.Mesh(
        trackGeo(createWeatheredBeamGeo(beamW, beamH, beamD, alongX)),
        materials.agedOak,
      );
      beam.position.set(midX, by, midZ);
      beam.castShadow = true;
      beam.receiveShadow = true;
      beamsGroup.add(beam);

      // Forged wrought-iron mortise collars & carved stone corbel brackets under beam ends
      const collarW = alongX ? 0.09 : beamW + 0.045;
      const collarH = beamH + 0.045;
      const collarD = alongX ? beamD + 0.045 : 0.09;
      const collarGeo = trackGeo(new THREE.BoxGeometry(collarW, collarH, collarD));
      const corbelGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.24, 0.32));
      for (const endSign of [-1, 1]) {
        const collar = new THREE.Mesh(collarGeo, materials.wroughtIron);
        const cOff = endSign * (clearSpan / 2 - 0.06);
        collar.position.set(
          midX + (alongX ? cOff : 0),
          by,
          midZ + (alongX ? 0 : cOff),
        );
        collar.castShadow = true;
        beamsGroup.add(collar);

        const corbel = new THREE.Mesh(corbelGeo, materials.corniceStone);
        const kOff = endSign * (clearSpan / 2 - 0.04);
        corbel.position.set(
          midX + (alongX ? kOff : 0),
          by - 0.28,
          midZ + (alongX ? 0 : kOff),
        );
        corbel.castShadow = true;
        beamsGroup.add(corbel);
      }

      // Historically accurate per Viollet-le-Duc: horizontal oak crossbeams mortised
      // directly into the stone pillars, with 1 centered chain/rope suspended from an iron band.
      const rigCount = rand() > 0.14 ? 1 : 0;
      for (let r = 0; r < rigCount; r++) {
        const frac = 0;
        const centerBand = new THREE.Mesh(collarGeo, materials.wroughtIron);
        centerBand.position.set(midX, by - 0.03, midZ);
        beamsGroup.add(centerBand);
        const rx = midX + (alongX ? frac * clearSpan : 0);
        const rz = midZ + (alongX ? 0 : frac * clearSpan);
        const isChain = (bayIndex + t + r) % 2 === 0;
        const len = 0.95 + rand() * 0.55;
        addHangingRig(rx, by - 0.16, rz, isChain, len, !alongX);
      }

      // Perch points across all 3 beam tiers (slightly off-center so ravens sit clear of the iron collar)
      if ((bayIndex + t) % 2 === 0) {
        const pOff = (t % 2 === 0 ? 1 : -1) * 0.42;
        perchPoints.push(
          new THREE.Vector3(
            midX + (alongX ? pOff : 0),
            by + 0.17,
            midZ + (alongX ? 0 : pOff),
          ),
        );
      }
    }
  }

  for (let i = 0; i < xCoords.length - 1; i++) {
    buildBaySpan([xCoords[i], zCoords[0]], [xCoords[i + 1], zCoords[0]], i);
  }
  for (let i = 0; i < zCoords.length - 1; i++) {
    buildBaySpan([xCoords[0], zCoords[i]], [xCoords[0], zCoords[i + 1]], 10 + i);
  }
  for (let i = 0; i < zCoords.length - 1; i++) {
    buildBaySpan([xCoords[xCoords.length - 1], zCoords[i]], [xCoords[xCoords.length - 1], zCoords[i + 1]], 20 + i);
  }

  function addWoodenLadder(
    basePos: [number, number, number],
    height: number,
    tiltX: number,
    tiltZ: number,
    rotY: number,
  ) {
    const ladder = new THREE.Group();
    const width = 0.58;
    const railGeo = trackGeo(createMetricBox(0.08, height, 0.1, OAK_TILE_V, OAK_TILE_U));
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, materials.agedOak);
      rail.position.set(side * (width / 2), height / 2, 0);
      rail.castShadow = true;
      ladder.add(rail);
    }
    const rungCount = Math.floor(height / 0.38);
    const rungGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.026, width, 6));
    rungGeo.rotateZ(Math.PI / 2);
    syncAoUv1(rungGeo);
    for (let i = 1; i < rungCount; i++) {
      const rung = new THREE.Mesh(rungGeo, materials.agedOak);
      rung.position.y = i * 0.38;
      ladder.add(rung);
    }
    ladder.position.set(basePos[0], basePos[1], basePos[2]);
    // ZYX order: yaw first (align the ladder plane with the wall), then lean in world space
    ladder.rotation.set(tiltX, rotY, tiltZ, 'ZYX');
    beamsGroup.add(ladder);
  }

  // Ladders kept strictly to the three beamed sides of the colonnade, each foot resting on the
  // podium deck and the top rails landing against a real oak beam (tier 2 = +6.25 m, tier 3 = +9.40 m).
  // Back row (z = -5.3): tiltX < 0 leans the ladder toward -Z.
  addWoodenLadder([-2.52, H_PODIUM, -3.3], 9.6, -0.21, 0, 0);
  addWoodenLadder([2.52, H_PODIUM, -3.97], 6.4, -0.21, 0, 0);
  // Right row (x = +6.3): rotY = π/2, negative tiltZ leans the ladder toward +X.
  addWoodenLadder([4.3, H_PODIUM, 2.12], 9.6, 0, -0.21, Math.PI / 2);
  // Left row (x = -6.3): positive tiltZ leans the ladder toward -X.
  addWoodenLadder([-4.97, H_PODIUM, 0.0], 6.4, 0, 0.21, Math.PI / 2);

  // Static crossbeams, corbels, bands, ladders: merge per material (sway pivots and figures are
  // flagged noMerge and stay separate objects)
  ownedGeos.push(...mergeStaticByMaterial(beamsGroup));

  // =========================================================================
  // 6. WROUGHT-IRON WALL TORCHES
  // =========================================================================
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa63d });
  ownedMats.push(flameMat);

  const torchCoords: [number, number, number][] = [
    [-3.05, 2.75, D / 2 + 0.18],
    [3.05, 2.75, D / 2 + 0.18],
    [-W / 2 - 0.32, 2.45, archCenterZ + 3.1],
  ];

  for (const [tx, ty, tz] of torchCoords) {
    const sconceGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.025, 0.52, 6));
    syncAoUv1(sconceGeo);
    const sconce = new THREE.Mesh(sconceGeo, materials.wroughtIron);
    sconce.position.set(tx, ty, tz);
    sconce.rotation.x = tz > 0 ? 0.25 : 0;
    sconce.rotation.z = tx < -6 ? 0.25 : 0;
    group.add(sconce);

    const flame = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.085, 0.28, 7)), flameMat);
    flame.position.set(tx, ty + 0.32, tz + (tz > 0 ? 0.06 : 0));
    flame.visible = false;
    group.add(flame);
    torchFlames.push(flame);

    // Softer warm white than the flame itself: Neutral tone mapping keeps saturation, so a deep
    // orange light turned the whole tower brick-red at night
    const light = new THREE.PointLight(0xffc08a, 0, 18, 1.7);
    light.position.set(tx, ty + 0.45, tz + (tz > 0 ? 0.35 : -0.35));
    group.add(light);
    torchLights.push(light);
  }

  let cutawayCurrent = 0;

  return {
    group,
    swayingChains,
    cutawayWallGroup,
    cutawayBlockMaterial: cutawayBlockMat,
    torchLights,
    torchFlames,
    setTorchesActive: (active: boolean) => {
      // Hiding a light removes it from three.js's light list, so all materials are compiled
      // without the 3 torch point lights entirely (big fragment-shader saving in daytime).
      for (let i = 0; i < torchLights.length; i++) {
        torchLights[i].visible = active;
      }
    },
    perchPoints,
    setVaultLightActive: (active: boolean) => {
      vaultFillLight.visible = active;
    },
    setFiguresVisible: (visible: boolean) => {
      figuresVisible = visible;
      for (let i = 0; i < hangedFigures.length; i++) {
        hangedFigures[i].visible = visible;
      }
    },
    update: (
      elapsed: number,
      delta: number,
      windStrength: number,
      cutawayTarget: number,
      torchBaseIntensity: number,
    ) => {
      cutawayCurrent = THREE.MathUtils.damp(cutawayCurrent, cutawayTarget, 5.5, delta);
      const wallOpacity = THREE.MathUtils.lerp(1.0, 0.06, cutawayCurrent);
      materials.podiumCutawayStone.opacity = wallOpacity;
      materials.podiumCutawayStone.depthWrite = cutawayCurrent < 0.25;
      cutawayBlockMat.opacity = wallOpacity;
      cutawayBlockMat.depthWrite = cutawayCurrent < 0.25;
      cutawayWallGroup.position.y = -cutawayCurrent * 0.45;
      cutawayWallGroup.visible = cutawayCurrent < 0.96;

      const windFactor = 0.22 + windStrength * 1.45;
      for (let i = 0; i < swayingChains.length; i++) {
        const c = swayingChains[i];
        const weighted = figuresVisible && c.hasFigure;
        const freq = weighted ? c.freq * 0.52 : c.freq;
        const amp = weighted ? c.amp * 0.58 : c.amp;
        const primary = Math.sin(elapsed * freq + c.phase) * amp * windFactor;
        const gust = Math.sin(elapsed * (freq * 0.43) + c.phase * 1.7) * amp * 0.55 * windFactor;
        const angle = primary + gust;
        if (c.figure) {
          // Slow rope twist: the body winds up and unwinds with the gusts
          c.figure.rotation.y = (c.figYaw ?? 0) + Math.sin(elapsed * freq * 0.37 + c.phase * 2.1) * (0.25 + windFactor * 0.55);
        }
        if (c.axisZ) {
          c.pivot.rotation.z = angle;
          c.pivot.rotation.x = gust * 0.4;
        } else {
          c.pivot.rotation.x = angle;
          c.pivot.rotation.z = gust * 0.4;
        }
      }

      const showTorches = torchBaseIntensity > 0.05;
      for (let i = 0; i < torchLights.length; i++) {
        torchFlames[i].visible = showTorches;
        if (showTorches) {
          const flicker =
            1.0 +
            Math.sin(elapsed * 9.5 + i * 2.1) * 0.14 +
            Math.cos(elapsed * 16.3 + i * 4.7) * 0.08;
          torchLights[i].intensity = torchBaseIntensity * flicker;
          torchFlames[i].scale.set(
            0.92 + (flicker - 1) * 0.6,
            0.95 + (flicker - 1) * 1.4,
            0.92 + (flicker - 1) * 0.6,
          );
        } else {
          torchLights[i].intensity = 0;
        }
      }
    },
    dispose: () => {
      ownedGeos.forEach((g) => g.dispose());
      ownedMats.forEach((m) => m.dispose());
      ownedTex.forEach((t) => t.dispose());
    },
  };
}
