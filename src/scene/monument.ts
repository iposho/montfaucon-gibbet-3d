import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { configureAshlarMaterial, type MaterialLibrary } from './textures';

export interface SwayingChainRef {
  pivot: THREE.Object3D;
  phase: number;
  freq: number;
  amp: number;
  axisZ: boolean;
  hasFigure?: boolean;
}

export interface MonumentBuildResult {
  group: THREE.Group;
  swayingChains: SwayingChainRef[];
  cutawayWallGroup: THREE.Group;
  cutawayBlockMaterial: THREE.MeshStandardMaterial;
  torchLights: THREE.PointLight[];
  torchFlames: THREE.Mesh[];
  perchPoints: THREE.Vector3[];
  setFiguresVisible: (visible: boolean) => void;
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

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.16, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(8, 8, 6, 0.72)');
  grad.addColorStop(0.65, 'rgba(10, 10, 8, 0.36)');
  grad.addColorStop(1, 'rgba(10, 10, 8, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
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

  // Core dimensions (meters) — aligned with Viollet-le-Duc / Sauval (~14×12m base, ~4.6m podium, ~9.8m piers)
  const W = 14.4;
  const D = 12.4;
  const H_PODIUM = 4.6;
  const BASE_DEPTH = 1.4;

  const PODIUM_TILE_U = 5.4;
  const PODIUM_TILE_V = H_PODIUM;
  const CORNICE_TILE = 2.4;
  const OAK_TILE_U = 2.6;
  const OAK_TILE_V = 0.8;

  // Dark recessed mortar core material (sits slightly recessed behind physical 3D stone blocks!)
  const mortarCoreMat = new THREE.MeshStandardMaterial({
    color: 0x59534a,
    roughness: 0.98,
    metalness: 0.0,
  });
  ownedMats.push(mortarCoreMat);

  // Subtle ground contact ambient occlusion plane under podium perimeter
  const contactTex = createContactShadowTexture();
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
  const contactPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(W + 6.4, D + 6.4)), contactMat);
  contactPlane.rotation.x = -Math.PI / 2;
  contactPlane.position.set(0, 0.03, 0.3);
  group.add(contactPlane);

  // =========================================================================
  // 1. MASSIVE STONE MASONRY PODIUM (recessed core + physical 3D ashlar blocks)
  // =========================================================================
  const podiumGroup = new THREE.Group();
  group.add(podiumGroup);

  const foundation = new THREE.Mesh(
    trackGeo(createMetricBox(W + 0.9, BASE_DEPTH + 0.55, D + 0.9, PODIUM_TILE_U, PODIUM_TILE_V)),
    materials.podiumStone,
  );
  foundation.position.set(0, -BASE_DEPTH / 2 + 0.15, 0);
  foundation.receiveShadow = true;
  foundation.castShadow = true;
  podiumGroup.add(foundation);

  const wallT = 1.35;
  const stairHalfW = 1.65;
  const frontSideW = W / 2 - stairHalfW;

  // Slightly recessed inner backing walls (so physical 3D stone courses cast real micro-shadows
  // into real recessed dark mortar seams with zero light leaks!)
  const coreInset = 0.06;
  const backWall = new THREE.Mesh(
    trackGeo(createMetricBox(W - coreInset * 2, H_PODIUM, wallT, PODIUM_TILE_U, PODIUM_TILE_V)),
    mortarCoreMat,
  );
  backWall.position.set(0, H_PODIUM / 2, -D / 2 + wallT / 2 + coreInset);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  podiumGroup.add(backWall);

  const rightWall = new THREE.Mesh(
    trackGeo(createMetricBox(wallT, H_PODIUM, D - wallT * 2 + 0.1, PODIUM_TILE_U, PODIUM_TILE_V)),
    mortarCoreMat,
  );
  rightWall.position.set(W / 2 - wallT / 2 - coreInset, H_PODIUM / 2, 0);
  rightWall.castShadow = true;
  rightWall.receiveShadow = true;
  podiumGroup.add(rightWall);

  const frontWallLeft = new THREE.Mesh(
    trackGeo(createMetricBox(frontSideW - coreInset, H_PODIUM, wallT, PODIUM_TILE_U, PODIUM_TILE_V)),
    mortarCoreMat,
  );
  frontWallLeft.position.set(-W / 2 + frontSideW / 2 + coreInset * 0.5, H_PODIUM / 2, D / 2 - wallT / 2 - coreInset);
  frontWallLeft.castShadow = true;
  frontWallLeft.receiveShadow = true;
  podiumGroup.add(frontWallLeft);

  const frontWallRight = new THREE.Mesh(
    trackGeo(createMetricBox(frontSideW - coreInset, H_PODIUM, wallT, PODIUM_TILE_U, PODIUM_TILE_V)),
    mortarCoreMat,
  );
  frontWallRight.position.set(W / 2 - frontSideW / 2 - coreInset * 0.5, H_PODIUM / 2, D / 2 - wallT / 2 - coreInset);
  frontWallRight.castShadow = true;
  frontWallRight.receiveShadow = true;
  podiumGroup.add(frontWallRight);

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
      skipCheck?: (along: number, y: number) => boolean;
    },
  ) {
    const span = opts.end - opts.start;
    const rowH = (opts.yEnd - opts.yStart) / opts.rows;
    const mortarGap = 0.018;

    for (let r = 0; r < opts.rows; r++) {
      const yCenter = opts.yStart + (r + 0.5) * rowH;
      const isPlinth = yCenter < 0.85;
      const avgBlockLen = isPlinth ? 1.15 : 0.86;
      const stagger = (r % 2) * (avgBlockLen * 0.48);

      let cursor = opts.start - stagger;
      while (cursor < opts.end - 0.05) {
        const rawLen = avgBlockLen * (0.72 + rand() * 0.54);
        const segStart = Math.max(opts.start, cursor);
        const segEnd = Math.min(opts.end, cursor + rawLen);
        cursor += rawLen;

        const len = segEnd - segStart;
        if (len < 0.24) continue;

        const mid = (segStart + segEnd) * 0.5;
        if (opts.skipCheck && opts.skipCheck(mid, yCenter)) continue;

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

  const archCenterZ = -0.4;
  const archR = 1.32;
  const archSpringY = 1.35;

  // Populate Back (-Z) podium facade: 2 plinth courses + 9 main courses
  addWallAshlarCourses(solidBlocks, {
    axis: 'x',
    start: -W / 2 - 0.08,
    end: W / 2 + 0.08,
    fixedCoord: -D / 2,
    normalSign: -1,
    yStart: 0.0,
    yEnd: 0.82,
    rows: 2,
    thickness: 0.36,
  });
  addWallAshlarCourses(solidBlocks, {
    axis: 'x',
    start: -W / 2 - 0.04,
    end: W / 2 + 0.04,
    fixedCoord: -D / 2,
    normalSign: -1,
    yStart: 0.82,
    yEnd: H_PODIUM - 0.24,
    rows: 8,
    thickness: 0.32,
  });

  // Populate Right (+X) podium facade
  addWallAshlarCourses(solidBlocks, {
    axis: 'z',
    start: -D / 2 - 0.08,
    end: D / 2 + 0.08,
    fixedCoord: W / 2,
    normalSign: 1,
    yStart: 0.0,
    yEnd: 0.82,
    rows: 2,
    thickness: 0.36,
  });
  addWallAshlarCourses(solidBlocks, {
    axis: 'z',
    start: -D / 2 - 0.04,
    end: D / 2 + 0.04,
    fixedCoord: W / 2,
    normalSign: 1,
    yStart: 0.82,
    yEnd: H_PODIUM - 0.24,
    rows: 8,
    thickness: 0.32,
  });

  // Populate Front (+Z) split podium facades (left and right of staircase)
  for (const [xs, xe] of [
    [-W / 2 - 0.06, -stairHalfW],
    [stairHalfW, W / 2 + 0.06],
  ]) {
    addWallAshlarCourses(solidBlocks, {
      axis: 'x',
      start: xs,
      end: xe,
      fixedCoord: D / 2,
      normalSign: 1,
      yStart: 0.0,
      yEnd: 0.82,
      rows: 2,
      thickness: 0.36,
    });
    addWallAshlarCourses(solidBlocks, {
      axis: 'x',
      start: xs,
      end: xe,
      fixedCoord: D / 2,
      normalSign: 1,
      yStart: 0.82,
      yEnd: H_PODIUM - 0.24,
      rows: 8,
      thickness: 0.32,
    });
  }

  // Heavy overhanging weathered cornice coping slabs ringing the top of the podium (y = 4.48..4.76)
  const corniceY = H_PODIUM - 0.06;
  const corniceThickness = 0.28;
  // Back cornice blocks
  for (let x = -W / 2 - 0.15; x < W / 2 + 0.15; x += 1.05) {
    solidBlocks.push({
      pos: [x + 0.5, corniceY, -D / 2 - 0.08],
      scale: [1.02, corniceThickness, 0.72],
      rot: [(rand() - 0.5) * 0.015, (rand() - 0.5) * 0.012, (rand() - 0.5) * 0.012],
      colorHex: pickLimestoneBlockTint(rand, corniceY),
    });
  }
  // Right & Left cornice blocks
  for (const side of [-1, 1]) {
    for (let z = -D / 2 - 0.12; z < D / 2 + 0.12; z += 1.02) {
      const target = side === -1 ? cutawayBlocks : solidBlocks;
      target.push({
        pos: [side * (W / 2 + 0.08), corniceY, z + 0.48],
        scale: [0.72, corniceThickness, 0.99],
        rot: [(rand() - 0.5) * 0.015, (rand() - 0.5) * 0.012, (rand() - 0.5) * 0.012],
        colorHex: pickLimestoneBlockTint(rand, corniceY),
      });
    }
  }
  // Front cornice blocks
  for (const [xs, xe] of [
    [-W / 2 - 0.12, -stairHalfW - 0.15],
    [stairHalfW + 0.15, W / 2 + 0.12],
  ]) {
    for (let x = xs; x < xe; x += 1.02) {
      const w = Math.min(1.0, xe - x);
      if (w < 0.25) continue;
      solidBlocks.push({
        pos: [x + w * 0.5, corniceY, D / 2 + 0.08],
        scale: [w - 0.02, corniceThickness, 0.72],
        rot: [(rand() - 0.5) * 0.015, (rand() - 0.5) * 0.012, (rand() - 0.5) * 0.012],
        colorHex: pickLimestoneBlockTint(rand, corniceY),
      });
    }
  }

  // Left (-X) wall with arched charnel cellar opening (supports smooth cutaway reveal)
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
  const archHole = new THREE.Path();
  archHole.moveTo(shapeArchX - archR, 0);
  archHole.lineTo(shapeArchX - archR, archSpringY);
  archHole.absarc(shapeArchX, archSpringY, archR, Math.PI, 0, true);
  archHole.lineTo(shapeArchX + archR, 0);
  archHole.closePath();
  leftWallShape.holes.push(archHole);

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

  // Physical 3D ashlar blocks wrapping the Left (-X) wall tightly around the arched cellar portal
  const skipLeftOpenings = (z: number, y: number): boolean => {
    const dz = z - archCenterZ;
    // Skip blocks overlapping the semicircular arch opening
    if (Math.abs(dz) < archR + 0.24 && y < archSpringY + 0.08) return true;
    if (y >= archSpringY && Math.hypot(dz, y - archSpringY) < archR + 0.22) return true;
    return false;
  };
  addWallAshlarCourses(cutawayBlocks, {
    axis: 'z',
    start: -D / 2 - 0.08,
    end: D / 2 + 0.08,
    fixedCoord: -W / 2,
    normalSign: -1,
    yStart: 0.0,
    yEnd: 0.82,
    rows: 2,
    thickness: 0.36,
    skipCheck: skipLeftOpenings,
  });
  addWallAshlarCourses(cutawayBlocks, {
    axis: 'z',
    start: -D / 2 - 0.04,
    end: D / 2 + 0.04,
    fixedCoord: -W / 2,
    normalSign: -1,
    yStart: 0.82,
    yEnd: H_PODIUM - 0.24,
    rows: 8,
    thickness: 0.32,
    skipCheck: skipLeftOpenings,
  });

  // Carved radial stone voussoirs framing the cellar arch
  const voussoirCount = 13;
  for (let v = 0; v < voussoirCount; v++) {
    const a = Math.PI - ((v + 0.5) / voussoirCount) * Math.PI;
    const isKey = v === 6;
    const rOff = isKey ? archR + 0.23 : archR + 0.19;
    const vx = -W / 2 - (isKey ? 0.08 : 0.04);
    const vy = archSpringY + Math.sin(a) * rOff;
    const vz = archCenterZ + Math.cos(a) * rOff;
    cutawayBlocks.push({
      pos: [vx, vy, vz],
      scale: isKey ? [0.42, 0.48, 0.44] : [0.38, 0.42, 0.4],
      rot: [-a + Math.PI / 2, 0, 0],
      colorHex: pickLimestoneBlockTint(rand, vy),
    });
  }

  // Wrought-iron barred cellar grate recessed inside the left arch
  const grateGroup = new THREE.Group();
  const barGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 2.7, 6));
  syncAoUv1(barGeo);
  for (let b = -5; b <= 5; b++) {
    const bz = archCenterZ + b * 0.22;
    const dz = bz - archCenterZ;
    const maxH = archSpringY + Math.sqrt(Math.max(0.04, archR * archR - dz * dz));
    const bar = new THREE.Mesh(barGeo, materials.wroughtIron);
    bar.scale.y = maxH / 2.7;
    bar.position.set(-W / 2 + 0.35, maxH / 2, bz);
    bar.castShadow = true;
    grateGroup.add(bar);
  }
  for (const cy of [0.55, 1.35, 2.05]) {
    const halfSpan = cy > archSpringY ? Math.sqrt(Math.max(0.1, archR * archR - (cy - archSpringY) ** 2)) : archR;
    const hBar = new THREE.Mesh(
      trackGeo(createMetricBox(0.06, 0.07, halfSpan * 2, 1.2, 1.2)),
      materials.wroughtIron,
    );
    hBar.position.set(-W / 2 + 0.35, cy, archCenterZ);
    grateGroup.add(hBar);
  }
  cutawayWallGroup.add(grateGroup);

  // Upper flagged stone courtyard deck (3-piece slab leaving the entrance stairwell opening clear)
  const deckW = W - 0.25;
  const deckD = D - 0.25;
  const stairOpenHalfW = 1.56;
  const stairOpenEndZ = 2.15;
  const deckBackD = stairOpenEndZ + deckD / 2;
  const deckSideW = deckW / 2 - stairOpenHalfW;
  const deckSideD = deckD / 2 - stairOpenEndZ;

  const deckBack = new THREE.Mesh(
    trackGeo(createMetricBox(deckW, 0.36, deckBackD, 4.2, 4.2)),
    materials.courtyardStone,
  );
  deckBack.position.set(0, H_PODIUM - 0.16, -deckD / 2 + deckBackD / 2);
  deckBack.receiveShadow = true;
  podiumGroup.add(deckBack);

  for (const side of [-1, 1]) {
    const deckSide = new THREE.Mesh(
      trackGeo(createMetricBox(deckSideW, 0.36, deckSideD, 4.2, 4.2)),
      materials.courtyardStone,
    );
    deckSide.position.set(
      side * (stairOpenHalfW + deckSideW / 2),
      H_PODIUM - 0.16,
      stairOpenEndZ + deckSideD / 2,
    );
    deckSide.receiveShadow = true;
    podiumGroup.add(deckSide);
  }

  // Uneven 14th-century hand-laid limestone flagstones across the upper courtyard (1 InstancedMesh)
  const flagCoords: [number, number][] = [];
  for (let fx = -4.6; fx <= 4.6; fx += 1.42) {
    for (let fz = -4.0; fz <= 4.0; fz += 1.28) {
      // Leave clear around central hatch C (0, -0.4) and entrance stair opening (+Z)
      if (Math.abs(fx) < 1.15 && Math.abs(fz + 0.4) < 1.15) continue;
      if (fz > 1.8 && Math.abs(fx) < 1.95) continue;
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
    fDummy.position.set(fx + jx, H_PODIUM + 0.012 + (rand() - 0.5) * 0.016, fz + jz);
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

  // Subtle flattened moss & ivy attached to cutawayWallGroup (fades cleanly in Cutaway mode — never floats!)
  const ivyMat = new THREE.MeshStandardMaterial({
    color: 0x455233,
    roughness: 0.95,
    metalness: 0.0,
  });
  ownedMats.push(ivyMat);
  const ivyGeo = trackGeo(new THREE.DodecahedronGeometry(0.11, 0));
  const ivySpots: [number, number, number, number][] = [];
  // Soft moss clusters clinging flush along damp NW podium corner (-W/2)
  for (let i = 0; i < 32; i++) {
    const t = rand();
    const iy = 0.25 + t * 2.8;
    const iz = -D / 2 + 0.18 + rand() * (2.9 * (1 - t * 0.55));
    ivySpots.push([-W / 2 - 0.12, iy, iz, 0.55 + rand() * 0.55]);
  }
  // Soft moss clusters framing the western cellar arch #3
  for (let i = 0; i < 20; i++) {
    const a = rand() * Math.PI;
    const r = archR + 0.34 + rand() * 0.25;
    ivySpots.push([-W / 2 - 0.12, archSpringY + Math.sin(a) * r, archCenterZ + Math.cos(a) * r, 0.45 + rand() * 0.45]);
  }
  const ivyInst = new THREE.InstancedMesh(ivyGeo, ivyMat, ivySpots.length);
  ivyInst.castShadow = false;
  ivyInst.receiveShadow = true;
  for (let i = 0; i < ivySpots.length; i++) {
    const [ix, iy, iz, sc] = ivySpots[i];
    fDummy.position.set(ix, iy, iz);
    fDummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
    // Flatten tightly against the western stone face so they read as organic moss, not blocky blobs
    fDummy.scale.set(sc * 0.28, sc * 0.85, sc * 1.15);
    fDummy.updateMatrix();
    ivyInst.setMatrixAt(i, fDummy.matrix);
    fCol.setHex(i % 3 === 0 ? 0x3b482b : i % 3 === 1 ? 0x4c5a37 : 0x565736);
    ivyInst.setColorAt(i, fCol);
  }
  ivyInst.instanceMatrix.needsUpdate = true;
  if (ivyInst.instanceColor) ivyInst.instanceColor.needsUpdate = true;
  cutawayWallGroup.add(ivyInst);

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

  const vaultGeo = trackGeo(
    new THREE.ExtrudeGeometry(vaultOuter, {
      depth: vaultLen,
      bevelEnabled: false,
      curveSegments: 16,
    }),
  );
  vaultGeo.rotateY(Math.PI / 2);
  const vUv = vaultGeo.attributes.uv;
  for (let i = 0; i < vUv.count; i++) {
    vUv.setXY(i, vUv.getX(i) / 3.8, vUv.getY(i) / 3.8);
  }
  syncAoUv1(vaultGeo);
  const vaultMesh = new THREE.Mesh(vaultGeo, materials.vaultInteriorStone);
  vaultMesh.position.set(-vaultLen / 2 - 0.6, 0.15, -0.4);
  vaultMesh.castShadow = true;
  vaultMesh.receiveShadow = true;
  vaultGroup.add(vaultMesh);

  for (let rx = -3.8; rx <= 2.8; rx += 2.2) {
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
    rib.position.set(rx, 0.12, -0.4);
    rib.scale.set(1, 0.985, 0.985);
    vaultGroup.add(rib);
  }

  const innerDoorFrame = new THREE.Mesh(
    trackGeo(createMetricBox(0.32, 2.35, 1.65, CORNICE_TILE, CORNICE_TILE)),
    materials.ashlarStone,
  );
  innerDoorFrame.position.set(3.45, 1.32, -0.4);
  vaultGroup.add(innerDoorFrame);

  const innerDoor = new THREE.Mesh(
    trackGeo(createMetricBox(0.18, 2.15, 1.32, OAK_TILE_U, OAK_TILE_V)),
    materials.gateOak,
  );
  innerDoor.position.set(3.32, 1.24, -0.4);
  vaultGroup.add(innerDoor);

  // Forged iron ring handle & bolt on the interior ossuary door
  const innerBolt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 6)),
    materials.wroughtIron,
  );
  innerBolt.rotation.x = Math.PI / 2;
  innerBolt.position.set(3.21, 1.22, -0.18);
  vaultGroup.add(innerBolt);

  const innerRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.075, 0.016, 6, 12)),
    materials.wroughtIron,
  );
  innerRing.rotation.y = Math.PI / 2;
  innerRing.position.set(3.2, 1.05, -0.12);
  vaultGroup.add(innerRing);

  // Asynchronously replace the interior ossuary door with the scanned PBR medieval door FBX
  new FBXLoader().load(
    '/models/door/anim_door.fbx',
    (fbx) => {
      const tLoader = new THREE.TextureLoader();
      const map = tLoader.load('/models/door/DefaultMaterial_albedo.jpg');
      map.colorSpace = THREE.SRGBColorSpace;
      const normalMap = tLoader.load('/models/door/DefaultMaterial_normal.jpg');
      const roughnessMap = tLoader.load('/models/door/DefaultMaterial_roughness.jpg');
      const metalnessMap = tLoader.load('/models/door/DefaultMaterial_metallic.jpg');
      const aoMap = tLoader.load('/models/door/DefaultMaterial_AO.jpg');

      const doorMat = new THREE.MeshStandardMaterial({
        map,
        normalMap,
        roughnessMap,
        metalnessMap,
        aoMap,
        roughness: 1.0,
        metalness: 1.0,
      });
      ownedMats.push(doorMat);

      const box = new THREE.Box3().setFromObject(fbx);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const s = 2.15 / Math.max(0.01, size.y);

      fbx.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.material = doorMat;
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });

      const wrap = new THREE.Group();
      fbx.scale.setScalar(s);
      fbx.position.set(-center.x * s, -box.min.y * s, -center.z * s);
      wrap.add(fbx);
      wrap.rotation.y = -Math.PI / 2;
      wrap.position.set(3.32, 0.16, -0.4);
      vaultGroup.add(wrap);

      innerDoor.visible = false;
      innerBolt.visible = false;
      innerRing.visible = false;
    },
    undefined,
    () => {
      // Keep procedural interior door on load failure
    },
  );

  const vaultFillLight = new THREE.PointLight(0xd9b382, 1.4, 13, 1.8);
  vaultFillLight.position.set(-0.5, 2.6, -0.4);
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

  // Low dusty debris mound directly beneath the central charnel hatch (x=0, z=-0.4)
  const moundGeo = trackGeo(new THREE.SphereGeometry(1.75, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5));
  const mound = new THREE.Mesh(moundGeo, materials.vaultInteriorStone);
  mound.scale.set(1.25, 0.24, 1.05);
  mound.position.set(-0.1, 0.22, -0.4);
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
    const bz = -0.4 + Math.sin(a) * rad * 0.85;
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
    const sz = -0.4 + Math.sin(a) * rad * 0.8;
    const moundH = Math.max(0, 1 - (rad / 2.0) * (rad / 2.0)) * 0.38;
    oDummy.position.set(sx, 0.31 + moundH, sz);
    oDummy.rotation.set((rand() - 0.5) * 0.5, rand() * Math.PI * 2, (rand() - 0.5) * 0.5);
    oDummy.scale.set(0.92, 1.05, 1.12);
    oDummy.updateMatrix();
    skullMesh.setMatrixAt(i, oDummy.matrix);
  }
  skullMesh.instanceMatrix.needsUpdate = true;
  ossuaryGroup.add(skullMesh);

  // 3 museum-grade shrouded reclining silhouettes resting along the vault floor
  const vaultBodySpecs: [number, number, number][] = [
    [-1.65, -0.95, 0.32],
    [0.85, -1.25, -0.45],
    [-0.55, 0.72, 1.18],
  ];
  const bodyTorsoGeo = trackGeo(new THREE.CapsuleGeometry(0.16, 0.95, 6, 10));
  const bodyHeadGeo = trackGeo(new THREE.SphereGeometry(0.11, 10, 8));
  for (const [vx, vz, vrot] of vaultBodySpecs) {
    const fig = new THREE.Group();
    const torso = new THREE.Mesh(bodyTorsoGeo, shroudVaultMat);
    torso.rotation.z = Math.PI / 2;
    torso.scale.set(0.85, 1.0, 1.15);
    torso.position.y = 0.14;
    fig.add(torso);
    const head = new THREE.Mesh(bodyHeadGeo, shroudVaultMat);
    head.position.set(0.68, 0.14, 0);
    fig.add(head);
    fig.position.set(vx, 0.24, vz);
    fig.rotation.y = vrot;
    ossuaryGroup.add(fig);
  }
  vaultGroup.add(ossuaryGroup);

  // Asynchronously upgrade the ossuary with real Poly Pizza GLB models (bones, skulls, skeletons)
  const gltfLoader = new GLTFLoader();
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

  gltfLoader.load(
    '/models/skull.glb',
    (gltf) => {
      skullMesh.visible = false;
      const gRand = mulberry32(7101);
      for (let i = 0; i < 14; i++) {
        const a = gRand() * Math.PI * 2;
        const rad = 0.28 + gRand() * 1.55;
        const sx = -0.1 + Math.cos(a) * rad * 1.1;
        const sz = -0.4 + Math.sin(a) * rad * 0.8;
        const moundH = Math.max(0, 1 - (rad / 2.0) * (rad / 2.0)) * 0.36;
        const item = normalizeForOssuary(gltf.scene, 0.14 + gRand() * 0.025);
        item.position.set(sx, 0.25 + moundH, sz);
        item.rotation.set((gRand() - 0.5) * 0.35, gRand() * Math.PI * 2, (gRand() - 0.5) * 0.35);
        glbOssuaryGroup.add(item);
      }
    },
    undefined,
    () => {
      // Keep procedural skulls on failure
    },
  );

  gltfLoader.load(
    '/models/bones.glb',
    (gltf) => {
      boneMesh.visible = false;
      const gRand = mulberry32(7202);
      for (let i = 0; i < 18; i++) {
        const a = gRand() * Math.PI * 2;
        const rad = Math.sqrt(gRand()) * 2.05;
        const bx = -0.1 + Math.cos(a) * rad * 1.12;
        const bz = -0.4 + Math.sin(a) * rad * 0.82;
        const moundH = Math.max(0, 1 - (rad / 2.0) * (rad / 2.0)) * 0.34;
        const item = normalizeForOssuary(gltf.scene, 0.26 + gRand() * 0.1);
        item.position.set(bx, 0.24 + moundH, bz);
        item.rotation.set((gRand() - 0.5) * 0.25, gRand() * Math.PI * 2, (gRand() - 0.5) * 0.25);
        glbOssuaryGroup.add(item);
      }
    },
    undefined,
    () => {
      // Keep procedural bones on failure
    },
  );

  gltfLoader.load(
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
    ray.position.set(-4.3, 1.45, -0.4 + rzOff);
    ray.rotation.set(0.18, 0.0, -0.46);
    vaultGroup.add(ray);
  }

  // Central courtyard stone hatch (C) with iron lifting ring
  const hatchFrame = new THREE.Mesh(
    trackGeo(createMetricBox(1.75, 0.14, 1.75, CORNICE_TILE, CORNICE_TILE)),
    materials.ashlarStone,
  );
  hatchFrame.position.set(0, H_PODIUM + 0.05, -0.4);
  hatchFrame.receiveShadow = true;
  podiumGroup.add(hatchFrame);

  const hatchLid = new THREE.Mesh(
    trackGeo(createMetricBox(1.38, 0.12, 1.38, PODIUM_TILE_U, PODIUM_TILE_V)),
    materials.podiumStone,
  );
  hatchLid.position.set(0, H_PODIUM + 0.1, -0.4);
  hatchLid.receiveShadow = true;
  podiumGroup.add(hatchLid);

  const hatchRingGeo = trackGeo(new THREE.TorusGeometry(0.16, 0.032, 8, 18));
  syncAoUv1(hatchRingGeo);
  const hatchRing = new THREE.Mesh(hatchRingGeo, materials.wroughtIron);
  hatchRing.rotation.x = Math.PI / 2;
  hatchRing.position.set(0, H_PODIUM + 0.18, -0.4);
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
  // 3. FRONT ARCHED ENTRANCE PORTAL & STONE STAIRCASE (+Z face)
  // =========================================================================
  const entranceGroup = new THREE.Group();
  group.add(entranceGroup);

  const portalZ = D / 2 + 2.8;
  const stairW = 3.1;

  for (const side of [-1, 1]) {
    const flankWall = new THREE.Mesh(
      trackGeo(createMetricBox(0.68, 3.65, 3.24, PODIUM_TILE_U, PODIUM_TILE_V)),
      mortarCoreMat,
    );
    flankWall.position.set(side * (stairW / 2 + 0.36), 1.825, D / 2 + 1.35);
    flankWall.castShadow = true;
    flankWall.receiveShadow = true;
    entranceGroup.add(flankWall);

    // Physical 3D sculpted ashlar blocks cladding the outer cheek walls of the entrance
    const cheekX = side * (stairW / 2 + 0.72);
    const cheekCourseH = 0.44;
    for (let cy = 0.22; cy < 3.6; cy += cheekCourseH) {
      const stag = Math.round(cy / cheekCourseH) % 2 === 0 ? 0 : 0.38;
      for (let cz = D / 2 - 0.1 + stag; cz < portalZ + 0.35; cz += 0.78) {
        const bw = Math.min(0.74, portalZ + 0.42 - cz);
        if (bw < 0.25) continue;
        solidBlocks.push({
          pos: [cheekX, cy, cz + bw * 0.5],
          scale: [0.22, cheekCourseH - 0.03, bw - 0.03],
          rot: [0, 0, 0],
          colorHex: pickLimestoneBlockTint(rand, cy),
        });
      }
    }

    const flankCap = new THREE.Mesh(
      trackGeo(createMetricBox(0.88, 0.24, 3.55, CORNICE_TILE, CORNICE_TILE)),
      materials.ashlarStone,
    );
    flankCap.position.set(side * (stairW / 2 + 0.36), 3.74, D / 2 + 1.35);
    flankCap.castShadow = true;
    flankCap.receiveShadow = true;
    entranceGroup.add(flankCap);
  }

  const gateFacadeShape = new THREE.Shape();
  const gwHalf = stairW / 2 + 0.78;
  gateFacadeShape.moveTo(-gwHalf, 0);
  gateFacadeShape.lineTo(gwHalf, 0);
  gateFacadeShape.lineTo(gwHalf, 4.1);
  gateFacadeShape.lineTo(0.85, 4.1);
  gateFacadeShape.lineTo(0.75, 4.55);
  gateFacadeShape.lineTo(-0.75, 4.55);
  gateFacadeShape.lineTo(-0.85, 4.1);
  gateFacadeShape.lineTo(-gwHalf, 4.1);
  gateFacadeShape.closePath();

  const gateArchR = 1.48;
  const gateSpringY = 1.85;
  const gateHole = new THREE.Path();
  gateHole.moveTo(-gateArchR, 0);
  gateHole.lineTo(-gateArchR, gateSpringY);
  gateHole.absarc(0, gateSpringY, gateArchR, Math.PI, 0, true);
  gateHole.lineTo(gateArchR, 0);
  gateHole.closePath();
  gateFacadeShape.holes.push(gateHole);

  const gateFacadeGeo = trackGeo(
    new THREE.ExtrudeGeometry(gateFacadeShape, {
      depth: 0.78,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2,
      curveSegments: 20,
    }),
  );
  const gfUv = gateFacadeGeo.attributes.uv;
  for (let i = 0; i < gfUv.count; i++) {
    gfUv.setXY(i, gfUv.getX(i) / PODIUM_TILE_U, gfUv.getY(i) / PODIUM_TILE_V);
  }
  syncAoUv1(gateFacadeGeo);
  const gateFacade = new THREE.Mesh(gateFacadeGeo, materials.ashlarStone);
  gateFacade.position.set(0, 0, portalZ - 0.35);
  gateFacade.castShadow = true;
  gateFacade.receiveShadow = true;
  entranceGroup.add(gateFacade);

  // Physical 3D sculpted ashlar masonry cladding the front of the entrance gatehouse
  const gateCourseH = 0.44;
  for (let gy = 0.22; gy < 4.05; gy += gateCourseH) {
    const stag = Math.round(gy / gateCourseH) % 2 === 0 ? 0 : 0.36;
    for (let gx = -gwHalf + 0.04 + stag; gx < gwHalf - 0.04; gx += 0.74) {
      const bw = Math.min(0.7, gwHalf - 0.04 - gx);
      if (bw < 0.22) continue;
      const cx = gx + bw * 0.5;
      // Skip blocks overlapping the semicircular portal arch opening
      if (Math.abs(cx) < gateArchR + 0.14 && gy < gateSpringY + 0.1) continue;
      if (gy >= gateSpringY && Math.hypot(cx, gy - gateSpringY) < gateArchR + 0.22) continue;
      solidBlocks.push({
        pos: [cx, gy, portalZ + 0.42],
        scale: [bw - 0.03, gateCourseH - 0.03, 0.22],
        rot: [0, 0, 0],
        colorHex: pickLimestoneBlockTint(rand, gy),
      });
    }
  }

  // Overhanging weathered limestone cornice cap across the top of the gatehouse
  const gateCornice = new THREE.Mesh(
    trackGeo(createMetricBox(gwHalf * 2 + 0.28, 0.24, 1.06, CORNICE_TILE, CORNICE_TILE)),
    materials.ashlarStone,
  );
  gateCornice.position.set(0, 4.18, portalZ + 0.06);
  gateCornice.castShadow = true;
  gateCornice.receiveShadow = true;
  entranceGroup.add(gateCornice);

  // Central crowned merlon / parapet cap above the keystone
  const gateCrown = new THREE.Mesh(
    trackGeo(createMetricBox(1.75, 0.42, 0.94, CORNICE_TILE, CORNICE_TILE)),
    materials.ashlarStone,
  );
  gateCrown.position.set(0, 4.48, portalZ + 0.06);
  gateCrown.castShadow = true;
  gateCrown.receiveShadow = true;
  entranceGroup.add(gateCrown);

  for (let v = 0; v < 11; v++) {
    const a = Math.PI - ((v + 0.5) / 11) * Math.PI;
    const isKeystone = v === 5;
    const rOff = isKeystone ? gateArchR + 0.2 : gateArchR + 0.17;
    const vx = Math.cos(a) * rOff;
    const vy = gateSpringY + Math.sin(a) * rOff;
    solidBlocks.push({
      pos: [vx, vy, portalZ + (isKeystone ? 0.1 : 0.06)],
      scale: isKeystone ? [0.44, 0.54, 1.02] : [0.42, 0.42, 0.96],
      rot: [0, 0, a - Math.PI / 2],
      colorHex: pickLimestoneBlockTint(rand, vy),
    });
  }

  // Soft warm bounce light inside the entrance portal arch for architectural depth
  const portalBounce = new THREE.PointLight(0xd8c3a3, 0.85, 8.5, 1.9);
  portalBounce.position.set(0, 2.35, portalZ - 0.65);
  entranceGroup.add(portalBounce);

  const studGeo = trackGeo(new THREE.SphereGeometry(0.024, 6, 5));
  const hingeBarrelGeo = trackGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.18, 8));
  const ringHandleGeo = trackGeo(new THREE.TorusGeometry(0.085, 0.018, 6, 14));

  // Massive weathered limestone threshold sill across the portal doorway
  const threshold = new THREE.Mesh(
    trackGeo(createMetricBox(gateArchR * 2 + 0.3, 0.22, 1.05, CORNICE_TILE, CORNICE_TILE)),
    materials.ashlarStone,
  );
  threshold.position.set(0, 0.57, portalZ + 0.08);
  threshold.castShadow = true;
  threshold.receiveShadow = true;
  entranceGroup.add(threshold);

  for (const side of [-1, 1]) {
    const doorPivot = new THREE.Group();
    // Swung wide open outward against the stone portal cheeks (zero clipping into steps)
    doorPivot.position.set(side * (gateArchR - 0.02), 0.68, portalZ + 0.46);
    doorPivot.rotation.y = side === -1 ? -1.85 : 1.85;

    const leafW = gateArchR - 0.08;
    const straightH = 1.25;
    const archTopR = leafW;
    // Quarter-arch shaped oak door leaf matching the semicircular stone portal arch
    const leafShape = new THREE.Shape();
    if (side === -1) {
      leafShape.moveTo(0, 0);
      leafShape.lineTo(leafW, 0);
      leafShape.lineTo(leafW, straightH + archTopR * 0.72);
      leafShape.quadraticCurveTo(leafW * 0.42, straightH + archTopR * 0.68, 0, straightH);
      leafShape.closePath();
    } else {
      leafShape.moveTo(0, 0);
      leafShape.lineTo(-leafW, 0);
      leafShape.lineTo(-leafW, straightH + archTopR * 0.72);
      leafShape.quadraticCurveTo(-leafW * 0.42, straightH + archTopR * 0.68, 0, straightH);
      leafShape.closePath();
    }
    const leafGeo = trackGeo(
      new THREE.ExtrudeGeometry(leafShape, {
        depth: 0.14,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.015,
        bevelSegments: 2,
        curveSegments: 14,
      }),
    );
    leafGeo.translate(0, 0, -0.07);
    syncAoUv1(leafGeo);
    const leaf = new THREE.Mesh(leafGeo, materials.gateOak);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    doorPivot.add(leaf);

    for (const hy of [0.42, 1.05, 1.56]) {
      const strapLen = hy > 1.4 ? leafW * 0.72 : leafW * 0.88;
      const strap = new THREE.Mesh(
        trackGeo(createMetricBox(strapLen, 0.09, 0.18, 1.2, 1.2)),
        materials.wroughtIron,
      );
      strap.position.set(-side * (strapLen * 0.5 + 0.04), hy, 0);
      doorPivot.add(strap);

      // Forged iron hinge barrel at the stone jamb
      const barrel = new THREE.Mesh(hingeBarrelGeo, materials.wroughtIron);
      barrel.position.set(-side * 0.02, hy, 0.08);
      doorPivot.add(barrel);

      // Forged iron rivets/studs along each strap
      for (const sFrac of [0.22, 0.5, 0.78]) {
        const stud = new THREE.Mesh(studGeo, materials.wroughtIron);
        stud.position.set(-side * (strapLen * sFrac + 0.04), hy, 0.095);
        doorPivot.add(stud);
      }
    }

    // Forged iron drop-ring pull handle
    const handleRing = new THREE.Mesh(ringHandleGeo, materials.wroughtIron);
    handleRing.position.set(-side * (leafW * 0.8), 0.92, 0.11);
    doorPivot.add(handleRing);

    // Heavy forged iron sliding bolt on the right gate leaf
    if (side === 1) {
      const bolt = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.42, 6)),
        materials.wroughtIron,
      );
      bolt.rotation.z = Math.PI / 2;
      bolt.position.set(-leafW * 0.72, 1.26, 0.1);
      doorPivot.add(bolt);
    }

    entranceGroup.add(doorPivot);
  }

  const stepCount = 18;
  const stairStartZ = portalZ + 1.35;
  const stairEndZ = 2.15;
  const totalRise = H_PODIUM;
  const stepRise = totalRise / stepCount;
  const stepRun = (stairStartZ - stairEndZ) / stepCount;

  for (let s = 0; s < stepCount; s++) {
    const sy = (s + 1) * stepRise;
    const sz = stairStartZ - s * stepRun;
    const stepW = s < 3 ? stairW + 0.95 : stairW + 0.18;
    const step = new THREE.Mesh(
      trackGeo(createMetricBox(stepW, sy + 0.25, stepRun + 0.06, CORNICE_TILE, CORNICE_TILE, s * 0.11, 0)),
      materials.ashlarStone,
    );
    step.position.set(0, sy / 2 - 0.1, sz);
    step.castShadow = true;
    step.receiveShadow = true;
    entranceGroup.add(step);
  }

  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(
      trackGeo(createMetricBox(0.42, 0.65, 4.1, CORNICE_TILE, CORNICE_TILE)),
      materials.ashlarStone,
    );
    cheek.position.set(side * (stairW / 2 + 0.22), H_PODIUM + 0.32, 4.15);
    cheek.castShadow = true;
    cheek.receiveShadow = true;
    entranceGroup.add(cheek);

    // Stone filler block closing the narrow seam between the parapet cheek and outer stair wall
    const seamBlock = new THREE.Mesh(
      trackGeo(createMetricBox(0.56, 0.62, 0.56, CORNICE_TILE, CORNICE_TILE)),
      materials.ashlarStone,
    );
    seamBlock.position.set(side * (stairW / 2 + 0.22), H_PODIUM + 0.28, D / 2 - 0.04);
    seamBlock.castShadow = true;
    seamBlock.receiveShadow = true;
    entranceGroup.add(seamBlock);

    // Full-height retaining wall enclosing each side of the stairwell so the cellar is never visible through the stairs
    const stairwellSideWall = new THREE.Mesh(
      trackGeo(createMetricBox(0.44, H_PODIUM, 4.2, PODIUM_TILE_U, PODIUM_TILE_V)),
      materials.podiumStone,
    );
    stairwellSideWall.position.set(side * (stairW / 2 + 0.22), H_PODIUM / 2, 4.2);
    stairwellSideWall.castShadow = true;
    stairwellSideWall.receiveShadow = true;
    entranceGroup.add(stairwellSideWall);
  }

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
  const figureLeatherMat = new THREE.MeshStandardMaterial({
    color: 0x26211c,
    roughness: 0.88,
    metalness: 0.04,
  });
  ownedMats.push(figureLeatherMat);

  const figHeadGeo = trackGeo(new THREE.SphereGeometry(0.115, 8, 7));
  const figHoodGeo = trackGeo(new THREE.ConeGeometry(0.135, 0.24, 7));
  const figShouldersGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.2, 0.26, 8));
  const figTunicGeo = trackGeo(new THREE.CylinderGeometry(0.165, 0.21, 0.72, 8));
  const figArmGeo = trackGeo(new THREE.CylinderGeometry(0.052, 0.042, 0.62, 6));
  const figLegGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.048, 0.66, 6));
  const figBootGeo = trackGeo(new THREE.BoxGeometry(0.09, 0.14, 0.17));

  const hangedFigures: THREE.Group[] = [];
  let figuresVisible = false;
  let rigCounter = 0;

  function buildHistoricalSilhouette(clothMat: THREE.Material, seedRand: () => number): THREE.Group {
    const fig = new THREE.Group();

    // Slightly bowed shrouded/hooded head
    const head = new THREE.Mesh(figHeadGeo, clothMat);
    head.position.set(0, -0.09, 0.04);
    head.scale.set(0.92, 1.05, 0.96);
    head.castShadow = true;
    fig.add(head);

    const hood = new THREE.Mesh(figHoodGeo, clothMat);
    hood.position.set(0, -0.03, -0.01);
    hood.rotation.x = 0.22;
    fig.add(hood);

    // Draped shoulders & medieval tunic/robe torso
    const shoulders = new THREE.Mesh(figShouldersGeo, clothMat);
    shoulders.position.set(0, -0.32, 0);
    shoulders.scale.set(1.18, 1.0, 0.72);
    shoulders.castShadow = true;
    fig.add(shoulders);

    const tunic = new THREE.Mesh(figTunicGeo, clothMat);
    tunic.position.set(0, -0.78, 0);
    tunic.scale.set(1.06, 1.0, 0.74);
    tunic.castShadow = true;
    fig.add(tunic);

    // Arms hanging naturally at the sides
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(figArmGeo, clothMat);
      arm.position.set(side * 0.21, -0.58, 0.02);
      arm.rotation.z = side * (0.04 + seedRand() * 0.05);
      arm.rotation.x = 0.05;
      arm.castShadow = true;
      fig.add(arm);
    }

    // Legs & dark medieval boots below the hem
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(figLegGeo, figureLeatherMat);
      leg.position.set(side * 0.085, -1.26, 0);
      leg.rotation.z = side * (0.02 + seedRand() * 0.03);
      leg.castShadow = true;
      fig.add(leg);

      const boot = new THREE.Mesh(figBootGeo, figureLeatherMat);
      boot.position.set(side * 0.09, -1.6, 0.04);
      boot.rotation.x = 0.24;
      fig.add(boot);
    }

    // Subtle scale & yaw variation across historical figures
    const hScale = 0.88 + seedRand() * 0.14;
    fig.scale.set(hScale, hScale, hScale);
    fig.rotation.y = (seedRand() - 0.5) * 1.4;
    fig.visible = figuresVisible;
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
      const fig = buildHistoricalSilhouette(clothMat, rand);
      fig.position.y = bottomY;
      pivot.add(fig);
      hangedFigures.push(fig);
    }

    beamsGroup.add(pivot);
    swayingChains.push({
      pivot,
      phase: rand() * Math.PI * 2,
      freq: 0.85 + rand() * 0.55,
      amp: 0.045 + rand() * 0.04,
      axisZ,
      hasFigure: carriesFigure,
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

  // =========================================================================
  // 6. WROUGHT-IRON WALL TORCHES
  // =========================================================================
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa63d });
  ownedMats.push(flameMat);

  const torchCoords: [number, number, number][] = [
    [-2.05, 2.75, portalZ + 0.45],
    [2.05, 2.75, portalZ + 0.45],
    [-W / 2 - 0.22, 2.45, archCenterZ - 1.78],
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

    const light = new THREE.PointLight(0xff9438, 0, 18, 1.7);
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
    perchPoints,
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
