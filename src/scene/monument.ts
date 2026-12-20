import * as THREE from 'three';
import type { MaterialLibrary } from './textures';

export interface SwayingChainRef {
  pivot: THREE.Object3D;
  phase: number;
  freq: number;
  amp: number;
  axisZ: boolean;
}

export interface MonumentBuildResult {
  group: THREE.Group;
  swayingChains: SwayingChainRef[];
  cutawayWallGroup: THREE.Group;
  torchLights: THREE.PointLight[];
  torchFlames: THREE.Mesh[];
  perchPoints: THREE.Vector3[];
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
 * Creates a BoxGeometry with real-world metric UVs on all 6 faces (no stretched bricks or wood grain)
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
    [d, h], // +X
    [d, h], // -X
    [w, d], // +Y
    [w, d], // -Y
    [w, h], // +Z
    [w, h], // -Z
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

function syncAoUv1(geo: THREE.BufferGeometry): void {
  if (geo.attributes.uv) {
    geo.setAttribute('uv1', geo.attributes.uv);
  }
}

/**
 * Generates a subtle radial contact-shadow AO skirt texture anchoring the monument flush on the hill.
 */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.18, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(10, 9, 7, 0.62)');
  grad.addColorStop(0.65, 'rgba(12, 11, 9, 0.32)');
  grad.addColorStop(1, 'rgba(12, 11, 9, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the complete photorealistic architectural 3D reconstruction of the Gibet de Montfaucon (c. 1335).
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

  // Core dimensions (meters)
  const W = 14.0;
  const D = 12.0;
  const H_PODIUM = 4.6;
  const BASE_DEPTH = 1.4;

  // Real-world tile sizes (meters per 1024px texture repeat) for crisp photoreal stone courses
  const PODIUM_TILE_U = 5.4;
  const PODIUM_TILE_V = H_PODIUM;
  const PILLAR_TILE_U = 2.6;
  const PILLAR_TILE_V = 4.9;
  const CORNICE_TILE = 2.4;
  const OAK_TILE_U = 2.8;
  const OAK_TILE_V = 0.85;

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
  const contactPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(W + 5.8, D + 5.8)), contactMat);
  contactPlane.rotation.x = -Math.PI / 2;
  contactPlane.position.set(0, 0.03, 0.3);
  group.add(contactPlane);

  // =========================================================================
  // 1. MASSIVE STONE MASONRY PODIUM (metric-UV ashlar + corner quoins)
  // =========================================================================
  const podiumGroup = new THREE.Group();
  group.add(podiumGroup);

  const foundation = new THREE.Mesh(
    trackGeo(createMetricBox(W + 0.85, BASE_DEPTH + 0.55, D + 0.85, PODIUM_TILE_U, PODIUM_TILE_V)),
    materials.podiumStone,
  );
  foundation.position.set(0, -BASE_DEPTH / 2 + 0.15, 0);
  foundation.receiveShadow = true;
  foundation.castShadow = true;
  podiumGroup.add(foundation);

  // Stepped battered stone plinth molding around podium base
  const plinth = new THREE.Mesh(
    trackGeo(createMetricBox(W + 0.44, 0.58, D + 0.44, CORNICE_TILE, CORNICE_TILE)),
    materials.corniceStone,
  );
  plinth.position.set(0, 0.29, 0);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  podiumGroup.add(plinth);

  const wallT = 1.35;

  // Back (-Z) solid masonry wall
  const backWall = new THREE.Mesh(
    trackGeo(createMetricBox(W, H_PODIUM, wallT, PODIUM_TILE_U, PODIUM_TILE_V)),
    materials.podiumStone,
  );
  backWall.position.set(0, H_PODIUM / 2, -D / 2 + wallT / 2);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  podiumGroup.add(backWall);

  // Right (+X) solid masonry wall
  const rightWall = new THREE.Mesh(
    trackGeo(createMetricBox(wallT, H_PODIUM, D - wallT * 2, PODIUM_TILE_U, PODIUM_TILE_V, 0.37, 0)),
    materials.podiumStone,
  );
  rightWall.position.set(W / 2 - wallT / 2, H_PODIUM / 2, 0);
  rightWall.castShadow = true;
  rightWall.receiveShadow = true;
  podiumGroup.add(rightWall);

  // Front (+Z) wall split left and right of the central staircase cut
  const stairHalfW = 1.65;
  const frontSideW = W / 2 - stairHalfW;
  const frontWallLeft = new THREE.Mesh(
    trackGeo(createMetricBox(frontSideW, H_PODIUM, wallT, PODIUM_TILE_U, PODIUM_TILE_V, 0.15, 0)),
    materials.podiumStone,
  );
  frontWallLeft.position.set(-W / 2 + frontSideW / 2, H_PODIUM / 2, D / 2 - wallT / 2);
  frontWallLeft.castShadow = true;
  frontWallLeft.receiveShadow = true;
  podiumGroup.add(frontWallLeft);

  const frontWallRight = new THREE.Mesh(
    trackGeo(createMetricBox(frontSideW, H_PODIUM, wallT, PODIUM_TILE_U, PODIUM_TILE_V, 0.62, 0)),
    materials.podiumStone,
  );
  frontWallRight.position.set(W / 2 - frontSideW / 2, H_PODIUM / 2, D / 2 - wallT / 2);
  frontWallRight.castShadow = true;
  frontWallRight.receiveShadow = true;
  podiumGroup.add(frontWallRight);

  // Carved interlocking limestone corner quoins on the 4 podium corners for crisp architectural depth
  const quoinH = 0.44;
  const quoinCount = 8;
  const quoinCorners: [number, number][] = [
    [-W / 2, -D / 2],
    [W / 2, -D / 2],
    [-W / 2, D / 2],
    [W / 2, D / 2],
  ];
  for (const [cx, cz] of quoinCorners) {
    const sx = Math.sign(cx);
    const sz = Math.sign(cz);
    for (let q = 0; q < quoinCount; q++) {
      const longX = q % 2 === 0;
      const qw = longX ? 0.66 : 0.42;
      const qd = longX ? 0.42 : 0.66;
      const qMesh = new THREE.Mesh(
        trackGeo(createMetricBox(qw, quoinH, qd, CORNICE_TILE, CORNICE_TILE, q * 0.17, q * 0.11)),
        materials.corniceStone,
      );
      qMesh.position.set(
        cx - sx * (qw / 2 - 0.045),
        0.78 + q * (quoinH + 0.025),
        cz - sz * (qd / 2 - 0.045),
      );
      qMesh.castShadow = true;
      qMesh.receiveShadow = true;
      podiumGroup.add(qMesh);
    }
  }

  // Left (-X) wall with arched charnel cellar opening (supports smooth cutaway reveal)
  const cutawayWallGroup = new THREE.Group();
  podiumGroup.add(cutawayWallGroup);

  const leftWallShape = new THREE.Shape();
  const lwHalf = D / 2 - wallT;
  leftWallShape.moveTo(-lwHalf, 0);
  leftWallShape.lineTo(lwHalf, 0);
  leftWallShape.lineTo(lwHalf, H_PODIUM);
  leftWallShape.lineTo(-lwHalf, H_PODIUM);
  leftWallShape.closePath();

  const archCenterZ = -0.4;
  const archR = 1.32;
  const archSpringY = 1.35;
  const archHole = new THREE.Path();
  archHole.moveTo(archCenterZ - archR, 0);
  archHole.lineTo(archCenterZ - archR, archSpringY);
  archHole.absarc(archCenterZ, archSpringY, archR, Math.PI, 0, true);
  archHole.lineTo(archCenterZ + archR, 0);
  archHole.closePath();
  leftWallShape.holes.push(archHole);

  const slitHole = new THREE.Path();
  slitHole.moveTo(archCenterZ - 0.11, 3.25);
  slitHole.lineTo(archCenterZ + 0.11, 3.25);
  slitHole.lineTo(archCenterZ + 0.11, 3.92);
  slitHole.lineTo(archCenterZ - 0.11, 3.92);
  slitHole.closePath();
  leftWallShape.holes.push(slitHole);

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
  leftWallMesh.position.set(-W / 2, 0, 0);
  leftWallMesh.castShadow = true;
  leftWallMesh.receiveShadow = true;
  cutawayWallGroup.add(leftWallMesh);

  // Carved radial stone voussoirs framing the cellar arch
  const voussoirCount = 11;
  for (let v = 0; v < voussoirCount; v++) {
    const a = Math.PI - ((v + 0.5) / voussoirCount) * Math.PI;
    const vx = -W / 2 - 0.05;
    const vy = archSpringY + Math.sin(a) * (archR + 0.17);
    const vz = archCenterZ + Math.cos(a) * (archR + 0.17);
    const stone = new THREE.Mesh(
      trackGeo(createMetricBox(0.3, 0.36, 0.38, CORNICE_TILE, CORNICE_TILE, v * 0.13, 0)),
      materials.corniceStone,
    );
    stone.position.set(vx, vy, vz);
    stone.rotation.x = -a + Math.PI / 2;
    stone.castShadow = true;
    stone.receiveShadow = true;
    cutawayWallGroup.add(stone);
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

  // Projecting stone cornice coping ring around the top of the podium
  const corniceH = 0.28;
  const corniceOverhang = 0.24;
  const corniceParts: [number, number, number, number, number, number][] = [
    [W + corniceOverhang * 2, corniceH, wallT + 0.25, 0, H_PODIUM - corniceH / 2 + 0.04, -D / 2 + wallT / 2 - 0.1],
    [wallT + 0.25, corniceH, D + corniceOverhang * 2, W / 2 - wallT / 2 + 0.1, H_PODIUM - corniceH / 2 + 0.04, 0],
    [wallT + 0.25, corniceH, D + corniceOverhang * 2, -W / 2 + wallT / 2 - 0.1, H_PODIUM - corniceH / 2 + 0.04, 0],
    [frontSideW + 0.24, corniceH, wallT + 0.25, -W / 2 + frontSideW / 2 - 0.12, H_PODIUM - corniceH / 2 + 0.04, D / 2 - wallT / 2 + 0.1],
    [frontSideW + 0.24, corniceH, wallT + 0.25, W / 2 - frontSideW / 2 + 0.12, H_PODIUM - corniceH / 2 + 0.04, D / 2 - wallT / 2 + 0.1],
  ];
  for (const [bw, bh, bd, bx, by, bz] of corniceParts) {
    const c = new THREE.Mesh(
      trackGeo(createMetricBox(bw, bh, bd, CORNICE_TILE, CORNICE_TILE)),
      materials.corniceStone,
    );
    c.position.set(bx, by, bz);
    c.castShadow = true;
    c.receiveShadow = true;
    podiumGroup.add(c);
  }

  // Upper flagged stone courtyard deck
  const deckSlab = new THREE.Mesh(
    trackGeo(createMetricBox(W - 0.3, 0.36, D - 0.3, 4.2, 4.2)),
    materials.courtyardStone,
  );
  deckSlab.position.set(0, H_PODIUM - 0.18, 0);
  deckSlab.receiveShadow = true;
  podiumGroup.add(deckSlab);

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
    const rib = new THREE.Mesh(ribGeo, materials.corniceStone);
    rib.position.set(rx, 0.12, -0.4);
    rib.scale.set(1, 0.985, 0.985);
    vaultGroup.add(rib);
  }

  const innerDoorFrame = new THREE.Mesh(
    trackGeo(createMetricBox(0.32, 2.35, 1.65, CORNICE_TILE, CORNICE_TILE)),
    materials.corniceStone,
  );
  innerDoorFrame.position.set(3.45, 1.32, -0.4);
  vaultGroup.add(innerDoorFrame);

  const innerDoor = new THREE.Mesh(
    trackGeo(createMetricBox(0.18, 2.15, 1.32, OAK_TILE_U, OAK_TILE_V)),
    materials.gateOak,
  );
  innerDoor.position.set(3.32, 1.24, -0.4);
  vaultGroup.add(innerDoor);

  const vaultFillLight = new THREE.PointLight(0xd9b382, 1.4, 13, 1.8);
  vaultFillLight.position.set(-0.5, 2.6, -0.4);
  vaultGroup.add(vaultFillLight);

  // Central courtyard stone hatch (C) with iron lifting ring
  const hatchFrame = new THREE.Mesh(
    trackGeo(createMetricBox(1.75, 0.14, 1.75, CORNICE_TILE, CORNICE_TILE)),
    materials.corniceStone,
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

  // =========================================================================
  // 3. FRONT ARCHED ENTRANCE PORTAL & STONE STAIRCASE (+Z face)
  // =========================================================================
  const entranceGroup = new THREE.Group();
  group.add(entranceGroup);

  const portalZ = D / 2 + 2.8;
  const stairW = 3.1;

  for (const side of [-1, 1]) {
    const flankWall = new THREE.Mesh(
      trackGeo(createMetricBox(0.72, 3.65, 3.3, PODIUM_TILE_U, PODIUM_TILE_V)),
      materials.podiumStone,
    );
    flankWall.position.set(side * (stairW / 2 + 0.36), 1.825, D / 2 + 1.35);
    flankWall.castShadow = true;
    flankWall.receiveShadow = true;
    entranceGroup.add(flankWall);

    const flankCap = new THREE.Mesh(
      trackGeo(createMetricBox(0.84, 0.22, 3.45, CORNICE_TILE, CORNICE_TILE)),
      materials.corniceStone,
    );
    flankCap.position.set(side * (stairW / 2 + 0.36), 3.72, D / 2 + 1.35);
    flankCap.castShadow = true;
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
  const gateFacade = new THREE.Mesh(gateFacadeGeo, materials.podiumStone);
  gateFacade.position.set(0, 0, portalZ - 0.35);
  gateFacade.castShadow = true;
  gateFacade.receiveShadow = true;
  entranceGroup.add(gateFacade);

  // Carved radial voussoirs around the front entrance arch
  for (let v = 0; v < 11; v++) {
    const a = Math.PI - ((v + 0.5) / 11) * Math.PI;
    const vx = Math.cos(a) * (gateArchR + 0.16);
    const vy = gateSpringY + Math.sin(a) * (gateArchR + 0.16);
    const stone = new THREE.Mesh(
      trackGeo(createMetricBox(0.36, 0.34, 0.88, CORNICE_TILE, CORNICE_TILE, v * 0.14, 0)),
      materials.corniceStone,
    );
    stone.position.set(vx, vy, portalZ + 0.04);
    stone.rotation.z = a - Math.PI / 2;
    stone.castShadow = true;
    entranceGroup.add(stone);
  }

  for (const side of [-1, 1]) {
    const doorPivot = new THREE.Group();
    doorPivot.position.set(side * (gateArchR - 0.04), 0.22, portalZ + 0.15);
    doorPivot.rotation.y = side === -1 ? -0.92 : 0.68;

    const leafW = gateArchR - 0.05;
    const leafH = 2.65;
    const leaf = new THREE.Mesh(
      trackGeo(createMetricBox(leafW, leafH, 0.14, OAK_TILE_V, OAK_TILE_U)),
      materials.gateOak,
    );
    leaf.position.set(-side * (leafW / 2), leafH / 2, 0);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    doorPivot.add(leaf);

    for (const hy of [0.55, 1.45, 2.25]) {
      const strap = new THREE.Mesh(
        trackGeo(createMetricBox(leafW * 0.88, 0.1, 0.18, 1.2, 1.2)),
        materials.wroughtIron,
      );
      strap.position.set(-side * (leafW * 0.48), hy, 0);
      doorPivot.add(strap);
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
    const stepW = s < 3 ? stairW + 0.95 : stairW - 0.08;
    const step = new THREE.Mesh(
      trackGeo(createMetricBox(stepW, sy + 0.25, stepRun + 0.06, CORNICE_TILE, CORNICE_TILE, s * 0.11, 0)),
      materials.corniceStone,
    );
    step.position.set(0, sy / 2 - 0.1, sz);
    step.castShadow = true;
    step.receiveShadow = true;
    entranceGroup.add(step);
  }

  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(
      trackGeo(createMetricBox(0.42, 0.65, 4.1, CORNICE_TILE, CORNICE_TILE)),
      materials.corniceStone,
    );
    cheek.position.set(side * (stairW / 2 + 0.22), H_PODIUM + 0.32, 4.15);
    cheek.castShadow = true;
    cheek.receiveShadow = true;
    entranceGroup.add(cheek);
  }

  // =========================================================================
  // 4. SIXTEEN THREE-TIER STONE PILLARS (metric UVs with per-pillar variation)
  // =========================================================================
  const pillarGroup = new THREE.Group();
  group.add(pillarGroup);

  const PILLAR_H = 10.2;
  const PILLAR_W = 1.06;
  const xCoords = [-6.32, -3.79, -1.26, 1.26, 3.79, 6.32];
  const zCoords = [-5.32, -3.19, -1.06, 1.06, 3.19, 5.32];

  const pillarCoords: [number, number][] = [];
  for (const x of xCoords) pillarCoords.push([x, zCoords[0]]);
  for (let i = 1; i < zCoords.length; i++) pillarCoords.push([xCoords[0], zCoords[i]]);
  for (let i = 1; i < zCoords.length; i++) pillarCoords.push([xCoords[xCoords.length - 1], zCoords[i]]);

  const pBaseGeo = trackGeo(createMetricBox(PILLAR_W + 0.26, 0.42, PILLAR_W + 0.26, CORNICE_TILE, CORNICE_TILE));
  const pSubBaseGeo = trackGeo(createMetricBox(PILLAR_W + 0.14, 0.24, PILLAR_W + 0.14, CORNICE_TILE, CORNICE_TILE));
  const pTierBandGeo = trackGeo(createMetricBox(PILLAR_W + 0.16, 0.22, PILLAR_W + 0.16, CORNICE_TILE, CORNICE_TILE));
  const pCapitalGeo = trackGeo(createMetricBox(PILLAR_W + 0.28, 0.34, PILLAR_W + 0.28, CORNICE_TILE, CORNICE_TILE));

  // Create 4 UV-offset pillar shaft variants so adjacent pillars never show identical repeating stones!
  const shaftVariants = [0, 1, 2, 3].map((v) =>
    trackGeo(
      createMetricBox(
        PILLAR_W,
        PILLAR_H - 0.85,
        PILLAR_W,
        PILLAR_TILE_U,
        PILLAR_TILE_V,
        v * 0.27,
        v * 0.19,
      ),
    ),
  );

  const tierHeights = [3.15, 6.45, 9.75];

  pillarCoords.forEach(([px, pz], idx) => {
    const pCol = new THREE.Group();
    pCol.position.set(px, H_PODIUM, pz);

    const base = new THREE.Mesh(pBaseGeo, materials.corniceStone);
    base.position.y = 0.21;
    base.castShadow = true;
    base.receiveShadow = true;
    pCol.add(base);

    const subBase = new THREE.Mesh(pSubBaseGeo, materials.corniceStone);
    subBase.position.y = 0.54;
    subBase.castShadow = true;
    pCol.add(subBase);

    const shaft = new THREE.Mesh(shaftVariants[idx % shaftVariants.length], materials.pillarStone);
    shaft.position.y = 0.45 + (PILLAR_H - 0.85) / 2;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    pCol.add(shaft);

    for (const ty of [tierHeights[0] - 0.16, tierHeights[1] - 0.16]) {
      const band = new THREE.Mesh(pTierBandGeo, materials.corniceStone);
      band.position.y = ty;
      band.castShadow = true;
      pCol.add(band);
    }

    const cap = new THREE.Mesh(pCapitalGeo, materials.corniceStone);
    cap.position.y = PILLAR_H - 0.14;
    cap.castShadow = true;
    cap.receiveShadow = true;
    pCol.add(cap);

    pillarGroup.add(pCol);
    perchPoints.push(new THREE.Vector3(px, H_PODIUM + PILLAR_H + 0.03, pz));
  });

  // =========================================================================
  // 5. THREE TIERS OF HEAVY OAK CROSSBEAMS, KNEE BRACES, CHAINS & LADDERS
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
  const ropeSegGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 1.0, 6));
  const nooseRingGeo = trackGeo(new THREE.TorusGeometry(0.14, 0.022, 6, 14));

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

    const collar = new THREE.Mesh(
      trackGeo(createMetricBox(axisZ ? 0.36 : 0.14, 0.38, axisZ ? 0.14 : 0.36, 0.6, 0.6)),
      materials.wroughtIron,
    );
    collar.position.y = 0.08;
    pivot.add(collar);

    if (isChain) {
      const links = Math.max(6, Math.floor(length / 0.1));
      for (let i = 0; i < links; i++) {
        const link = new THREE.Mesh(linkGeo, materials.wroughtIron);
        link.position.y = -0.14 - i * 0.095;
        link.rotation.y = (i % 2) * (Math.PI / 2);
        pivot.add(link);
      }
      const hook = new THREE.Mesh(hookGeo, materials.wroughtIron);
      hook.position.y = -0.14 - links * 0.095;
      pivot.add(hook);
    } else {
      const rope = new THREE.Mesh(ropeSegGeo, materials.hempRope);
      rope.scale.y = length;
      rope.position.y = -0.12 - length / 2;
      pivot.add(rope);

      const loop = new THREE.Mesh(nooseRingGeo, materials.hempRope);
      loop.position.y = -0.16 - length - 0.1;
      loop.rotation.y = rand() * Math.PI;
      pivot.add(loop);
    }

    beamsGroup.add(pivot);
    swayingChains.push({
      pivot,
      phase: rand() * Math.PI * 2,
      freq: 0.85 + rand() * 0.55,
      amp: 0.045 + rand() * 0.04,
      axisZ,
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

      const beam = new THREE.Mesh(
        trackGeo(
          createMetricBox(
            alongX ? spanLen : 0.34,
            0.34,
            alongX ? 0.34 : spanLen,
            OAK_TILE_U,
            OAK_TILE_V,
            (bayIndex + t) * 0.21,
            t * 0.33,
          ),
        ),
        materials.agedOak,
      );
      beam.position.set(midX, by, midZ);
      beam.castShadow = true;
      beam.receiveShadow = true;
      beamsGroup.add(beam);

      const braceLen = 0.88;
      for (const endSign of [-1, 1]) {
        const brace = new THREE.Mesh(
          trackGeo(
            createMetricBox(
              alongX ? braceLen : 0.2,
              0.2,
              alongX ? 0.2 : braceLen,
              OAK_TILE_U,
              OAK_TILE_V,
              endSign * 0.3,
              0,
            ),
          ),
          materials.agedOak,
        );
        const offsetFromCenter = endSign * (clearSpan / 2 - 0.26);
        brace.position.set(
          midX + (alongX ? offsetFromCenter : 0),
          by - 0.38,
          midZ + (alongX ? 0 : offsetFromCenter),
        );
        if (alongX) {
          brace.rotation.z = endSign * (Math.PI / 4);
        } else {
          brace.rotation.x = -endSign * (Math.PI / 4);
        }
        brace.castShadow = true;
        beamsGroup.add(brace);
      }

      const rigCount = rand() > 0.32 ? (rand() > 0.55 ? 2 : 1) : 0;
      for (let r = 0; r < rigCount; r++) {
        const frac = rigCount === 1 ? (rand() - 0.5) * 0.26 : r === 0 ? -0.24 : 0.24;
        const rx = midX + (alongX ? frac * clearSpan : 0);
        const rz = midZ + (alongX ? 0 : frac * clearSpan);
        const isChain = (bayIndex + t + r) % 2 === 0;
        const len = 1.05 + rand() * 0.85;
        addHangingRig(rx, by - 0.14, rz, isChain, len, !alongX);
      }

      if (t === 2 && bayIndex % 2 === 0) {
        perchPoints.push(new THREE.Vector3(midX, by + 0.18, midZ));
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
    ladder.rotation.set(tiltX, rotY, tiltZ);
    beamsGroup.add(ladder);
  }

  addWoodenLadder([-4.8, H_PODIUM, -4.15], 7.1, -0.17, 0.04, 0.12);
  addWoodenLadder([5.05, H_PODIUM, -1.95], 6.8, 0.02, -0.16, Math.PI / 2 - 0.08);
  addWoodenLadder([2.6, H_PODIUM + tierHeights[0] - 0.1, -4.75], 6.9, -0.12, 0.03, -0.05);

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
    torchLights,
    torchFlames,
    perchPoints,
    update: (
      elapsed: number,
      delta: number,
      windStrength: number,
      cutawayTarget: number,
      torchBaseIntensity: number,
    ) => {
      cutawayCurrent = THREE.MathUtils.damp(cutawayCurrent, cutawayTarget, 5.5, delta);
      materials.podiumCutawayStone.opacity = THREE.MathUtils.lerp(1.0, 0.08, cutawayCurrent);
      materials.podiumCutawayStone.depthWrite = cutawayCurrent < 0.25;
      cutawayWallGroup.position.y = -cutawayCurrent * 0.45;
      cutawayWallGroup.visible = cutawayCurrent < 0.96;

      const windFactor = 0.22 + windStrength * 1.45;
      for (let i = 0; i < swayingChains.length; i++) {
        const c = swayingChains[i];
        const primary = Math.sin(elapsed * c.freq + c.phase) * c.amp * windFactor;
        const gust = Math.sin(elapsed * (c.freq * 0.43) + c.phase * 1.7) * c.amp * 0.55 * windFactor;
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
