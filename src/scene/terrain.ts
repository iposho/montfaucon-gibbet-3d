import * as THREE from 'three';
import type { MaterialLibrary } from './textures';

/**
 * Deterministic road & winding hillside footpath distance helper:
 * - Main Paris–Meaux cart road curving along the base of the Butte de Montfaucon
 * - Zigzagging footpath climbing straight up the mound to the monument (matching 17th-c. engraving)
 * - Branch path leading to the arched front entrance staircase (+Z)
 */
export function roadInfluenceAt(x: number, z: number): number {
  // Primary Paris–Meaux road along the base of the hill
  const mainZ =
    -18.0 +
    Math.sin(x * 0.038 + 0.3) * 5.8 +
    Math.max(0, x - 14) * 0.45 +
    Math.max(0, -x - 18) * 0.46;
  const distMain = Math.abs(z - mainZ);

  // Winding zigzag footpath climbing the mound from the lower plain (+Z/+X) up to the entrance
  let distZigzag = 999;
  if (z > 6 && z < 44) {
    const zigX = 3.2 + Math.sin((z - 8) * 0.28) * 5.2 + (z - 10) * 0.22;
    distZigzag = Math.abs(x - zigX) * 1.15;
  }

  // Secondary trail around the right/wayside cross shoulder linking front & rear roads
  const spurX = 12.8 + Math.sin(z * 0.1) * 2.4;
  const distSpur = z > -18 && z < 20 ? Math.abs(x - spurX) : 999;

  // Entry apron directly in front of the +Z portal staircase
  const distApron = Math.hypot(x * 0.72, (z - 12.0) * 0.9);

  const d = Math.min(distMain, distZigzag, distSpur, distApron * 0.85);
  const roadHalfWidth = 2.45;
  if (d >= roadHalfWidth + 1.9) return 0;
  return THREE.MathUtils.smoothstep(roadHalfWidth + 1.9 - d, 0, 2.2);
}

/**
 * Continuous analytical heightfield for the prominent Butte de Montfaucon mound
 * surrounded by rolling Parisian plains, agricultural fields, and the Seine valley.
 * Monument pad around (0, 0) stays flat at y = 0 so the masonry podium sits flush.
 */
export function groundHeightAt(x: number, z: number): number {
  // Elliptical distance from summit center
  const d = Math.hypot(x * 0.88, z * 0.96);

  // Distinct raised Butte de Montfaucon mound: flat crest (d < 8.5m), steep natural talus slope
  // descending ~6.8m to the surrounding rolling plain (matching Chastillon's 17th-c. engraving!)
  const moundSlope = THREE.MathUtils.smoothstep(d, 8.2, 30.0);
  const moundHeight = -6.8 * moundSlope;

  // Gentle secondary rocky knoll on the left ridge (-X, +Z) for foreground depth
  const leftKnoll =
    Math.exp(-((x + 32) * (x + 32) + (z - 12) * (z - 12)) / 380) * 3.8 +
    Math.exp(-((x + 42) * (x + 42) + (z + 6) * (z + 6)) / 520) * 2.6;

  // Far rolling Belleville hills rising gently behind Montfaucon (-Z) and in the far east
  const farHills =
    THREE.MathUtils.smoothstep(d, 55, 115) *
    (Math.sin(x * 0.028 + 0.7) * Math.cos(z * 0.025) * 3.2 +
      Math.max(0, -z - 45) * 0.065);

  // Slight further valley drop toward Paris & Hôpital Saint-Louis (+X, +Z)
  const valleyDrop = -THREE.MathUtils.smoothstep(x * 0.68 + z * 0.68, 26, 88) * 3.2;

  // Fine organic terrain undulation suppressed on the flat monument pad
  const padMask = THREE.MathUtils.smoothstep(d, 8.0, 18.0);
  const undulation =
    (Math.sin(x * 0.06) * Math.cos(z * 0.055) * 0.95 +
      Math.sin(x * 0.14 + z * 0.1) * 0.35 +
      Math.cos(x * 0.25 - z * 0.21) * 0.12) *
    padMask;

  let h = moundHeight + (leftKnoll + valleyDrop + undulation + farHills) * padMask;

  // Subtle recessed wheel ruts on cart roads
  const road = roadInfluenceAt(x, z);
  h -= road * 0.13;

  return Math.max(-10.8, h);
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

function createTerrainDetailTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const rand = mulberry32(771);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#8b8779';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 3.2;
    const bright = rand() > 0.48;
    ctx.fillStyle = bright
      ? `rgba(218, 212, 196, ${0.06 + rand() * 0.12})`
      : `rgba(42, 39, 30, ${0.07 + rand() * 0.14})`;
    ctx.fillRect(x, y, r, r * (0.6 + rand() * 0.9));
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(30, 30);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(maxAnisotropy, 16);
  return tex;
}

