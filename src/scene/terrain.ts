import * as THREE from 'three';
import { mergeStaticByMaterial } from './mergeStatic';
import type { MaterialLibrary } from './textures';

/**
 * Deterministic road & winding hillside footpath distance helper.
 */
export function roadInfluenceAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const ang = Math.atan2(z, x);
  // Sinuous dirt track wrapping around the foot of the Butte de Montfaucon
  const ringR = 15.6 + Math.sin(ang * 4 + 0.7) * 1.3;
  const distRing = Math.abs(r - ringR);

  // Approach road from Paris: climbs the butte from the south-west to the foot of the entrance stair (+Z)
  const branchAng = 1.75;
  const bdx = Math.cos(branchAng);
  const bdz = Math.sin(branchAng);
  const along = x * bdx + z * bdz;
  const perp = Math.abs(x * -bdz + z * bdx);
  const distBranch = along > ringR - 1.0 ? perp : 999;

  const d = Math.min(distRing, distBranch);
  const roadHalfWidth = 2.6;
  if (d >= roadHalfWidth + 1.9) return 0;
  return THREE.MathUtils.smoothstep(roadHalfWidth + 1.9 - d, 0, 2.2);
}

/**
 * Continuous analytical heightfield for the prominent Butte de Montfaucon mound.
 */
/** World height of the flat plain on which the distant city stands. */
export const PARIS_PLAIN_Y = -23.0;

export function groundHeightAt(x: number, z: number): number {
  const d = Math.hypot(x * 0.88, z * 0.96);
  const moundSlope = THREE.MathUtils.smoothstep(d, 8.2, 30.0);
  const moundHeight = -6.8 * moundSlope;

  const leftKnoll =
    Math.exp(-((x + 32) * (x + 32) + (z - 12) * (z - 12)) / 380) * 3.8 +
    Math.exp(-((x + 42) * (x + 42) + (z + 6) * (z + 6)) / 520) * 2.6;

  const farHills =
    THREE.MathUtils.smoothstep(d, 55, 115) *
    (Math.sin(x * 0.028 + 0.7) * Math.cos(z * 0.025) * 3.2 +
      Math.max(0, -z - 45) * 0.065);

  const valleyDrop = -THREE.MathUtils.smoothstep(x * 0.68 + z * 0.68, 22, 92) * 16.0;

  const padMask = THREE.MathUtils.smoothstep(d, 8.0, 18.0);
  const undulation =
    (Math.sin(x * 0.06) * Math.cos(z * 0.055) * 0.95 +
      Math.sin(x * 0.14 + z * 0.1) * 0.35 +
      Math.cos(x * 0.25 - z * 0.21) * 0.12) *
    padMask;

  let h = moundHeight + (leftKnoll + valleyDrop + undulation + farHills) * padMask;
  const road = roadInfluenceAt(x, z);
  h -= road * 0.13;

  // The Seine plain under distant Paris is dead flat so the city's walls and houses sit on it
  const parisPlain =
    THREE.MathUtils.smoothstep(z, 100, 175) * THREE.MathUtils.smoothstep(Math.hypot(x, z), 150, 205);
  h += (PARIS_PLAIN_Y - h) * parisPlain;

  return Math.max(-24.5, h);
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

  ctx.fillStyle = '#d2cec5';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 3.2;
    const bright = rand() > 0.48;
    ctx.fillStyle = bright
      ? `rgba(255, 252, 245, ${0.08 + rand() * 0.14})`
      : `rgba(96, 90, 76, ${0.05 + rand() * 0.12})`;
    ctx.fillRect(x, y, r, r * (0.6 + rand() * 0.9));
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(30, 30);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  return tex;
}

/**
 * Generates a high-resolution alpha-cutout botanical sprig texture of Parisian Oak / Elm / Hornbeam
 * foliage (slender dark twigs bearing dozens of natural late-autumn olive, moss, and russet leaves).
 */