/**
 * Builds a gnarly windswept medieval hilltop tree as a multi-part THREE.Group.
 */
function createWindsweptTree(
  seed: number,
  scale: number,
  barkMat: THREE.MeshStandardMaterial,
  foliageMat: THREE.MeshStandardMaterial,
  withSparseLeaves: boolean,
): THREE.Group {
  const rand = mulberry32(seed);
  const group = new THREE.Group();

  const leanX = (rand() - 0.3) * 0.7;
  const leanZ = (rand() - 0.5) * 0.6;
  const height = (3.8 + rand() * 2.2) * scale;

  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.25, 0),
    new THREE.Vector3(leanX * 0.35, height * 0.35, leanZ * 0.3),
    new THREE.Vector3(leanX * 0.8, height * 0.72, leanZ * 0.7),
    new THREE.Vector3(leanX * 1.15, height, leanZ),
  ]);
  const trunkGeo = new THREE.TubeGeometry(trunkCurve, 10, 0.24 * scale, 7, false);
  const pos = trunkGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    const t = THREE.MathUtils.clamp(py / height, 0, 1);
    const center = trunkCurve.getPoint(t);
    const taper = THREE.MathUtils.lerp(1.35, 0.35, t);
    pos.setXYZ(
      i,
      center.x + (pos.getX(i) - center.x) * taper,
      py,
      center.z + (pos.getZ(i) - center.z) * taper,
    );
  }
  trunkGeo.computeVertexNormals();
  const trunk = new THREE.Mesh(trunkGeo, barkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  for (let r = 0; r < 4; r++) {
    const angle = (r / 4) * Math.PI * 2 + rand() * 0.5;
    const rootCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.45 * scale, 0),
      new THREE.Vector3(Math.cos(angle) * 0.42 * scale, 0.12 * scale, Math.sin(angle) * 0.42 * scale),
      new THREE.Vector3(Math.cos(angle) * 0.85 * scale, -0.22 * scale, Math.sin(angle) * 0.85 * scale),
    ]);
    const rootMesh = new THREE.Mesh(new THREE.TubeGeometry(rootCurve, 5, 0.1 * scale, 5, false), barkMat);
    group.add(rootMesh);
  }

  const branchCount = 5 + Math.floor(rand() * 3);
  for (let b = 0; b < branchCount; b++) {
    const tStart = 0.48 + (b / branchCount) * 0.46;
    const origin = trunkCurve.getPoint(Math.min(0.98, tStart));
    const az = b * 2.39996 + rand() * 0.5;
    const len = (1.6 + rand() * 1.5) * scale * (1.15 - tStart * 0.4);
    const rise = (0.7 + rand() * 0.9) * scale;

    const mid = new THREE.Vector3(
      origin.x + Math.cos(az) * len * 0.55,
      origin.y + rise * 0.65,
      origin.z + Math.sin(az) * len * 0.55,
    );
    const tip = new THREE.Vector3(
      origin.x + Math.cos(az) * len,
      origin.y + rise,
      origin.z + Math.sin(az) * len,
    );

    const bCurve = new THREE.CatmullRomCurve3([origin, mid, tip]);
    const bGeo = new THREE.TubeGeometry(bCurve, 6, 0.08 * scale * (1.2 - tStart * 0.5), 5, false);
    const bMesh = new THREE.Mesh(bGeo, barkMat);
    bMesh.castShadow = true;
    group.add(bMesh);

    const twigAz = az + (rand() > 0.5 ? 0.65 : -0.65);
    const twigTip = new THREE.Vector3(
      mid.x + Math.cos(twigAz) * len * 0.55,
      mid.y + rise * 0.55,
      mid.z + Math.sin(twigAz) * len * 0.55,
    );
    const twigCurve = new THREE.CatmullRomCurve3([mid, twigTip]);
    const twigMesh = new THREE.Mesh(
      new THREE.TubeGeometry(twigCurve, 4, 0.036 * scale, 4, false),
      barkMat,
    );
    group.add(twigMesh);

    if (withSparseLeaves) {
      const puffGeo = new THREE.DodecahedronGeometry((0.55 + rand() * 0.42) * scale, 1);
      const puff = new THREE.Mesh(puffGeo, foliageMat);
      puff.position.copy(tip);
      puff.scale.set(1.25, 0.72, 1.1);
      puff.castShadow = true;
      group.add(puff);
    }
  }

  return group;
}