function createParisFoliageSprigTexture(
  seed: number,
  palette: [string, string, string, string],
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 512;
  const rand = mulberry32(seed);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Delicate forked woody twigs inside the leaf cluster
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#332b22';
  const cx = size * 0.5;
  const cy = size * 0.86;

  const twigTips: [number, number][] = [];
  for (let b = 0; b < 7; b++) {
    const ang = -Math.PI * 0.5 + (b - 3) * 0.34 + (rand() - 0.5) * 0.14;
    const len = size * (0.44 + rand() * 0.24);
    const mx = cx + Math.cos(ang) * len * 0.55 + (rand() - 0.5) * 28;
    const my = cy + Math.sin(ang) * len * 0.55;
    const ex = cx + Math.cos(ang) * len;
    const ey = cy + Math.sin(ang) * len;

    ctx.lineWidth = 4.2 - Math.abs(b - 3) * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.quadraticCurveTo(mx, my, ex, ey);
    ctx.stroke();

    twigTips.push([mx, my], [ex, ey]);

    // Sub-twigs
    for (const side of [-1, 1]) {
      const sang = ang + side * (0.42 + rand() * 0.32);
      const slen = len * (0.35 + rand() * 0.22);
      const sx = mx + Math.cos(sang) * slen;
      const sy = my + Math.sin(sang) * slen;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.lineTo(sx, sy);
      ctx.stroke();
      twigTips.push([(mx + sx) * 0.5, (my + sy) * 0.5], [sx, sy]);
    }
  }

  // Paint ~135 realistic individual serrated oak/elm leaves clustered naturally around twigs
  for (let i = 0; i < 145; i++) {
    const anchor = twigTips[Math.floor(rand() * twigTips.length)];
    const spread = 24 + rand() * 68;
    const theta = rand() * Math.PI * 2;
    const lx = anchor[0] + Math.cos(theta) * spread;
    const ly = anchor[1] + Math.sin(theta) * spread;
    if (lx < 26 || lx > size - 26 || ly < 22 || ly > size - 26) continue;

    const leafLen = 18 + rand() * 24;
    const leafW = leafLen * (0.42 + rand() * 0.2);
    const rot = theta + (rand() - 0.5) * 1.1;
    const col = palette[Math.floor(rand() * palette.length)];

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);

    // Subtle lobed oak/elm leaf silhouette
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(leafLen * 0.28, -leafW, leafLen * 0.72, -leafW * 0.85, leafLen, 0);
    ctx.bezierCurveTo(leafLen * 0.72, leafW * 0.85, leafLen * 0.28, leafW, 0, 0);
    ctx.closePath();
    ctx.fill();

    // Subtle dark edge & central midrib vein for botanical crispness
    ctx.strokeStyle = 'rgba(28, 25, 18, 0.35)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(leafLen * 0.88, 0);
    ctx.stroke();

    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a crossed 3-plane botanical leaf-cluster geometry with outward spherical normals
 * so canopies shade smoothly like real volume rather than harsh flat intersecting billboards.
 */
function createLeafClusterGeometry(): THREE.BufferGeometry {
  const planes: THREE.BufferGeometry[] = [];
  const angles = [0, Math.PI / 3, (Math.PI * 2) / 3];

  for (const rotY of angles) {
    const p = new THREE.PlaneGeometry(1.0, 1.0, 2, 2);
    // Gently cup each sprig card for organic 3D volume
    const pos = p.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      pos.setZ(i, -(px * px + py * py) * 0.16);
    }
    p.rotateY(rotY);
    p.rotateX((rotY - Math.PI / 3) * 0.22);
    planes.push(p);
  }

  // Merge the 3 planes manually into one compact BufferGeometry
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of planes) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : 0;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint16Array(totalIdx);

  let vOff = 0;
  let iOff = 0;
  const tmpN = new THREE.Vector3();

  for (const g of planes) {
    const pAttr = g.attributes.position;
    const uvAttr = g.attributes.uv;
    for (let i = 0; i < pAttr.count; i++) {
      const vx = pAttr.getX(i);
      const vy = pAttr.getY(i);
      const vz = pAttr.getZ(i);
      positions[(vOff + i) * 3] = vx;
      positions[(vOff + i) * 3 + 1] = vy;
      positions[(vOff + i) * 3 + 2] = vz;

      // Outward spherical canopy normal + upward sky bias for soft natural overcast lighting
      tmpN.set(vx, vy + 0.45, vz).normalize();
      normals[(vOff + i) * 3] = tmpN.x;
      normals[(vOff + i) * 3 + 1] = tmpN.y;
      normals[(vOff + i) * 3 + 2] = tmpN.z;

      uvs[(vOff + i) * 2] = uvAttr.getX(i);
      uvs[(vOff + i) * 2 + 1] = uvAttr.getY(i);
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) {
        indices[iOff + i] = g.index.getX(i) + vOff;
      }
      iOff += g.index.count;
    }
    vOff += pAttr.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

function createGrassTuftTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const rand = mulberry32(9341);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  const palette = ['#aba987', '#bbb593', '#9c9d7c', '#c5bc9c', '#929577'];

  for (let i = 0; i < 130; i++) {
    const baseX = size * 0.5 + (rand() - 0.5) * size * 0.42;
    const baseY = size * 0.99;
    const lean = (rand() - 0.5) * size * 0.55;
    const tipX = baseX + lean;
    const tipY = baseY - size * (0.4 + rand() * 0.58);
    const ctrlX = baseX + lean * 0.35;
    const ctrlY = baseY - size * (0.25 + rand() * 0.3);

    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
    ctx.lineWidth = 1.0 + rand() * 1.6;
    ctx.strokeStyle = palette[Math.floor(rand() * palette.length)];
    ctx.globalAlpha = 0.72 + rand() * 0.28;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  return tex;
}

type ParisTreeSpecies = 'oak' | 'elm' | 'poplar' | 'bareHawthorn';

interface LeafPlacement {
  pos: THREE.Vector3;
  scale: number;
  rotY: number;
  rotX: number;
  tintHex: number;
}

/**
 * Builds an authentic Île-de-France / Parisian countryside tree:
 * - Multi-order tapered, curved bark trunk + buttress roots + primary limbs + fine terminal twigs
 * - Collects botanical leaf-cluster placements around outer branch tips (zero blobby spheres!)
 */
function buildParisianTree(
  species: ParisTreeSpecies,
  seed: number,
  worldX: number,
  worldY: number,
  worldZ: number,
  scale: number,
  barkMat: THREE.MeshStandardMaterial,
  leafPlacements: LeafPlacement[],
): THREE.Group {
  const rand = mulberry32(seed);
  const tree = new THREE.Group();
  tree.position.set(worldX, worldY, worldZ);
  const treeYaw = rand() * Math.PI * 2;
  tree.rotation.y = treeYaw;

  const isPoplar = species === 'poplar';
  const isBare = species === 'bareHawthorn';

  const trunkH = isPoplar
    ? (8.8 + rand() * 3.2) * scale
    : isBare
      ? (4.2 + rand() * 1.8) * scale
      : (5.2 + rand() * 2.2) * scale;
  const baseRadius = isPoplar ? 0.3 * scale : isBare ? 0.3 * scale : 0.46 * scale;
  const leanX = (rand() - 0.35) * (isPoplar ? 0.35 : 0.95) * scale;
  const leanZ = (rand() - 0.5) * (isPoplar ? 0.35 : 0.85) * scale;

  // Main curved tapered trunk
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.35, 0),
    new THREE.Vector3(leanX * 0.28, trunkH * 0.32, leanZ * 0.25),
    new THREE.Vector3(leanX * 0.72, trunkH * 0.68, leanZ * 0.62),
    new THREE.Vector3(leanX, trunkH, leanZ),
  ]);
  const trunkGeo = new THREE.TubeGeometry(trunkCurve, 16, baseRadius, 11, false);
  const tPos = trunkGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const py = tPos.getY(i);
    const t = THREE.MathUtils.clamp(py / trunkH, 0, 1);
    const center = trunkCurve.getPoint(t);
    const flare = t < 0.2 ? 1.0 + (0.2 - t) * 4.2 : 1.0;
    const taper = THREE.MathUtils.lerp(1.0, isPoplar ? 0.22 : 0.34, t) * flare;
    tPos.setXYZ(
      i,
      center.x + (tPos.getX(i) - center.x) * taper,
      py,
      center.z + (tPos.getZ(i) - center.z) * taper,
    );
  }
  trunkGeo.computeVertexNormals();
  const trunk = new THREE.Mesh(trunkGeo, barkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  tree.add(trunk);

  // Flared surface buttress roots anchoring tree naturally into hill soil
  for (let r = 0; r < 4; r++) {
    const a = (r / 4) * Math.PI * 2 + rand() * 0.55;
    const rLen = (0.75 + rand() * 0.45) * scale;
    const rootCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.55 * scale, 0),
      new THREE.Vector3(Math.cos(a) * rLen * 0.52, 0.14 * scale, Math.sin(a) * rLen * 0.52),
      new THREE.Vector3(Math.cos(a) * rLen, -0.25 * scale, Math.sin(a) * rLen),
    ]);
    const rMesh = new THREE.Mesh(new THREE.TubeGeometry(rootCurve, 5, baseRadius * 0.45, 5, false), barkMat);
    tree.add(rMesh);
  }

  // Helper to record world-space leaf clusters with species-authentic tinting
  const localToWorld = (localPt: THREE.Vector3): THREE.Vector3 => {
    const cos = Math.cos(treeYaw);
    const sin = Math.sin(treeYaw);
    return new THREE.Vector3(
      worldX + localPt.x * cos + localPt.z * sin,
      worldY + localPt.y,
      worldZ - localPt.x * sin + localPt.z * cos,
    );
  };

  const pickLeafTint = (): number => {
    const c = new THREE.Color();
    if (species === 'poplar') {
      c.setHex(0x9ca074).offsetHSL((rand() - 0.5) * 0.04, (rand() - 0.5) * 0.1, (rand() - 0.5) * 0.14);
    } else if (species === 'elm') {
      c.setHex(0x8c8d64).offsetHSL((rand() - 0.5) * 0.05, (rand() - 0.5) * 0.1, (rand() - 0.5) * 0.16);
    } else {
      // Classic Parisian Oak (Chêne) — muted late-autumn olive, russet bronze & mossy green
      c.setHex(rand() > 0.35 ? 0x84825c : 0x9b8259).offsetHSL(
        (rand() - 0.5) * 0.04,
        (rand() - 0.5) * 0.08,
        (rand() - 0.5) * 0.14,
      );
    }
    return c.getHex();
  };

  // Multi-order spreading limbs & fine crooked terminal twigs
  const primaryCount = isPoplar ? 11 : isBare ? 7 : 8;
  for (let b = 0; b < primaryCount; b++) {
    const tStart = isPoplar
      ? 0.24 + (b / primaryCount) * 0.7
      : 0.4 + (b / primaryCount) * 0.56;
    const origin = trunkCurve.getPoint(Math.min(0.98, tStart));
    const az = b * 2.39996 + rand() * 0.45; // golden angle phyllotaxis!

    const spreadLen = isPoplar
      ? (1.05 + (1.0 - tStart) * 1.15) * scale
      : (2.3 + rand() * 2.1) * scale * (1.2 - tStart * 0.48);
    const rise = isPoplar
      ? (2.1 + rand() * 1.3) * scale
      : (1.0 + rand() * 1.35) * scale;

    const mid = new THREE.Vector3(
      origin.x + Math.cos(az) * spreadLen * 0.54,
      origin.y + rise * 0.62,
      origin.z + Math.sin(az) * spreadLen * 0.54,
    );
    const tip = new THREE.Vector3(
      origin.x + Math.cos(az) * spreadLen,
      origin.y + rise,
      origin.z + Math.sin(az) * spreadLen,
    );

    const bCurve = new THREE.CatmullRomCurve3([origin, mid, tip]);
    const bRadius = baseRadius * (isPoplar ? 0.26 : 0.44) * (1.15 - tStart * 0.5);
    const bMesh = new THREE.Mesh(new THREE.TubeGeometry(bCurve, 8, Math.max(0.035, bRadius), 7, false), barkMat);
    bMesh.castShadow = true;
    tree.add(bMesh);

    // Secondary & tertiary crooked twigs (especially expressive on bare ridge hawthorns/oaks!)
    const subCount = isBare ? 3 : 2;
    for (let s = 0; s < subCount; s++) {
      const sOrigin = s === 0 ? mid : tip.clone().lerp(mid, 0.35);
      const sAz = az + (s % 2 === 0 ? 1 : -1) * (0.48 + rand() * 0.55);
      const sLen = spreadLen * (0.42 + rand() * 0.32);
      const sRise = rise * (0.38 + rand() * 0.42);
      const sTip = new THREE.Vector3(
        sOrigin.x + Math.cos(sAz) * sLen,
        sOrigin.y + sRise,
        sOrigin.z + Math.sin(sAz) * sLen,
      );
      const sCurve = new THREE.CatmullRomCurve3([
        sOrigin,
        sOrigin.clone().lerp(sTip, 0.5).add(new THREE.Vector3(0, 0.18 * scale, 0)),
        sTip,
      ]);
      const sMesh = new THREE.Mesh(
        new THREE.TubeGeometry(sCurve, 4, Math.max(0.018, bRadius * 0.48), 4, false),
        barkMat,
      );
      tree.add(sMesh);

      if (isBare) {
        // Fine gnarled winter end-twigs matching the dead silhouette tree on the left ridge!
        for (const side of [-1, 1]) {
          const tAz = sAz + side * (0.55 + rand() * 0.4);
          const tEnd = new THREE.Vector3(
            sTip.x + Math.cos(tAz) * sLen * 0.52,
            sTip.y + (0.28 + rand() * 0.45) * scale,
            sTip.z + Math.sin(tAz) * sLen * 0.52,
          );
          const twigMesh = new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3([sTip, tEnd]), 3, 0.014 * scale, 4, false),
            barkMat,
          );
          tree.add(twigMesh);
        }
      } else {
        // Populate lush, airy Parisian botanical leaf sprigs around branch tips
        const clustersHere = isPoplar ? 3 : 5;
        for (let k = 0; k < clustersHere; k++) {
          const offset = new THREE.Vector3(
            (rand() - 0.5) * 1.15 * scale,
            (rand() - 0.3) * 0.85 * scale,
            (rand() - 0.5) * 1.15 * scale,
          );
          leafPlacements.push({
            pos: localToWorld(sTip.clone().add(offset)),
            scale: (isPoplar ? 1.6 : 2.45) * scale * (0.78 + rand() * 0.5),
            rotY: rand() * Math.PI * 2,
            rotX: (rand() - 0.5) * 0.45,
            tintHex: pickLeafTint(),
          });
        }
      }
    }

    // Inner crown fill at the limb midpoint so the canopy reads as a volume, not a ring of cards
    if (!isBare && !isPoplar) {
      leafPlacements.push({
        pos: localToWorld(mid.clone().add(new THREE.Vector3(0, 0.45 * scale, 0))),
        scale: 2.1 * scale * (0.8 + rand() * 0.4),
        rotY: rand() * Math.PI * 2,
        rotX: (rand() - 0.5) * 0.4,
        tintHex: pickLeafTint(),
      });
    }

    // Crown apex leaf sprigs
    if (!isBare) {
      leafPlacements.push({
        pos: localToWorld(tip),
        scale: (isPoplar ? 1.7 : 2.7) * scale * (0.82 + rand() * 0.4),
        rotY: rand() * Math.PI * 2,
        rotX: (rand() - 0.5) * 0.35,
        tintHex: pickLeafTint(),
      });
    }
  }

  // Crown top tip foliage for oaks, elms & slender poplars
  if (!isBare) {
    const crownTop = trunkCurve.getPoint(1);
    for (let k = 0; k < (isPoplar ? 4 : 3); k++) {
      leafPlacements.push({
        pos: localToWorld(
          crownTop.clone().add(
            new THREE.Vector3(
              (rand() - 0.5) * (isPoplar ? 0.8 : 1.8) * scale,
              (0.4 + rand() * 1.1) * scale,
              (rand() - 0.5) * (isPoplar ? 0.8 : 1.8) * scale,
            ),
          ),
        ),
        scale: (isPoplar ? 1.5 : 2.3) * scale * (0.85 + rand() * 0.35),
        rotY: rand() * Math.PI * 2,
        rotX: (rand() - 0.5) * 0.3,
        tintHex: pickLeafTint(),
      });
    }
  }

  return tree;
}