export interface TerrainBuildResult {
  group: THREE.Group;
  dispose: () => void;
}

export function buildHilltopTerrain(
  renderer: THREE.WebGLRenderer,
  materials: MaterialLibrary,
): TerrainBuildResult {
  const group = new THREE.Group();
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTex: THREE.Texture[] = [];

  // 1. Sculpted terrain mesh extending 300m across with horizon fog falloff
  const terrainSize = 300;
  const segments = 140;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segments, segments);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const rand = mulberry32(2026);

  const grassOlive = new THREE.Color('#5a5d3f');
  const grassDry = new THREE.Color('#756d4d');
  const plowedSoil = new THREE.Color('#655844');
  const dirtRoad = new THREE.Color('#7d6c55');
  const dirtRut = new THREE.Color('#4f4232');
  const limestoneSoil = new THREE.Color('#928b7c');
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = groundHeightAt(x, z);
    posAttr.setY(i, y);

    const road = roadInfluenceAt(x, z);
    const noise =
      Math.sin(x * 0.11 + z * 0.07) * 0.5 + Math.cos(x * 0.23 - z * 0.18) * 0.5;

    // Base hillside meadow blend
    tmpColor.copy(grassOlive).lerp(grassDry, THREE.MathUtils.clamp(noise * 0.5 + 0.45, 0, 1));

    // Subtle plowed farmland furrow stripes in the plain near Hôpital Saint-Louis (matching 17th-c. engraving)
    if (z > 24 && z < 66 && x > -18 && x < 42) {
      const furrow = Math.sin((x + z * 0.45) * 1.15) * 0.5 + 0.5;
      tmpColor.lerp(plowedSoil, 0.35 + furrow * 0.25);
    }

    // Exposed chalky limestone soil on steep mound flanks & monument crest
    const distCenter = Math.hypot(x, z);
    const rockyFactor =
      (1 - THREE.MathUtils.smoothstep(distCenter, 7.5, 16.0)) * 0.48 +
      THREE.MathUtils.smoothstep(y, -2.5, 0.5) * 0.22;
    tmpColor.lerp(limestoneSoil, THREE.MathUtils.clamp(rockyFactor, 0, 0.62));

    // Dirt road + darker cartwheel ruts
    if (road > 0.01) {
      const rutWave = Math.abs(Math.sin((x + z) * 0.9)) * 0.35;
      tmpColor.lerp(dirtRoad, road * 0.85);
      tmpColor.lerp(dirtRut, road * rutWave * 0.55);
    }

    const vJitter = (rand() - 0.5) * 0.05;
    colors[i * 3] = THREE.MathUtils.clamp(tmpColor.r + vJitter, 0, 1);
    colors[i * 3 + 1] = THREE.MathUtils.clamp(tmpColor.g + vJitter, 0, 1);
    colors[i * 3 + 2] = THREE.MathUtils.clamp(tmpColor.b + vJitter, 0, 1);
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();
  ownedGeos.push(terrainGeo);

  const detailTex = createTerrainDetailTexture(renderer.capabilities.getMaxAnisotropy());
  ownedTex.push(detailTex);

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: detailTex,
    roughness: 0.96,
    metalness: 0.0,
  });
  ownedMats.push(terrainMat);

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2. Instanced limestone rock outcrops on the mound slopes & rocky ridge
  const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
  const rPos = rockGeo.attributes.position;
  for (let i = 0; i < rPos.count; i++) {
    const vx = rPos.getX(i);
    const vy = rPos.getY(i);
    const vz = rPos.getZ(i);
    const n = 1 + 0.18 * Math.sin(vx * 4.2 + vy * 3.1) + 0.12 * Math.cos(vz * 5.0);
    rPos.setXYZ(i, vx * n, vy * n * 0.65, vz * n);
  }
  rockGeo.computeVertexNormals();
  ownedGeos.push(rockGeo);

  const rockCount = 72;
  const rockInstances = new THREE.InstancedMesh(rockGeo, materials.rockStone, rockCount);
  rockInstances.castShadow = true;
  rockInstances.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  let rockIdx = 0;

  const heroRocks: [number, number, number][] = [
    [-21, 10, 1.8],
    [-25, 13.5, 2.3],
    [-28, 8.5, 1.9],
    [-17, -7.5, 1.2],
    [-15, -13.5, 1.15],
    [-24, -16, 1.65],
    [-31, 16, 2.5],
    [-13, 14, 1.05],
    [13.5, 15, 1.2],
    [20, -16, 1.0],
  ];

  for (const [rx, rz, rs] of heroRocks) {
    const ry = groundHeightAt(rx, rz);
    dummy.position.set(rx, ry + rs * 0.14, rz);
    dummy.rotation.set(rand() * 0.4, rand() * Math.PI * 2, rand() * 0.4);
    dummy.scale.set(rs * (0.9 + rand() * 0.45), rs * (0.55 + rand() * 0.35), rs * (0.8 + rand() * 0.45));
    dummy.updateMatrix();
    rockInstances.setMatrixAt(rockIdx, dummy.matrix);
    cTmp.setHex(0x9a958a).offsetHSL(0, 0, (rand() - 0.5) * 0.12);
    rockInstances.setColorAt(rockIdx, cTmp);
    rockIdx++;
  }

  while (rockIdx < rockCount) {
    const angle = rand() * Math.PI * 2;
    const dist = 11.0 + rand() * 46;
    const rx = Math.cos(angle) * dist;
    const rz = Math.sin(angle) * dist;
    if (roadInfluenceAt(rx, rz) > 0.35) continue;
    const ry = groundHeightAt(rx, rz);
    const rs = 0.25 + rand() * 0.85;
    dummy.position.set(rx, ry + rs * 0.1, rz);
    dummy.rotation.set(rand() * 0.5, rand() * Math.PI * 2, rand() * 0.5);
    dummy.scale.set(rs * (0.85 + rand() * 0.6), rs * (0.45 + rand() * 0.4), rs * (0.8 + rand() * 0.5));
    dummy.updateMatrix();
    rockInstances.setMatrixAt(rockIdx, dummy.matrix);
    cTmp.setHex(0x8e897d).offsetHSL(0, 0, (rand() - 0.5) * 0.14);
    rockInstances.setColorAt(rockIdx, cTmp);
    rockIdx++;
  }
  rockInstances.instanceMatrix.needsUpdate = true;
  if (rockInstances.instanceColor) rockInstances.instanceColor.needsUpdate = true;
  rockInstances.computeBoundingSphere();
  group.add(rockInstances);

  // 3. Instanced dry meadow grass & low heather shrubs along slopes
  const tuftGeo = new THREE.ConeGeometry(0.45, 0.72, 5, 1, true);
  tuftGeo.translate(0, 0.34, 0);
  ownedGeos.push(tuftGeo);

  const tuftMat = new THREE.MeshStandardMaterial({
    color: 0x626444,
    roughness: 0.95,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  ownedMats.push(tuftMat);

  const tuftCount = 340;
  const tuftInstances = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
  tuftInstances.receiveShadow = true;

  let tuftIdx = 0;
  let guard = 0;
  while (tuftIdx < tuftCount && guard < 1500) {
    guard++;
    const angle = rand() * Math.PI * 2;
    const dist = 9.0 + rand() * 52;
    const tx = Math.cos(angle) * dist;
    const tz = Math.sin(angle) * dist;
    if (roadInfluenceAt(tx, tz) > 0.35) continue;
    if (Math.abs(tx) < 8.6 && tz > -7.4 && tz < 11.4) continue;

    const ty = groundHeightAt(tx, tz);
    const s = 0.55 + rand() * 1.15;
    dummy.position.set(tx, ty - 0.05, tz);
    dummy.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.25);
    dummy.scale.set(s * (0.9 + rand() * 0.5), s * (0.65 + rand() * 0.6), s * (0.9 + rand() * 0.5));
    dummy.updateMatrix();
    tuftInstances.setMatrixAt(tuftIdx, dummy.matrix);
    cTmp.setHex(0x636341).offsetHSL((rand() - 0.5) * 0.04, (rand() - 0.5) * 0.08, (rand() - 0.5) * 0.14);
    tuftInstances.setColorAt(tuftIdx, cTmp);
    tuftIdx++;
  }
  tuftInstances.count = tuftIdx;
  tuftInstances.instanceMatrix.needsUpdate = true;
  if (tuftInstances.instanceColor) tuftInstances.instanceColor.needsUpdate = true;
  tuftInstances.computeBoundingSphere();
  group.add(tuftInstances);

  // 4. Gnarled windswept medieval trees around the slopes & distant plain
  const sparseFoliageMat = new THREE.MeshStandardMaterial({
    color: 0x524c34,
    roughness: 0.94,
    metalness: 0.0,
  });
  ownedMats.push(sparseFoliageMat);

  const treeSpecs: [number, number, number, boolean][] = [
    [-33, 14, 1.25, false],
    [-38, 9, 0.9, false],
    [-26, 26, 1.15, true],
    [-36, -10, 1.0, true],
    [-19, 31, 1.1, true],
    [31, -24, 1.05, true],
    [36, -15, 0.85, false],
    [24, 29, 1.15, true],
    [-44, 22, 1.35, true],
    [-12, -38, 1.2, true],
    [12, -44, 1.15, true],
  ];

  treeSpecs.forEach(([tx, tz, sc, leaves], idx) => {
    const tree = createWindsweptTree(800 + idx * 37, sc, materials.treeBark, sparseFoliageMat, leaves);
    tree.position.set(tx, groundHeightAt(tx, tz), tz);
    tree.rotation.y = idx * 1.15;
    group.add(tree);
  });

  return {
    group,
    dispose: () => {
      ownedGeos.forEach((g) => g.dispose());
      ownedMats.forEach((m) => m.dispose());
      ownedTex.forEach((t) => t.dispose());
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh && !ownedGeos.includes(obj.geometry)) {
          obj.geometry.dispose();
        }
      });
    },
  };
}