export interface TerrainBuildResult {
  group: THREE.Group;
  groundMaterial: THREE.MeshStandardMaterial;
  roadMaterial: THREE.MeshStandardMaterial;
  /** Disposes terrain textures not referenced by `used` (e.g. procedural maps replaced by PBR). */
  pruneUnusedTextures: (used: ReadonlySet<THREE.Texture>) => void;
  dispose: () => void;
}

function createRoadAlphaTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 8;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0.0, '#000000');
  grad.addColorStop(0.16, '#ffffff');
  grad.addColorStop(0.84, '#ffffff');
  grad.addColorStop(1.0, '#000000');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

function ringRadiusAt(ang: number): number {
  return 15.6 + Math.sin(ang * 4 + 0.7) * 1.3;
}

/**
 * Builds a single ribbon mesh following the ring track around the mound plus its
 * south-west approach branch, draped a few centimetres above the terrain.
 */
function buildRoadRibbonGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const halfW = 2.25;
  const ROAD_LIFT = 0.085;

  interface StripCenter {
    x: number;
    z: number;
    nx: number;
    nz: number;
  }

  const pushStrip = (centers: StripCenter[], vScale: number, vTotal?: number) => {
    const startVert = positions.length / 3;
    let cum = 0;
    for (let i = 0; i < centers.length; i++) {
      const c = centers[i];
      if (i > 0) {
        cum += Math.hypot(c.x - centers[i - 1].x, c.z - centers[i - 1].z);
      }
      const v =
        vTotal !== undefined
          ? (i / (centers.length - 1)) * vTotal
          : cum / vScale;
      const lx = c.x + c.nx * halfW;
      const lz = c.z + c.nz * halfW;
      const rx = c.x - c.nx * halfW;
      const rz = c.z - c.nz * halfW;
      positions.push(
        lx,
        groundHeightAt(lx, lz) + ROAD_LIFT,
        lz,
        rx,
        groundHeightAt(rx, rz) + ROAD_LIFT,
        rz,
      );
      uvs.push(0, v, 1, v);
    }
    for (let i = 0; i < centers.length - 1; i++) {
      const a = startVert + i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  };

  // 1. Closed sinuous ring around the foot of the mound
  const ringSegments = 180;
  const ringCenters: StripCenter[] = [];
  let ringLen = 0;
  let prevX = 0;
  let prevZ = 0;
  for (let i = 0; i <= ringSegments; i++) {
    const ang = (i / ringSegments) * Math.PI * 2;
    const r = ringRadiusAt(ang);
    const cx = Math.cos(ang) * r;
    const cz = Math.sin(ang) * r;
    ringCenters.push({ x: cx, z: cz, nx: Math.cos(ang), nz: Math.sin(ang) });
    if (i > 0) ringLen += Math.hypot(cx - prevX, cz - prevZ);
    prevX = cx;
    prevZ = cz;
  }
  pushStrip(ringCenters, 3.2, Math.max(1, Math.round(ringLen / 3.2)));

  // 2. Approach road from Paris (south-west, towards +Z) reaching the entrance stair; calvary stands beside it
  const branchAng = 1.75;
  const dx = Math.cos(branchAng);
  const dz = Math.sin(branchAng);
  const branchStart = ringRadiusAt(branchAng) - 0.6;
  const branchCenters: StripCenter[] = [];
  const branchSamples = 40;
  for (let i = 0; i <= branchSamples; i++) {
    const t = branchStart + (i / branchSamples) * 72;
    branchCenters.push({ x: dx * t, z: dz * t, nx: dz, nz: -dx });
  }
  pushStrip(branchCenters, 3.2);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('uv1', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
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
  const terrainSize = 760;
  const segments = 300;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segments, segments);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const rand = mulberry32(2026);

  const grassOlive = new THREE.Color('#687251');
  const grassDry = new THREE.Color('#8c8768');
  const plowedSoil = new THREE.Color('#7f725d');
  const dirtRoad = new THREE.Color('#a08c70');
  const dirtRut = new THREE.Color('#6c5c48');
  const limestoneSoil = new THREE.Color('#a29c8d');
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = groundHeightAt(x, z);
    posAttr.setY(i, y);

    const road = roadInfluenceAt(x, z);
    const noise =
      Math.sin(x * 0.11 + z * 0.07) * 0.5 + Math.cos(x * 0.23 - z * 0.18) * 0.5;

    tmpColor.copy(grassOlive).lerp(grassDry, THREE.MathUtils.clamp(noise * 0.5 + 0.45, 0, 1));

    // Irregular dry-grass / exposed-lime patches break up the hillside
    const patchA = Math.sin(x * 0.33 + z * 0.21) * Math.cos(x * 0.17 - z * 0.29);
    const patchB = Math.sin(x * 0.71 - z * 0.53) * 0.5 + Math.cos(z * 0.41 + x * 0.19) * 0.5;
    const grassPatch = THREE.MathUtils.smoothstep(patchA * 0.65 + patchB * 0.35, 0.05, 0.72);
    tmpColor.lerp(grassOlive, 1 - grassPatch * 0.62);
    tmpColor.lerp(grassDry, grassPatch * 0.24);

    if (z > 24 && z < 66 && x > -18 && x < 42) {
      const furrow = Math.sin((x + z * 0.45) * 1.15) * 0.5 + 0.5;
      tmpColor.lerp(plowedSoil, 0.35 + furrow * 0.25);
    }

    const distCenter = Math.hypot(x, z);
    const rockyFactor =
      (1 - THREE.MathUtils.smoothstep(distCenter, 7.5, 16.0)) * 0.48 +
      THREE.MathUtils.smoothstep(y, -2.5, 0.5) * 0.22;
    tmpColor.lerp(limestoneSoil, THREE.MathUtils.clamp(rockyFactor, 0, 0.62));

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
  terrainGeo.setAttribute('uv1', terrainGeo.attributes.uv);
  terrainGeo.computeVertexNormals();
  ownedGeos.push(terrainGeo);

  const detailTex = createTerrainDetailTexture(renderer.capabilities.getMaxAnisotropy());
  ownedTex.push(detailTex);

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: detailTex,
    bumpMap: detailTex,
    bumpScale: 0.35,
    roughness: 0.98,
    metalness: 0.0,
  });
  ownedMats.push(terrainMat);

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // Dedicated scanned-texture ribbon for the winding dirt road (soft alpha edges)
  const roadGeo = buildRoadRibbonGeometry();
  ownedGeos.push(roadGeo);
  const roadAlphaTex = createRoadAlphaTexture();
  ownedTex.push(roadAlphaTex);
  const roadMat = new THREE.MeshStandardMaterial({
    color: 0x9e8c74,
    alphaMap: roadAlphaTex,
    transparent: true,
    opacity: 1.0,
    roughness: 0.97,
    metalness: 0.0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  ownedMats.push(roadMat);
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  roadMesh.renderOrder = 1;
  group.add(roadMesh);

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

  const rockCount = 130;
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
    [13.0, -10.5, 2.1],
    [17.5, -6.0, 1.55],
    [9.5, -14.5, 1.15],
    [-17.0, -2.0, 1.5],
    [-21.5, -15.5, 1.25],
  ];

  for (const [rx, rz, rs] of heroRocks) {
    const ry = groundHeightAt(rx, rz);
    dummy.position.set(rx, ry + rs * 0.14, rz);
    dummy.rotation.set(rand() * 0.4, rand() * Math.PI * 2, rand() * 0.4);
    dummy.scale.set(rs * (0.9 + rand() * 0.45), rs * (0.55 + rand() * 0.35), rs * (0.8 + rand() * 0.45));
    dummy.updateMatrix();
    rockInstances.setMatrixAt(rockIdx, dummy.matrix);
    cTmp.setHex(0xb8b3a5).offsetHSL(0, 0, (rand() - 0.5) * 0.08);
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
    cTmp.setHex(0xaca698).offsetHSL(0, 0, (rand() - 0.5) * 0.1);
    rockInstances.setColorAt(rockIdx, cTmp);
    rockIdx++;
  }
  rockInstances.instanceMatrix.needsUpdate = true;
  if (rockInstances.instanceColor) rockInstances.instanceColor.needsUpdate = true;
  rockInstances.computeBoundingSphere();
  group.add(rockInstances);

  // 3. Instanced botanical wild meadow grass & low Parisian hawthorn shrubs (using crossed leaf cards!)
  const leafClusterGeo = createLeafClusterGeometry();
  ownedGeos.push(leafClusterGeo);

  const leafSprigTex = createParisFoliageSprigTexture(
    1480,
    ['#a9a77a', '#b7b48c', '#c0b386', '#9c9876'],
    renderer.capabilities.getMaxAnisotropy(),
  );
  ownedTex.push(leafSprigTex);

  const leafCardMat = new THREE.MeshStandardMaterial({
    map: leafSprigTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.9,
    metalness: 0.0,
  });
  ownedMats.push(leafCardMat);

  // 4. Authentic Île-de-France / Parisian Trees (Oaks, Elms, Tall Lombardy Poplars, & Gnarled Ridge Hawthorns)
  const leafPlacements: LeafPlacement[] = [];

  const parisTrees: [ParisTreeSpecies, number, number, number][] = [
    // Iconic windswept bare/late-fall gnarled oak & hawthorn on the left rocky slope (matching reference!)
    ['bareHawthorn', -32.5, 13.5, 1.18],
    ['bareHawthorn', -37.5, 8.5, 0.85],
    ['bareHawthorn', 20.0, -1.5, 0.92],
    ['bareHawthorn', 24.5, -10.5, 0.8],
    ['bareHawthorn', 17.5, -15.0, 0.72],
    // Broad Parisian Oaks (Chênes) & Elms (Ormes) framing the valley slopes & crossroads
    ['oak', -26.5, 27.0, 1.12],
    ['elm', -38.0, -11.0, 1.05],
    ['oak', -20.0, 33.5, 0.8],
    ['oak', 33.0, -25.0, 1.08],
    ['bareHawthorn', 37.5, -14.5, 0.82],
    ['elm', 25.0, 31.0, 1.12],
    ['oak', -46.0, 23.0, 1.25],
    ['elm', -14.0, -40.0, 1.15],
    ['oak', 14.0, -45.0, 1.1],
    // Iconic slender Parisian Lombardy Poplars (Peupliers) bordering the lower plain & Saint-Louis gardens
    ['poplar', 41.0, 36.0, 1.12],
    ['poplar', 45.5, 31.5, 1.04],
    ['poplar', 48.0, 44.0, 1.18],
    ['poplar', 14.0, 46.0, 1.05],
    ['poplar', -34.0, -34.0, 1.15],
    ['poplar', -29.0, -39.0, 1.02],
    ['poplar', 26.0, -38.0, 1.08],
  ];

  parisTrees.forEach(([species, tx, tz, sc], idx) => {
    const ty = groundHeightAt(tx, tz);
    const tree = buildParisianTree(
      species,
      1100 + idx * 53,
      tx,
      ty,
      tz,
      sc,
      materials.treeBark,
      leafPlacements,
    );
    // Trunk, roots, limbs and twigs share one bark material: collapse ~30–75 draw calls into 1
    ownedGeos.push(...mergeStaticByMaterial(tree));
    group.add(tree);
  });

  // Add low windswept hillside brambles & hawthorn shrubs along slopes & limestone outcrops
  let shrubCount = 0;
  let guard = 0;
  while (shrubCount < 160 && guard < 1600) {
    guard++;
    const angle = rand() * Math.PI * 2;
    const dist = 10.2 + rand() * 50;
    const sx = Math.cos(angle) * dist;
    const sz = Math.sin(angle) * dist;
    if (roadInfluenceAt(sx, sz) > 0.34) continue;
    if (Math.abs(sx) < 9.0 && sz > -11.8 && sz < 7.8) continue;

    const sy = groundHeightAt(sx, sz);
    const sc = 0.45 + rand() * 0.95;
    cTmp.setHex(0xb6b08a).offsetHSL((rand() - 0.5) * 0.05, (rand() - 0.5) * 0.08, (rand() - 0.5) * 0.12);
    leafPlacements.push({
      pos: new THREE.Vector3(sx, sy + sc * 0.34, sz),
      scale: sc,
      rotY: rand() * Math.PI * 2,
      rotX: (rand() - 0.5) * 0.25,
      tintHex: cTmp.getHex(),
    });
    shrubCount++;
  }

  // Render ALL tree canopies & hillside shrubs in a single ultra-fast InstancedMesh!
  leafCardMat.userData.windLeaf = true;
  const foliageInst = new THREE.InstancedMesh(leafClusterGeo, leafCardMat, leafPlacements.length);
  foliageInst.castShadow = true;
  foliageInst.receiveShadow = true;

  for (let i = 0; i < leafPlacements.length; i++) {
    const lp = leafPlacements[i];
    dummy.position.copy(lp.pos);
    dummy.rotation.set(lp.rotX, lp.rotY, 0);
    dummy.scale.set(lp.scale, lp.scale * 0.88, lp.scale);
    dummy.updateMatrix();
    foliageInst.setMatrixAt(i, dummy.matrix);
    cTmp.setHex(lp.tintHex);
    foliageInst.setColorAt(i, cTmp);
  }
  foliageInst.instanceMatrix.needsUpdate = true;
  if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;
  foliageInst.computeBoundingSphere();
  group.add(foliageInst);

  // 5. Dry meadow grass tufts across the hilltop & foreground slopes
  const grassTex = createGrassTuftTexture(renderer.capabilities.getMaxAnisotropy());
  ownedTex.push(grassTex);
  const grassMat = new THREE.MeshStandardMaterial({
    map: grassTex,
    alphaTest: 0.3,
    side: THREE.DoubleSide,
    roughness: 1.0,
    metalness: 0.0,
  });
  ownedMats.push(grassMat);

  interface GrassPlacement {
    x: number;
    z: number;
    y: number;
    scale: number;
    rotY: number;
    tint: number;
  }
  const grassPalette = [0xc2b27c, 0x8e8d58, 0x6f7d48, 0xa89b6a, 0x5c6d3d];
  const grassPlacements: GrassPlacement[] = [];
  let grassGuard = 0;
  while (grassPlacements.length < 520 && grassGuard < 5000) {
    grassGuard++;
    const angle = rand() * Math.PI * 2;
    const dist = 8.8 + Math.pow(rand(), 1.4) * 30;
    const gx = Math.cos(angle) * dist;
    const gz = Math.sin(angle) * dist;
    if (roadInfluenceAt(gx, gz) > 0.22) continue;
    if (Math.abs(gx) < 8.8 && gz > -7.4 && gz < 11.5) continue;
    const gs = 0.12 + rand() * 0.36;
    const baseHex = grassPalette[Math.floor(rand() * grassPalette.length)];
    cTmp.setHex(baseHex).offsetHSL((rand() - 0.5) * 0.04, (rand() - 0.5) * 0.1, (rand() - 0.5) * 0.14);
    grassPlacements.push({
      x: gx,
      z: gz,
      y: groundHeightAt(gx, gz),
      scale: gs,
      rotY: rand() * Math.PI * 2,
      tint: cTmp.getHex(),
    });
  }

  const grassInst = new THREE.InstancedMesh(leafClusterGeo, grassMat, grassPlacements.length);
  grassInst.receiveShadow = true;
  for (let i = 0; i < grassPlacements.length; i++) {
    const gp = grassPlacements[i];
    const widthMult = 1.25 + rand() * 0.55;
    const heightMult = 0.72 + rand() * 0.68;
    dummy.position.set(gp.x, gp.y + gp.scale * heightMult * 0.26, gp.z);
    dummy.rotation.set((rand() - 0.5) * 0.28, gp.rotY, (rand() - 0.5) * 0.24);
    dummy.scale.set(gp.scale * widthMult, gp.scale * heightMult, gp.scale * widthMult);
    dummy.updateMatrix();
    grassInst.setMatrixAt(i, dummy.matrix);
    cTmp.setHex(gp.tint);
    grassInst.setColorAt(i, cTmp);
  }
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  grassInst.computeBoundingSphere();
  group.add(grassInst);

  return {
    group,
    groundMaterial: terrainMat,
    roadMaterial: roadMat,
    pruneUnusedTextures: (used: ReadonlySet<THREE.Texture>) => {
      for (let i = ownedTex.length - 1; i >= 0; i--) {
        const tex = ownedTex[i];
        if (used.has(tex)) continue;
        tex.dispose();
        ownedTex.splice(i, 1);
      }
    },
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
