import * as THREE from 'three';
import { mergeStaticByMaterial } from './mergeStatic';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { AtmospherePreset } from '../data/montfauconData';
import type { MaterialLibrary } from './textures';
import { groundHeightAt, PARIS_PLAIN_Y } from './terrain';
import { createClothMaps } from './proceduralSurfaces';

interface FlyingRaven {
  root: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  baseY: number;
  speed: number;
  phase: number;
  flapSpeed: number;
  bobAmp: number;
  dir: number;
}

interface PerchedRaven {
  head: THREE.Mesh;
  phase: number;
}

export interface EasterEggHandle {
  /** Invisible, finger-sized volume to raycast against. */
  hit: THREE.Object3D;
  /** Camera pose for a face close-up (world space). */
  focus: { position: [number, number, number]; target: [number, number, number]; fov: number };
  /** Starts fetching the portrait now (it otherwise loads a few seconds after start-up). */
  ensureFace: () => void;
}

export interface SurroundingsBuildResult {
  group: THREE.Group;
  skyMaterial: THREE.ShaderMaterial;
  /** The author's easter-egg monk: tap target, close-up shot and on-demand portrait loading. */
  easterEgg: EasterEggHandle | null;
  setBirdsVisible: (visible: boolean) => void;
  /** Lightning flash level 0..1 that lights up the sky dome. */
  setFlash: (value: number) => void;
  updateAtmosphere: (preset: AtmospherePreset, delta: number, immediate?: boolean) => void;
  update: (elapsed: number, delta: number, windStrength: number, cameraPos?: THREE.Vector3) => void;
  dispose: () => void;
}

/** Unit gabled roof prism: base ±1 in x (across) and z (along), ridge at y = 1 running along z. */
function createGableRoofGeometry(): THREE.BufferGeometry {
  const A = [-1, 0, -1], B = [1, 0, -1], C = [1, 0, 1], D = [-1, 0, 1], R1 = [0, 1, -1], R2 = [0, 1, 1];
  const tris: number[][][] = [
    [A, D, R2], [A, R2, R1], // west slope
    [B, R1, R2], [B, R2, C], // east slope
    [A, R1, B], // front gable
    [C, R2, D], // back gable
  ];
  const pos: number[] = [];
  const uv: number[] = [];
  const uvs: Record<string, number[]> = {
    '-1,0,-1': [0, 0], '1,0,-1': [1, 0], '1,0,1': [1, 1], '-1,0,1': [0, 1], '0,1,-1': [0.5, 0], '0,1,1': [0.5, 1],
  };
  for (const t of tris) {
    for (const v of t) {
      pos.push(v[0], v[1], v[2]);
      uv.push(...uvs[v.join(',')]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

const _smokeWhite = new THREE.Color(1, 1, 1);
/** Distant Paris is built at 1:1 inside its group and scaled up so it stays readable from afar. */
const PARIS_SCALE = 1.45;

/** The Seine bend that crosses the plain in front of the ramparts (world metres from the hill centre, angles in rad). */
const SEINE_A0 = 1.05;
const SEINE_A1 = 2.1;
const seineCenterR = (a: number): number => 203 + Math.sin(a * 3.1) * 5 + Math.sin(a * 7.3 + 1.2) * 2.5;
const seineHalfW = (a: number): number => 14 + Math.sin(a * 4.7 + 0.6) * 3 + Math.sin(a * 11.0) * 0.8;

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
 * Builds the Gothic wayside stone Calvary cross on a 3-stepped plinth beside the road fork.
 */
function buildWaysideCross(
  materials: MaterialLibrary,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Group {
  const cross = new THREE.Group();

  // Three stepped square limestone plinths
  const steps: [number, number, number][] = [
    [2.15, 0.24, 0.12],
    [1.68, 0.22, 0.35],
    [1.24, 0.2, 0.56],
  ];
  for (const [w, h, y] of steps) {
    const step = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, w)), materials.crossStone);
    step.position.y = y;
    step.castShadow = true;
    step.receiveShadow = true;
    cross.add(step);
  }

  // Moulded pedestal die with recessed cornice cap
  const die = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.76, 0.92, 0.76)), materials.crossStone);
  die.position.y = 1.12;
  die.castShadow = true;
  die.receiveShadow = true;
  cross.add(die);

  const dieCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.14, 0.92)), materials.corniceStone);
  dieCap.position.y = 1.62;
  dieCap.castShadow = true;
  cross.add(dieCap);

  // Tapered octagonal column shaft
  const shaft = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.13, 0.19, 2.25, 8)),
    materials.crossStone,
  );
  shaft.position.y = 2.8;
  shaft.castShadow = true;
  cross.add(shaft);

  // Moulded neck capital below cross arms
  const collar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.24, 0.16, 0.18, 8)),
    materials.corniceStone,
  );
  collar.position.y = 3.92;
  cross.add(collar);

  // Cross vertical & horizontal arms with Gothic trefoil/flared ends
  const vArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 1.18, 0.18)), materials.crossStone);
  vArm.position.y = 4.42;
  vArm.castShadow = true;
  cross.add(vArm);

  const hArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.98, 0.22, 0.18)), materials.crossStone);
  hArm.position.y = 4.52;
  hArm.castShadow = true;
  cross.add(hArm);

  // Carved Gothic trefoil finials on the 3 upper ends + central wheel medallion
  const finialGeo = trackGeo(new THREE.DodecahedronGeometry(0.14, 0));
  const finialPositions: [number, number, number][] = [
    [0, 5.04, 0],
    [-0.52, 4.52, 0],
    [0.52, 4.52, 0],
  ];
  for (const [fx, fy, fz] of finialPositions) {
    const f = new THREE.Mesh(finialGeo, materials.corniceStone);
    f.position.set(fx, fy, fz);
    cross.add(f);
  }

  const wheel = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.26, 0.045, 6, 16)),
    materials.crossStone,
  );
  wheel.position.y = 4.52;
  cross.add(wheel);

  return cross;
}

type ClothMaps = ReturnType<typeof createClothMaps>;

/**
 * Builds a subtle cloaked medieval traveler silhouette with wooden staff.
 * When `faceTexturePath` is supplied, adds an Easter egg monk portrait inside the hood
 * along with a Franciscan rope cincture around the waist.
 */
function buildMedievalTraveler(
  cloakColor: number,
  materials: MaterialLibrary,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  ownedMats: THREE.Material[],
  faceTexturePath?: string,
  ownedTex?: THREE.Texture[],
  cloth?: ClothMaps,
  variant = 0,
): THREE.Group {
  const person = new THREE.Group();
  const cloakMat = new THREE.MeshStandardMaterial({
    // Tint is multiplied into a neutral wool weave, so lift it a little to keep the cloak colour
    color: new THREE.Color(cloakColor).multiplyScalar(2.1),
    map: cloth?.map,
    normalMap: cloth?.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.97,
    metalness: 0.0,
  });
  ownedMats.push(cloakMat);

  // Pleated lower cloak / tunic (organic vertical fabric folds)
  const skirtGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.37, 1.24, 22, 6));
  const sPos = skirtGeo.attributes.position;
  for (let i = 0; i < sPos.count; i++) {
    const x = sPos.getX(i);
    const y = sPos.getY(i);
    const z = sPos.getZ(i);
    const ang = Math.atan2(z, x);
    const heightFactor = 1.0 - (y + 0.62) / 1.24; // deeper folds near hem
    const pleat =
      (Math.sin(ang * 7.0 + y * 0.9) * 0.022 + Math.cos(ang * 11.0 - y * 0.6) * 0.011) *
      (0.35 + heightFactor * 0.85);
    const r = Math.hypot(x, z);
    if (r > 0.01) {
      const scale = (r + pleat) / r;
      sPos.setX(i, x * scale);
      sPos.setZ(i, z * scale);
    }
  }
  skirtGeo.computeVertexNormals();
  const skirt = new THREE.Mesh(skirtGeo, cloakMat);
  skirt.position.y = 0.62;
  skirt.castShadow = true;
  skirt.receiveShadow = true;
  person.add(skirt);

  // Draped shoulder mantle / cape with broader shoulders
  const mantleGeo = trackGeo(new THREE.CylinderGeometry(0.145, 0.33, 0.44, 18, 4));
  const mPos = mantleGeo.attributes.position;
  for (let i = 0; i < mPos.count; i++) {
    const x = mPos.getX(i);
    const y = mPos.getY(i);
    const z = mPos.getZ(i);
    const ang = Math.atan2(z, x);
    const fold = Math.sin(ang * 6.0) * 0.014;
    mPos.setX(i, x * 1.12 + Math.cos(ang) * fold);
    mPos.setZ(i, z * 0.92 + Math.sin(ang) * fold);
    mPos.setY(i, y);
  }
  mantleGeo.computeVertexNormals();
  const mantle = new THREE.Mesh(mantleGeo, cloakMat);
  mantle.position.y = 1.24;
  mantle.castShadow = true;
  mantle.receiveShadow = true;
  person.add(mantle);

  // Sleek sculpted medieval hood (tapered gently toward the back-top, no puffy torus rings)
  const hoodR = faceTexturePath ? 0.165 : 0.15;
  const hoodGeo = trackGeo(new THREE.SphereGeometry(hoodR, 22, 16));
  const hPos = hoodGeo.attributes.position;
  for (let i = 0; i < hPos.count; i++) {
    let x = hPos.getX(i);
    let y = hPos.getY(i);
    let z = hPos.getZ(i);
    // Slightly narrow the sides and pull the upper back into a subtle medieval hood point
    x *= 0.92;
    y *= 1.08;
    if (z < 0) {
      z *= 1.18;
      if (y > 0) z -= y * 0.25;
    } else {
      // Gently flatten the front face plane so the portrait sits flush without clipping
      z *= 0.84;
    }
    hPos.setXYZ(i, x, y, z);
  }
  hoodGeo.computeVertexNormals();
  const hood = new THREE.Mesh(hoodGeo, cloakMat);
  // Ordinary travellers wear the hood pushed back so the face shows; the monk keeps it up around his portrait
  hood.position.set(0, faceTexturePath ? 1.54 : 1.5, faceTexturePath ? 0.01 : -0.1);
  if (!faceTexturePath && variant === 1) hood.visible = false;
  hood.castShadow = true;
  person.add(hood);

  // Subtle drooping hood tail (liripipe) down the back
  const hoodTail = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.065, 0.22, 8)), cloakMat);
  hoodTail.position.set(0, 1.48, -0.15);
  hoodTail.rotation.x = -2.25;
  hoodTail.castShadow = true;
  person.add(hoodTail);

  // Right forearm/sleeve emerging cleanly from beneath the shoulder mantle to hold the staff
  const rightSleeve = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.044, 0.058, 0.28, 10)),
    cloakMat,
  );
  rightSleeve.position.set(0.26, 1.06, 0.08);
  rightSleeve.rotation.set(0.52, 0, -0.28);
  rightSleeve.castShadow = true;
  person.add(rightSleeve);

  // Left sleeve tucked neatly beneath the mantle hem
  const leftSleeve = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.044, 0.056, 0.24, 10)),
    cloakMat,
  );
  leftSleeve.position.set(-0.23, 1.02, 0.04);
  leftSleeve.rotation.set(0.16, 0, 0.14);
  leftSleeve.castShadow = true;
  person.add(leftSleeve);

  // Hand gripping the walking staff
  const handMat = new THREE.MeshStandardMaterial({
    color: 0xb8967c,
    roughness: 0.88,
    metalness: 0.0,
  });
  ownedMats.push(handMat);
  const hand = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.038, 8, 6)), handMat);
  hand.position.set(0.29, 1.01, 0.12);
  person.add(hand);

  if (faceTexturePath) {
    // Franciscan rope cincture around the waist + hanging knotted cord
    const belt = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.215, 0.018, 6, 18)),
      materials.hempRope,
    );
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 0.96;
    person.add(belt);

    const cordHang = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.012, 0.014, 0.46, 6)),
      materials.hempRope,
    );
    cordHang.position.set(-0.12, 0.74, 0.205);
    cordHang.rotation.z = 0.08;
    person.add(cordHang);

    // The portrait (~0.7 MB) is an easter egg: it is cropped to face + cowl rim so the face fills the
    // hood opening, and it is fetched a few seconds after start-up or immediately when someone taps the monk.
    const tex = new THREE.Texture();
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.repeat.set(0.66, 0.8);
    tex.offset.set(0.17, 0.12);
    ownedTex?.push(tex);
    let faceRequested = false;
    const ensureFace = () => {
      if (faceRequested) return;
      faceRequested = true;
      new THREE.TextureLoader().load(faceTexturePath, (loaded) => {
        tex.image = loaded.image;
        tex.needsUpdate = true;
      });
    };
    person.userData.ensureFace = ensureFace;
    window.setTimeout(ensureFace, 3000);

    // Soft oval alpha so the portrait edges melt into the wool cowl
    const alphaCanvas = document.createElement('canvas');
    alphaCanvas.width = 128;
    alphaCanvas.height = 128;
    const actx = alphaCanvas.getContext('2d')!;
    const agrad = actx.createRadialGradient(64, 64, 38, 64, 64, 62);
    agrad.addColorStop(0, '#ffffff');
    agrad.addColorStop(0.78, '#ffffff');
    agrad.addColorStop(1, '#000000');
    actx.fillStyle = agrad;
    actx.fillRect(0, 0, 128, 128);
    const faceAlpha = new THREE.CanvasTexture(alphaCanvas);
    ownedTex?.push(faceAlpha);

    // A little self-illumination keeps the face readable in overcast shade and on dim phone screens
    const faceMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0x4a4a4a),
      alphaMap: faceAlpha,
      transparent: true,
      roughness: 0.9,
      metalness: 0.0,
      depthWrite: false,
    });
    ownedMats.push(faceMat);

    const faceR = 0.134;
    const faceCapGeo = trackGeo(new THREE.CircleGeometry(faceR, 32));
    const fPos = faceCapGeo.attributes.position;
    for (let i = 0; i < fPos.count; i++) {
      const fx = fPos.getX(i);
      const fy = fPos.getY(i);
      const r2 = (fx * fx + fy * fy) / (faceR * faceR);
      // Gentle convex facial curvature + subtle oval narrowing
      fPos.setXYZ(i, fx * 0.9, fy * 1.05, (1.0 - Math.min(1, r2)) * 0.026);
    }
    faceCapGeo.computeVertexNormals();
    const faceDisc = new THREE.Mesh(faceCapGeo, faceMat);
    faceDisc.position.set(0, 1.54, 0.126);
    person.add(faceDisc);

    // Rolled cowl rim framing the face
    const rim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.134, 0.021, 8, 32)), cloakMat);
    rim.scale.set(0.9, 1.07, 1);
    rim.position.set(0, 1.54, 0.118);
    rim.castShadow = true;
    person.add(rim);

    // Generous invisible hit volume so a finger tap on a phone lands (see MontfauconScene pointer pick)
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    ownedMats.push(hitMat);
    const hit = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.6, 0.6, 2.1, 8)), hitMat);
    hit.position.y = 1.0;
    person.add(hit);
    person.userData.hit = hit;

    // Faint golden ground ring: a quiet "something is here" hint that survives small phone screens
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xe8c987,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      toneMapped: false,
    });
    ownedMats.push(ringMat);
    const ring = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.62, 0.7, 48)), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.035;
    person.add(ring);
  } else {
    // Ordinary traveller: face, hair, optional beard or pilgrim hat (hood is pushed back)
    const skinTones = [0xb98c6a, 0xa57b5c, 0xc39a7a];
    const hairTones = [0x2a2018, 0x4a3a2a, 0x6b5a45];
    const skin = new THREE.MeshStandardMaterial({ color: skinTones[variant % 3], roughness: 0.85, metalness: 0 });
    const hair = new THREE.MeshStandardMaterial({ color: hairTones[variant % 3], roughness: 1, metalness: 0 });
    ownedMats.push(skin, hair);

    const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.085, 16, 12)), skin);
    head.scale.set(0.92, 1.1, 1.0);
    head.position.set(0, 1.53, 0.04);
    head.castShadow = true;
    person.add(head);

    const nose = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.014, 0.035, 6)), skin);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 1.52, 0.128);
    person.add(nose);

    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1b1612, roughness: 1, metalness: 0 });
    ownedMats.push(eyeMat);
    const eyeGeo = trackGeo(new THREE.SphereGeometry(0.01, 6, 5));
    for (const sx of [-0.032, 0.032]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(sx, 1.548, 0.113);
      person.add(eye);
    }

    const hairCap = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.093, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56)),
      hair,
    );
    hairCap.scale.set(0.95, 1.1, 1.02);
    hairCap.rotation.x = -0.3;
    hairCap.position.set(0, 1.545, 0.032);
    person.add(hairCap);

    if (variant !== 1) {
      const beard = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.066, 10, 8)), hair);
      beard.scale.set(1.0, 0.95, 0.72);
      beard.position.set(0, 1.465, 0.075);
      person.add(beard);
    }

    if (variant === 1) {
      // Wide-brimmed pilgrim's felt hat
      const felt = new THREE.MeshStandardMaterial({ color: 0x2b2622, roughness: 1, metalness: 0 });
      ownedMats.push(felt);
      const brim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.2, 0.2, 0.012, 22)), felt);
      brim.position.set(0, 1.62, 0.035);
      brim.castShadow = true;
      person.add(brim);
      const crown = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.082, 0.098, 0.12, 16)), felt);
      crown.position.set(0, 1.685, 0.035);
      crown.castShadow = true;
      person.add(crown);
    }
  }

  // Wooden walking staff held in the right hand
  const staff = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.02, 0.025, 1.72, 6)),
    materials.agedOak,
  );
  staff.position.set(0.3, 0.85, 0.12);
  staff.rotation.z = -0.05;
  staff.castShadow = true;
  person.add(staff);

  return person;
}

/**
 * Builds lived-in micro-details around the base of Montfaucon & the Paris-Meaux road:
 * - Scattered limestone rubble & chiseled stone chips along podium walls, stairs & cross
 * - Leaning weathered wooden roadside stakes/posts
 * - Abandoned spoked wooden cart wheel & broken rough-hewn planks on the slope
 */
function buildMicroDetails(
  materials: MaterialLibrary,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Group {
  const details = new THREE.Group();
  const rand = mulberry32(4921);

  // 1. Instanced limestone rubble & stone chips along podium perimeter, stairs & cross
  const rubbleCount = 96;
  const rubbleGeo = trackGeo(new THREE.DodecahedronGeometry(0.16, 0));
  const rubbleMesh = new THREE.InstancedMesh(rubbleGeo, materials.rockStone, rubbleCount);
  rubbleMesh.castShadow = false;
  rubbleMesh.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();

  for (let i = 0; i < rubbleCount; i++) {
    let rx = 0;
    let rz = 0;
    if (i < 58) {
      // Around the podium base (approx 14x12m footprint)
      const side = i % 4;
      if (side === 0) {
        rx = -7.6 + rand() * 15.2;
        rz = 6.3 + rand() * 2.4;
      } else if (side === 1) {
        rx = -7.6 + rand() * 15.2;
        rz = -6.3 - rand() * 2.4;
      } else if (side === 2) {
        rx = 7.4 + rand() * 2.3;
        rz = -6.4 + rand() * 12.8;
      } else {
        rx = -7.4 - rand() * 2.3;
        rz = -6.4 + rand() * 12.8;
      }
    } else if (i < 78) {
      // Flanking the entrance staircase footings
      const sgn = i % 2 === 0 ? 1 : -1;
      rx = sgn * (2.2 + rand() * 2.0);
      rz = -(6.8 + rand() * 5.8);
    } else {
      // Near the wayside stone cross beside the approach road (3.6, 20.5)
      const a = rand() * Math.PI * 2;
      const d = 1.4 + rand() * 2.6;
      rx = 3.6 + Math.cos(a) * d;
      rz = 20.5 + Math.sin(a) * d;
    }

    const ry = groundHeightAt(rx, rz);
    const sx = 0.55 + rand() * 1.35;
    const sy = 0.35 + rand() * 0.75;
    const sz = 0.55 + rand() * 1.35;
    dummy.position.set(rx, ry + sy * 0.04, rz);
    dummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rubbleMesh.setMatrixAt(i, dummy.matrix);

    const shade = 0.74 + rand() * 0.24;
    cTmp.setRGB(shade, shade * 0.98, shade * 0.93);
    rubbleMesh.setColorAt(i, cTmp);
  }
  rubbleMesh.instanceMatrix.needsUpdate = true;
  if (rubbleMesh.instanceColor) rubbleMesh.instanceColor.needsUpdate = true;
  details.add(rubbleMesh);

  // 2. Weathered leaning wooden roadside stakes along the Paris-Meaux track
  const stakeGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.068, 1.25, 6));
  const stakeCoords: [number, number][] = [
    [-16.2, -9.2],
    [-14.5, -14.0],
    [-9.4, -17.2],
    [-3.2, -18.5],
    [4.5, -18.2],
    [11.4, -15.6],
    [16.8, -10.4],
    [18.2, -3.5],
    [16.5, 4.8],
    [11.2, 13.8],
    [-12.5, 12.6],
  ];
  for (const [sx, sz] of stakeCoords) {
    const stake = new THREE.Mesh(stakeGeo, materials.agedOak);
    const hScale = 0.78 + rand() * 0.42;
    stake.scale.set(1, hScale, 1);
    stake.position.set(sx, groundHeightAt(sx, sz) + 0.46 * hScale, sz);
    stake.rotation.set((rand() - 0.5) * 0.28, rand() * Math.PI, (rand() - 0.5) * 0.28);
    stake.castShadow = true;
    stake.receiveShadow = true;
    details.add(stake);
  }

  // 3. Abandoned spoked medieval wooden cart wheel resting on the hillside slope
  const wheel = new THREE.Group();
  const rim = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.56, 0.052, 8, 20)),
    materials.agedOak,
  );
  rim.castShadow = true;
  rim.receiveShadow = true;
  wheel.add(rim);

  const ironTire = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.605, 0.018, 6, 20)),
    materials.wroughtIron,
  );
  wheel.add(ironTire);

  const hub = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.11, 0.12, 0.26, 10)),
    materials.agedOak,
  );
  hub.rotation.x = Math.PI / 2;
  hub.castShadow = true;
  wheel.add(hub);

  const spokeGeo = trackGeo(new THREE.CylinderGeometry(0.02, 0.024, 1.06, 6));
  for (let s = 0; s < 4; s++) {
    const spoke = new THREE.Mesh(spokeGeo, materials.agedOak);
    spoke.rotation.z = (s * Math.PI) / 4;
    spoke.castShadow = true;
    wheel.add(spoke);
  }
  const wx = -6.4;
  const wz = 22.6;
  wheel.position.set(wx, groundHeightAt(wx, wz) + 0.26, wz);
  wheel.rotation.set(1.18, 0.42, -0.3);
  details.add(wheel);

  // 4. Scattered broken weathered oak planks near the cart wheel & eastern slope
  const plankSpecs: [number, number, number, number, number, number][] = [
    [-5.6, 22.0, 1.45, 0.16, 0.05, 0.4],
    [-6.0, 22.5, 1.05, 0.14, 0.045, 1.15],
    [9.8, 8.6, 1.65, 0.18, 0.055, -0.55],
    [10.4, 9.2, 1.15, 0.15, 0.05, 0.72],
    [9.4, 9.5, 0.9, 0.14, 0.045, 1.9],
  ];
  for (const [px, pz, len, w, thick, rotY] of plankSpecs) {
    const plank = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(len, thick, w)),
      materials.agedOak,
    );
    plank.position.set(px, groundHeightAt(px, pz) + thick * 0.45, pz);
    plank.rotation.set((rand() - 0.5) * 0.14, rotY, (rand() - 0.5) * 0.14);
    plank.castShadow = true;
    plank.receiveShadow = true;
    details.add(plank);
  }

  return details;
}

/**
 * Procedural West-facade elevation of Notre-Dame de Paris (15.2 m x 27.8 m in scene units):
 * three pointed portals with archivolts and gables, Gallery of Kings, Great Rose, paired lancets,
 * Grand Gallery arcade and louvered belfry openings. Transparent (alpha-tested) between the towers
 * above the Grand Gallery, where the real facade is open to the nave roof.
 */
function createNotreDameFacadeTexture(): THREE.CanvasTexture {
  const S = 64; // px per metre
  const W = Math.round(15.2 * S);
  const H = Math.round(27.8 * S);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const rnd = mulberry32(1163);
  const X = (m: number) => (m + 7.6) * S;
  const Y = (m: number) => (27.8 - m) * S;

  // --- Weathered limestone ground with soot gradient ---
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#bdb5a3');
  g.addColorStop(0.55, '#b0a896');
  g.addColorStop(1, '#8f8777');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 3200; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(40,34,26,0.06)' : 'rgba(255,248,230,0.05)';
    ctx.fillRect(rnd() * W, rnd() * H, 6 + rnd() * 30, 3 + rnd() * 10);
  }
  // Ashlar courses
  ctx.strokeStyle = 'rgba(50,44,36,0.16)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 27.8; y += 0.46) {
    ctx.beginPath();
    ctx.moveTo(0, Y(y));
    ctx.lineTo(W, Y(y));
    ctx.stroke();
    for (let x = -7.6 + rnd() * 0.9; x < 7.6; x += 0.7 + rnd() * 0.9) {
      ctx.beginPath();
      ctx.moveTo(X(x), Y(y));
      ctx.lineTo(X(x), Y(y + 0.46));
      ctx.stroke();
    }
  }
  // Vertical soot streaks under ledges
  for (let i = 0; i < 70; i++) {
    const x = rnd() * W;
    const y = rnd() * H * 0.8;
    const grd = ctx.createLinearGradient(0, y, 0, y + 160 + rnd() * 260);
    grd.addColorStop(0, 'rgba(30,26,20,0.16)');
    grd.addColorStop(1, 'rgba(30,26,20,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(x, y, 3 + rnd() * 9, 420);
  }

  // --- Vertical buttress strips ---
  for (const bx of [-7.15, -2.2, 2.2, 7.15]) {
    ctx.fillStyle = 'rgba(214,206,188,0.55)';
    ctx.fillRect(X(bx - 0.45), 0, 0.9 * S, H);
    ctx.fillStyle = 'rgba(30,26,20,0.28)';
    ctx.fillRect(X(bx - 0.45), 0, 3, H);
    ctx.fillRect(X(bx + 0.45) - 3, 0, 3, H);
  }

  // Helper: pointed (lancet) arch path
  const pointedArch = (cx: number, w: number, baseY: number, springY: number, apexY: number) => {
    const l = X(cx - w / 2);
    const r = X(cx + w / 2);
    const rise = springY - apexY; // canvas px (apex is above spring => smaller y)
    ctx.beginPath();
    ctx.moveTo(l, baseY);
    ctx.lineTo(l, springY);
    ctx.bezierCurveTo(l, springY + rise * 0.62, X(cx - w * 0.1), apexY - rise * 0.05 + 0, X(cx), apexY);
    ctx.bezierCurveTo(X(cx + w * 0.1), apexY - rise * 0.05, r, springY + rise * 0.62, r, springY);
    ctx.lineTo(r, baseY);
    ctx.closePath();
  };

  // --- Three portals with archivolts + gables ---
  const portals: [number, number, number][] = [
    [-4.9, 2.7, 4.6],
    [0, 3.2, 5.2],
    [4.9, 2.7, 4.6],
  ];
  for (const [px, pw, ph] of portals) {
    const base = Y(0.4);
    const spring = Y(0.4 + ph * 0.62);
    const apex = Y(0.4 + ph);
    // Gable
    ctx.fillStyle = 'rgba(205,197,178,0.9)';
    ctx.beginPath();
    ctx.moveTo(X(px - pw * 0.78), Y(0.4 + ph * 0.55));
    ctx.lineTo(X(px), Y(0.4 + ph + 2.2));
    ctx.lineTo(X(px + pw * 0.78), Y(0.4 + ph * 0.55));
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,54,44,0.55)';
    ctx.lineWidth = 3;
    ctx.stroke();
    // Archivolts (outer to inner)
    for (let k = 3; k >= 0; k--) {
      const grow = k * 0.16;
      pointedArch(px, pw + grow * 2, base, spring - grow * S * 0.2, apex - grow * S);
      ctx.fillStyle = k % 2 ? '#a69e8b' : '#c6bea9';
      ctx.fill();
    }
    pointedArch(px, pw - 0.1, base, spring, apex + 0.05 * S);
    ctx.fillStyle = '#1b1d22';
    ctx.fill();
    // Tympanum band and door leaves
    ctx.fillStyle = 'rgba(150,142,126,0.55)';
    ctx.fillRect(X(px - pw / 2 + 0.1), Y(0.4 + ph * 0.5), (pw - 0.2) * S, 0.12 * S);
    ctx.fillStyle = '#4a4033';
    ctx.fillRect(X(px - pw / 2 + 0.18), Y(0.4 + ph * 0.48), (pw / 2 - 0.2) * S, (ph * 0.48) * S);
    ctx.fillRect(X(px + 0.02), Y(0.4 + ph * 0.48), (pw / 2 - 0.2) * S, (ph * 0.48) * S);
    ctx.fillStyle = '#8c8574';
    ctx.fillRect(X(px - 0.06), Y(0.4 + ph * 0.5), 0.12 * S, ph * 0.5 * S);
  }

  // --- Gallery of Kings: 28 niches with statues ---
  for (let i = 0; i < 28; i++) {
    const kx = -7.0 + i * (14.0 / 27);
    ctx.fillStyle = '#403b33';
    pointedArch(kx, 0.34, Y(9.75), Y(10.95), Y(11.35));
    ctx.fill();
    ctx.fillStyle = '#cfc7b3';
    ctx.beginPath();
    ctx.ellipse(X(kx), Y(10.45), 0.1 * S, 0.5 * S, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(X(kx), Y(11.05), 0.07 * S, 0, Math.PI * 2);
    ctx.fill();
  }

  // --- Great Rose window ---
  const rcx = X(0);
  const rcy = Y(13.8);
  ctx.fillStyle = '#cfc7b3';
  ctx.beginPath();
  ctx.arc(rcx, rcy, 2.65 * S, 0, Math.PI * 2);
  ctx.fill();
  const glass = ctx.createRadialGradient(rcx, rcy, 0, rcx, rcy, 2.2 * S);
  glass.addColorStop(0, '#3b2a3f');
  glass.addColorStop(0.5, '#1f2a45');
  glass.addColorStop(1, '#16192a');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.arc(rcx, rcy, 2.2 * S, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#cdc5b0';
  ctx.lineWidth = 0.1 * S;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(rcx + Math.cos(a) * 0.5 * S, rcy + Math.sin(a) * 0.5 * S);
    ctx.lineTo(rcx + Math.cos(a) * 2.2 * S, rcy + Math.sin(a) * 2.2 * S);
    ctx.stroke();
  }
  for (const rr of [0.5, 1.25, 1.75]) {
    ctx.beginPath();
    ctx.arc(rcx, rcy, rr * S, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#c8c0ab';
  ctx.beginPath();
  ctx.arc(rcx, rcy, 0.42 * S, 0, Math.PI * 2);
  ctx.fill();
  // Coloured glass glints
  for (let i = 0; i < 24; i++) {
    const a = ((i + 0.5) / 24) * Math.PI * 2;
    ctx.fillStyle = i % 2 ? 'rgba(150,50,60,0.55)' : 'rgba(55,90,170,0.55)';
    ctx.beginPath();
    ctx.arc(rcx + Math.cos(a) * 1.5 * S, rcy + Math.sin(a) * 1.5 * S, 0.17 * S, 0, Math.PI * 2);
    ctx.fill();
  }

  // --- Paired lancets flanking the rose (inside each tower) ---
  for (const tx of [-4.9, 4.9]) {
    for (const dx of [-0.62, 0.62]) {
      pointedArch(tx + dx, 0.82, Y(11.4), Y(14.2), Y(15.7));
      ctx.fillStyle = '#c4bca7';
      ctx.fill();
      pointedArch(tx + dx, 0.58, Y(11.5), Y(14.1), Y(15.45));
      ctx.fillStyle = '#1d2230';
      ctx.fill();
    }
  }

  // --- Grand Gallery arcade (Galerie des Chimères) ---
  ctx.fillStyle = '#2a2824';
  ctx.fillRect(0, Y(19.4), W, 1.35 * S);
  ctx.fillStyle = '#b9b19d';
  for (let x = -7.5; x < 7.5; x += 0.3) {
    ctx.fillRect(X(x), Y(19.4), 0.09 * S, 1.35 * S);
  }

  // --- Belfry louvered lancets (towers only) ---
  for (const tx of [-4.9, 4.9]) {
    for (const dx of [-1.05, 1.05]) {
      pointedArch(tx + dx, 1.55, Y(19.9), Y(24.9), Y(26.5));
      ctx.fillStyle = '#c4bca7';
      ctx.fill();
      pointedArch(tx + dx, 1.2, Y(20.0), Y(24.8), Y(26.3));
      ctx.fillStyle = '#23252b';
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,115,100,0.75)';
      ctx.lineWidth = 2;
      for (let y = 20.3; y < 25.2; y += 0.34) {
        ctx.beginPath();
        ctx.moveTo(X(tx + dx - 0.55), Y(y));
        ctx.lineTo(X(tx + dx + 0.55), Y(y + 0.14));
        ctx.stroke();
      }
    }
  }

  // --- Crown parapet band with small arcature ---
  ctx.fillStyle = '#c6bea9';
  ctx.fillRect(0, 0, W, 0.6 * S);
  ctx.fillStyle = '#4a453c';
  for (let x = -7.5; x < 7.5; x += 0.42) {
    ctx.fillRect(X(x), 0.12 * S, 0.16 * S, 0.34 * S);
  }

  // --- Open air between the towers above the Grand Gallery (alpha-tested away) ---
  ctx.clearRect(X(-2.2), 0, 4.4 * S, Y(19.9));

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

/**
 * Builds the distant panorama of medieval Paris on the valley horizon:
 * Wall of Charles V with crenellated watchtowers, twin-towered Notre-Dame de Paris,
 * Gothic abbey spires, and clustered medieval rooftops.
 */
function buildMedievalParisPanorama(
  materials: MaterialLibrary,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  ownedMats: THREE.Material[],
): THREE.Group {
  const paris = new THREE.Group();
  const rand = mulberry32(1380);

  const cityRoofWarm = new THREE.MeshStandardMaterial({
    color: 0x6e5446,
    roughness: 0.86,
    metalness: 0.04,
  });
  const cathedralStone = new THREE.MeshStandardMaterial({
    color: 0xa8a294,
    roughness: 0.88,
    metalness: 0.02,
  });
  ownedMats.push(cityRoofWarm, cathedralStone);

  // Position Paris ramparts along a distant arc on the right-hand horizon of the panorama
  const arcCenter = new THREE.Vector3(0, -10.5, 0);
  const wallRadius = 180;
  const startAngle = 0.95;
  const endAngle = 2.25;
  const towerCount = 10;

  const towerPositions: THREE.Vector3[] = [];
  for (let i = 0; i < towerCount; i++) {
    const t = i / (towerCount - 1);
    const a = THREE.MathUtils.lerp(startAngle, endAngle, t);
    const px = arcCenter.x + Math.cos(a) * wallRadius;
    const pz = arcCenter.z + Math.sin(a) * wallRadius;
    towerPositions.push(new THREE.Vector3(px, 0, pz));
  }

  // Curtain wall segments + merlon battlements between watchtowers
  const wallH = 8.2;
  for (let i = 0; i < towerPositions.length - 1; i++) {
    const p1 = towerPositions[i];
    const p2 = towerPositions[i + 1];
    const len = p1.distanceTo(p2);
    const mid = p1.clone().add(p2).multiplyScalar(0.5);
    const yaw = Math.atan2(p2.z - p1.z, p2.x - p1.x);

    const wall = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(len, wallH, 2.3)),
      materials.parisRampartStone,
    );
    wall.position.set(mid.x, mid.y + wallH / 2, mid.z);
    wall.rotation.y = -yaw;
    paris.add(wall);

    // Subtle crenellation merlons along wall crest
    const merlonCount = Math.floor(len / 2.2);
    for (let m = 0; m < merlonCount; m++) {
      const f = (m + 0.5) / merlonCount;
      const mx = THREE.MathUtils.lerp(p1.x, p2.x, f);
      const mz = THREE.MathUtils.lerp(p1.z, p2.z, f);
      const merlon = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.1, 1.15, 2.4)),
        materials.parisRampartStone,
      );
      merlon.position.set(mx, mid.y + wallH + 0.55, mz);
      merlon.rotation.y = -yaw;
      paris.add(merlon);
    }
  }

  // Cylindrical fortified medieval watchtowers with conical slate roofs
  const towerCylGeo = trackGeo(new THREE.CylinderGeometry(2.3, 2.6, 10.6, 12));
  const towerRoofGeo = trackGeo(new THREE.ConeGeometry(2.75, 5.2, 12));

  towerPositions.forEach((tp, idx) => {
    const tGroup = new THREE.Group();
    tGroup.position.copy(tp);

    const isGateTower = idx === 3 || idx === 4;
    const scaleH = isGateTower ? 1.24 : 0.94 + rand() * 0.16;

    const body = new THREE.Mesh(towerCylGeo, materials.parisRampartStone);
    body.scale.y = scaleH;
    body.position.y = (10.6 * scaleH) / 2;
    tGroup.add(body);

    const roof = new THREE.Mesh(towerRoofGeo, materials.parisSlateRoof);
    roof.position.y = 10.6 * scaleH + 2.55;
    tGroup.add(roof);

    paris.add(tGroup);
  });

  // ---- City layout: nothing may overlap the wall, the towers, the cathedral or another building ----
  const ndAngle = 1.62;
  const ndRadius = wallRadius + 18;
  const ND_SCALE = 0.95;
  const ndX = Math.cos(ndAngle) * ndRadius;
  const ndZ = Math.sin(ndAngle) * ndRadius;
  // Gothic church spires (Sainte-Chapelle, Saint-Martin, abbeys): [angle, radius, baseH, spireH]
  const spireSpecs: [number, number, number, number][] = [
    [1.0, wallRadius + 22, 11.5, 9.5],
    [1.18, wallRadius + 28, 9.5, 11.2],
    [1.42, wallRadius + 40, 12.0, 10.8],
    [1.82, wallRadius + 26, 10.5, 9.0],
    [2.02, wallRadius + 34, 12.5, 10.0],
    [2.18, wallRadius + 24, 9.5, 8.5],
  ];
  const CHURCH_SCALE = 1.35;

  interface Obstacle {
    x: number;
    z: number;
    r: number;
  }
  const obstacles: Obstacle[] = [];
  towerPositions.forEach((t) => obstacles.push({ x: t.x, z: t.z, r: 4.2 }));
  // Notre-Dame footprint (nave, transepts, apse): centre sits ~8 local units behind its origin
  obstacles.push({
    x: ndX + Math.sin(0.69) * 8 * ND_SCALE,
    z: ndZ + Math.cos(0.69) * 8 * ND_SCALE,
    r: 27 * ND_SCALE,
  });
  for (const [ang, rad] of spireSpecs) {
    obstacles.push({ x: Math.cos(ang) * rad, z: Math.sin(ang) * rad, r: 5.6 });
  }

  const wallDistance = (x: number, z: number): number => {
    let best = Infinity;
    for (let i = 0; i < towerPositions.length - 1; i++) {
      const a = towerPositions[i];
      const b = towerPositions[i + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const t = THREE.MathUtils.clamp(((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz), 0, 1);
      best = Math.min(best, Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t)));
    }
    return best;
  };

  const layoutRand = mulberry32(4242);
  const placed: Obstacle[] = [];
  const isFree = (x: number, z: number, r: number, wallClear: number, gap: number): boolean => {
    if (wallDistance(x, z) < r + wallClear) return false;
    for (const o of obstacles) if (Math.hypot(x - o.x, z - o.z) < r + o.r + gap) return false;
    for (const o of placed) if (Math.hypot(x - o.x, z - o.z) < r + o.r + gap) return false;
    return true;
  };

  // Windmills on the outskirts (Montmartre / Belleville): static tower + animated sails
  const windmillSails: THREE.Group[] = [];
  const millSpots: [number, number][] = [[1.08, wallRadius + 78], [1.93, wallRadius + 84], [2.2, wallRadius + 58]];
  for (const [ang, rad] of millSpots) {
    const mx = Math.cos(ang) * rad;
    const mz = Math.sin(ang) * rad;
    if (!isFree(mx, mz, 5, 4, 2)) continue;
    placed.push({ x: mx, z: mz, r: 5 });
    const mill = new THREE.Group();
    mill.position.set(mx, 0, mz);
    mill.rotation.y = ang + Math.PI; // sails face the open plain (towards the camera side)
    const body = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.5, 2.4, 9.5, 10)), materials.parisWallStone);
    body.position.y = 4.75;
    mill.add(body);
    const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.0, 2.6, 10)), materials.parisSlateRoof);
    cap.position.y = 10.8;
    mill.add(cap);
    const sails = new THREE.Group();
    sails.position.set(0, 9.4, 2.3);
    sails.userData.noMerge = true; // rotates every frame
    const bladeGeo = trackGeo(new THREE.BoxGeometry(0.55, 8.2, 0.12));
    for (let k = 0; k < 4; k++) {
      const arm = new THREE.Group();
      arm.rotation.z = (k * Math.PI) / 2;
      const blade = new THREE.Mesh(bladeGeo, materials.agedOak);
      blade.position.y = 4.4;
      arm.add(blade);
      sails.add(arm);
    }
    mill.add(sails);
    paris.add(mill);
    windmillSails.push(sails);
  }

  // Gabled medieval townhouses: steep roofs along the street grid, lit windows, chimneys
  const houseGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const roofGeo = trackGeo(createGableRoofGeometry());
  const chimneys: THREE.Vector3[] = [];
  const windows: { pos: THREE.Vector3; bright: number }[] = [];
  let houseIndex = 0;

  const addHouse = (x: number, z: number, across: number, along: number, hh: number, yaw: number, roofPitch: number): void => {
    const wallMat = layoutRand() > 0.8 ? materials.parisRampartStone : materials.parisWallStone;
    const body = new THREE.Mesh(houseGeo, wallMat);
    body.scale.set(across, hh, along);
    body.position.set(x, hh / 2, z);
    body.rotation.y = yaw;
    paris.add(body);

    const roofH = across * roofPitch;
    const roofMat = layoutRand() > 0.5 ? materials.parisSlateRoof : materials.parisClayRoof;
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.scale.set((across / 2) * 1.1, roofH, (along / 2) * 1.06);
    roof.position.set(x, hh, z);
    roof.rotation.y = yaw;
    paris.add(roof);

    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const toWorld = (lx: number, ly: number, lz: number): THREE.Vector3 =>
      new THREE.Vector3(x + lx * c + lz * sn, ly, z - lx * sn + lz * c);

    // Lit windows for night / storm (own RNG: the layout never depends on how many we draw)
    const wr = mulberry32(7000 + houseIndex * 13);
    const count = 3 + Math.floor(wr() * 4);
    for (let k = 0; k < count; k++) {
      const side = wr() > 0.35 ? (wr() > 0.5 ? 1 : -1) : 0; // mostly the long facades
      const ly = hh * (0.4 + 0.45 * wr());
      const win = side !== 0
        ? toWorld(side * (across / 2 + 0.15), ly, (wr() - 0.5) * 0.75 * along)
        : toWorld((wr() - 0.5) * 0.7 * across, ly, (wr() > 0.5 ? 1 : -1) * (along / 2 + 0.15));
      windows.push({ pos: win, bright: 0.45 + 0.55 * wr() });
    }
    if (houseIndex % 2 === 0) {
      chimneys.push(toWorld(across * 0.12, hh + roofH * 0.82, (wr() - 0.5) * along * 0.5));
    }
    houseIndex++;
  };

  const startA = startAngle - 0.14;
  const endA = endAngle + 0.14;
  // 1) The city proper, packed behind the wall
  for (let attempt = 0, built = 0; attempt < 9000 && built < 120; attempt++) {
    const a = THREE.MathUtils.lerp(startA, endA, layoutRand());
    const r = wallRadius + 7 + Math.pow(layoutRand(), 0.8) * 70;
    const across = 3.4 + layoutRand() * 3.0;
    const along = across + layoutRand() * 4.2;
    const footR = Math.hypot(across, along) / 2 + 0.3;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!isFree(x, z, footR, 2.0, 0.7)) continue;
    placed.push({ x, z, r: footR });
    // Rows follow the ring streets (tangent) with a little hand-built irregularity
    addHouse(x, z, across, along, 5.6 + layoutRand() * 4.6, a + Math.PI / 2 + (layoutRand() - 0.5) * 0.28, 0.62 + layoutRand() * 0.3);
    built++;
  }
  // 2) A few farms and faubourg houses out in the fields in front of the wall, well spaced
  for (let attempt = 0, built = 0; attempt < 3000 && built < 14; attempt++) {
    const a = THREE.MathUtils.lerp(startA, endA, layoutRand());
    const r = wallRadius - 60 + layoutRand() * 44;
    const across = 4 + layoutRand() * 2.6;
    const along = across + layoutRand() * 4;
    const footR = Math.hypot(across, along) / 2 + 0.3;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    // Keep the fields clear of the river (positions are in city units; the city group is scaled)
    if (
      a > SEINE_A0 - 0.12 &&
      a < SEINE_A1 + 0.12 &&
      Math.abs(r * PARIS_SCALE - seineCenterR(a)) < seineHalfW(a) + footR * PARIS_SCALE + 6
    ) {
      continue;
    }
    if (!isFree(x, z, footR, 10, 9)) continue;
    placed.push({ x, z, r: footR });
    addHouse(x, z, across, along, 4.6 + layoutRand() * 2.6, layoutRand() * Math.PI, 0.7);
    built++;
  }
  paris.userData.chimneys = chimneys;
  paris.userData.windows = windows;
  paris.userData.windmillSails = windmillSails;

  // Iconic Notre-Dame de Paris cathedral rising unmistakably on the horizon!
  // Positioned & angled in 3/4 profile so BOTH the twin flat-topped West Towers + Great Rose Window
  // AND the long flying-buttress Nave + Crossing Flèche spire read immediately from Montfaucon!
  const notreDame = new THREE.Group();
  notreDame.position.set(ndX, 0.3, ndZ);
  // Orient West Facade (local -Z) at an exact 30° 3/4 turn facing Montfaucon,
  // with the Twin West Towers on the left and the flying-buttress Nave + Flèche extending right
  notreDame.rotation.y = 0.69;
  notreDame.scale.setScalar(ND_SCALE);

  const archDarkMat = new THREE.MeshStandardMaterial({
    color: 0x262930,
    roughness: 0.94,
    metalness: 0.05,
  });
  const galleryAccentMat = new THREE.MeshStandardMaterial({
    color: 0xb4ad9e,
    roughness: 0.86,
    metalness: 0.02,
  });
  ownedMats.push(archDarkMat, galleryAccentMat);

  // 1. Main Gothic Nave & Apse Body + steeply pitched lead-slate roof
  const naveW = 11.4;
  const naveH = 15.0;
  const naveLen = 28.0;
  const nave = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(naveW, naveH, naveLen)), cathedralStone);
  nave.position.set(0, naveH / 2, 7.5);
  notreDame.add(nave);

  // Rounded semicircular apse at the eastern choir end
  const apse = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(naveW * 0.48, naveW * 0.5, naveH, 10)),
    cathedralStone,
  );
  apse.position.set(0, naveH / 2, 21.2);
  notreDame.add(apse);

  const naveRoofShape = new THREE.Shape();
  naveRoofShape.moveTo(-naveW * 0.52, 0);
  naveRoofShape.lineTo(naveW * 0.52, 0);
  naveRoofShape.lineTo(0, 6.4);
  naveRoofShape.closePath();
  const naveRoofGeo = trackGeo(
    new THREE.ExtrudeGeometry(naveRoofShape, { depth: naveLen + 1.4, bevelEnabled: false }),
  );
  naveRoofGeo.translate(0, naveH, -6.2);
  const naveRoof = new THREE.Mesh(naveRoofGeo, materials.parisSlateRoof);
  notreDame.add(naveRoof);

  // 2. Projecting North & South Transepts with steep Gothic gables
  const transeptW = 21.5;
  const transeptD = 7.4;
  const transept = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(transeptW, naveH, transeptD)),
    cathedralStone,
  );
  transept.position.set(0, naveH / 2, 8.2);
  notreDame.add(transept);

  const transeptRoofShape = new THREE.Shape();
  transeptRoofShape.moveTo(-transeptD * 0.52, 0);
  transeptRoofShape.lineTo(transeptD * 0.52, 0);
  transeptRoofShape.lineTo(0, 6.2);
  transeptRoofShape.closePath();
  const transeptRoofGeo = trackGeo(
    new THREE.ExtrudeGeometry(transeptRoofShape, { depth: transeptW + 0.6, bevelEnabled: false }),
  );
  transeptRoofGeo.rotateY(Math.PI / 2);
  transeptRoofGeo.translate(-transeptW / 2 - 0.3, naveH, 8.2);
  const transeptRoof = new THREE.Mesh(transeptRoofGeo, materials.parisSlateRoof);
  notreDame.add(transeptRoof);

  // Transept Rose Windows on both projecting facades
  for (const side of [-1, 1]) {
    const trRose = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(2.1, 2.1, 0.4, 16)),
      archDarkMat,
    );
    trRose.rotation.z = Math.PI / 2;
    trRose.position.set(side * (transeptW / 2 + 0.1), 10.8, 8.2);
    notreDame.add(trRose);
  }

  // 3. Iconic Exterior Flying Buttresses (Аркбутаны) flanking the nave and choir!
  for (const side of [-1, 1]) {
    const buttressZs = [-2.2, 1.4, 13.8, 17.2, 20.2];
    for (const bz of buttressZs) {
      // Tall outer masonry buttress pier + pinnacle
      const pier = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.4, 12.2, 1.3)),
        cathedralStone,
      );
      pier.position.set(side * (naveW / 2 + 3.2), 6.1, bz);
      notreDame.add(pier);

      const pinnacle = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(0.82, 3.0, 4)),
        galleryAccentMat,
      );
      pinnacle.rotation.y = Math.PI / 4;
      pinnacle.position.set(side * (naveW / 2 + 3.2), 13.6, bz);
      notreDame.add(pinnacle);

      // Sloped Gothic flying buttress strut spanning pier to upper clerestory wall
      const flyer = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(3.8, 0.95, 0.8)),
        cathedralStone,
      );
      flyer.position.set(side * (naveW / 2 + 1.55), 11.4, bz);
      flyer.rotation.z = -side * 0.44;
      notreDame.add(flyer);

      const lowerFlyer = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(3.8, 0.85, 0.8)),
        cathedralStone,
      );
      lowerFlyer.position.set(side * (naveW / 2 + 1.55), 8.3, bz);
      lowerFlyer.rotation.z = -side * 0.36;
      notreDame.add(lowerFlyer);
    }
  }

  // 4. Unmistakable West Facade: Twin Flat-Topped Gothic Towers (height ~27.5m in horizon scale!)
  const facadeZ = -7.8;
  const towerH = 27.8;
  const towerW = 5.4;
  const towerD = 5.8;
  const towerOffsetX = 4.9;

  for (const side of [-1, 1]) {
    const tx = side * towerOffsetX;
    const tower = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(towerW, towerH, towerD)),
      cathedralStone,
    );
    tower.position.set(tx, towerH / 2, facadeZ);
    notreDame.add(tower);

    // 4 stepped vertical Gothic corner buttress pilasters per tower
    for (const bx of [-1, 1]) {
      for (const bz of [-1, 1]) {
        const pilaster = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(1.15, towerH - 1.2, 1.15)),
          galleryAccentMat,
        );
        pilaster.position.set(tx + bx * (towerW * 0.46), (towerH - 1.2) / 2, facadeZ + bz * (towerD * 0.46));
        notreDame.add(pilaster);
      }
    }

    // Flat parapet crown & recessed cornice molding (signature flat-topped silhouette!)
    const crown = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(towerW + 0.65, 1.05, towerD + 0.65)),
      galleryAccentMat,
    );
    crown.position.set(tx, towerH + 0.35, facadeZ);
    notreDame.add(crown);

    // Side tower belfry lancets (visible in 3/4 view!)
    for (const lz of [-1.1, 1.1]) {
      const sideLancet = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.36, 6.2, 1.25)),
        archDarkMat,
      );
      sideLancet.position.set(tx + side * (towerW / 2 + 0.08), 22.8, facadeZ + lz);
      notreDame.add(sideLancet);
    }

  }

  // Central West Facade Wall uniting the two towers
  const centerFacadeW = towerOffsetX * 2 - towerW + 0.6;
  const centerWall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(centerFacadeW, 19.8, towerD - 0.02)),
    cathedralStone,
  );
  centerWall.position.set(0, 9.9, facadeZ);
  notreDame.add(centerWall);

  // Horizontal Gallery of Kings (Galerie des Rois) & Grand Gallery (Galerie des Chimères) stringcourses
  const totalFacadeW = towerOffsetX * 2 + towerW + 0.6;
  for (const gy of [9.6, 17.6, 19.9]) {
    const galleryBand = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(totalFacadeW, 0.85, towerD + 0.7)),
      galleryAccentMat,
    );
    galleryBand.position.set(0, gy, facadeZ);
    notreDame.add(galleryBand);
  }
  // Painted West facade: portals with archivolts, Gallery of Kings, Great Rose, belfry lancets.
  // One flush plane with a procedural canvas replaces ~25 crude boxes (cheaper and far more detailed).
  const facadeTex = createNotreDameFacadeTexture();
  const facadeMat = new THREE.MeshStandardMaterial({
    map: facadeTex,
    roughness: 0.9,
    metalness: 0.02,
    alphaTest: 0.5,
  });
  const baseDispose = facadeMat.dispose.bind(facadeMat);
  facadeMat.dispose = () => {
    facadeTex.dispose();
    baseDispose();
  };
  ownedMats.push(facadeMat);
  const facadePlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(15.2, 27.8)), facadeMat);
  facadePlane.rotation.y = Math.PI; // local +Z -> world -Z (towards Montfaucon)
  facadePlane.position.set(0, 13.9, facadeZ - towerD / 2 - 0.03);
  notreDame.add(facadePlane);

  // 5. Iconic Slender Crossing Flèche Spire rising above the transept intersection
  const flecheBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.15, 1.55, 3.8, 8)),
    materials.parisSlateRoof,
  );
  flecheBase.position.set(0, naveH + 6.4, 8.2);
  notreDame.add(flecheBase);

  const flecheSpire = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(1.1, 18.5, 8)),
    materials.parisSlateRoof,
  );
  flecheSpire.position.set(0, naveH + 17.5, 8.2);
  notreDame.add(flecheSpire);

  const flecheCross = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 2.6, 5)),
    materials.wroughtIron,
  );
  flecheCross.position.set(0, naveH + 27.6, 8.2);
  notreDame.add(flecheCross);

  paris.add(notreDame);

  // Additional medieval Parisian Gothic church spires (Sainte-Chapelle, Saint-Martin, Abbeys)
  for (const [ang, rad, baseH, spireH] of spireSpecs) {
    const church = new THREE.Group();
    church.position.set(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
    church.scale.setScalar(CHURCH_SCALE);

    const tower = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(3.4, baseH, 3.4)),
      cathedralStone,
    );
    tower.position.y = baseH / 2;
    church.add(tower);

    const spire = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(1.85, spireH, 6)),
      materials.parisSlateRoof,
    );
    spire.position.y = baseH + spireH / 2;
    church.add(spire);

    paris.add(church);
  }

  return paris;
}

/**
 * Builds the 17th-century Hôpital Saint-Louis pavilion, ornate lantern cupola, and walled garden
 * in the southwestern valley foreground (matching Chastillon's historical engraving).
 */
function buildHopitalSaintLouis(
  materials: MaterialLibrary,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  ownedMats: THREE.Material[],
): THREE.Group {
  const hospital = new THREE.Group();
  const plasterStone = new THREE.MeshStandardMaterial({
    color: 0xbdaea0,
    roughness: 0.9,
    metalness: 0.02,
  });
  const brickAccent = new THREE.MeshStandardMaterial({
    color: 0x865345,
    roughness: 0.88,
    metalness: 0.02,
  });
  ownedMats.push(plasterStone, brickAccent);

  // Main chapel/pavilion hall with steep pitched slate roof
  const mainBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(15.0, 6.2, 8.8)), plasterStone);
  mainBody.position.set(0, 3.1, 0);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  hospital.add(mainBody);

  // Brick quoins / corner trim strips
  for (const sx of [-7.52, 7.52]) {
    const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 6.2, 8.9)), brickAccent);
    trim.position.set(sx, 3.1, 0);
    hospital.add(trim);
  }

  // Steep pitched French Renaissance slate roof
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-4.8, 0);
  roofShape.lineTo(4.8, 0);
  roofShape.lineTo(0, 5.2);
  roofShape.closePath();
  const roofGeo = trackGeo(
    new THREE.ExtrudeGeometry(roofShape, { depth: 15.6, bevelEnabled: false }),
  );
  roofGeo.rotateY(Math.PI / 2);
  roofGeo.translate(-7.8, 6.15, 0);
  const mainRoof = new THREE.Mesh(roofGeo, materials.parisSlateRoof);
  mainRoof.castShadow = true;
  hospital.add(mainRoof);

  // Iconic octagonal bell-lantern cupola & cross spire on the ridge (prominent in engraving!)
  const lanternBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.15, 1.25, 2.2, 8)),
    plasterStone,
  );
  lanternBase.position.set(0, 11.4, 0);
  hospital.add(lanternBase);

  const lanternDome = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(1.38, 2.6, 8)),
    materials.parisSlateRoof,
  );
  lanternDome.position.set(0, 13.7, 0);
  hospital.add(lanternDome);

  const finialRod = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 1.8, 5)),
    materials.wroughtIron,
  );
  finialRod.position.set(0, 15.6, 0);
  hospital.add(finialRod);

  const finialCross = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.65, 0.08, 0.08)),
    materials.wroughtIron,
  );
  finialCross.position.set(0, 16.05, 0);
  hospital.add(finialCross);

  // Flanking wing pavilion
  const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(8.5, 5.4, 11.0)), plasterStone);
  wing.position.set(13.2, 2.7, -3.5);
  wing.castShadow = true;
  hospital.add(wing);

  const wingRoof = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(7.2, 4.8, 4)),
    materials.parisSlateRoof,
  );
  wingRoof.rotation.y = Math.PI / 4;
  wingRoof.position.set(13.2, 7.8, -3.5);
  hospital.add(wingRoof);

  // Long stone enclosure garden wall running along the plowed fields
  const gardenWall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.75, 2.8, 28.0)),
    materials.parisWallStone,
  );
  gardenWall.position.set(16.8, 1.4, -18.5);
  gardenWall.castShadow = true;
  gardenWall.receiveShadow = true;
  hospital.add(gardenWall);

  return hospital;
}

/**
 * Builds distant suburban villages & church spires (La Villette / Belleville, marked '6' on engraving)
 * behind the Butte de Montfaucon so the 360-degree panorama has rich horizon depth in every direction.
 */
function buildDistantVillages(
  materials: MaterialLibrary,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  ownedMats: THREE.Material[],
): THREE.Group {
  const villages = new THREE.Group();
  const rand = mulberry32(1612);

  const cottageMat = new THREE.MeshStandardMaterial({
    color: 0xb6ae9e,
    roughness: 0.92,
    metalness: 0.02,
  });
  const groveMat = new THREE.MeshStandardMaterial({
    color: 0x485037,
    roughness: 0.95,
    metalness: 0.0,
  });
  ownedMats.push(cottageMat, groveMat);

  // Village church towers + slender spires in the northern/eastern plain (-Z)
  const spireCoords: [number, number, number, number][] = [
    [-12, -88, 9.5, 11.5],
    [14, -92, 10.5, 13.0],
    [-58, -62, 8.5, 9.5],
  ];
  for (const [vx, vz, baseH, spireH] of spireCoords) {
    const vy = groundHeightAt(vx, vz) - 0.5;
    const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, baseH, 3.2)), cottageMat);
    tower.position.set(vx, vy + baseH / 2, vz);
    villages.add(tower);

    const spire = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(1.85, spireH, 6)),
      materials.parisSlateRoof,
    );
    spire.position.set(vx, vy + baseH + spireH / 2, vz);
    villages.add(spire);
  }

  // Clustered cottages & realistic Parisian woodland groves (oaks, elms & slender poplars)
  const houseGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const roofGeo = trackGeo(new THREE.ConeGeometry(0.85, 1, 4));
  roofGeo.rotateY(Math.PI / 4);
  const distantTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.34, 1.0, 5));
  const distantCrownGeo = trackGeo(new THREE.ConeGeometry(1.0, 1.0, 7));
  const distantPoplarGeo = trackGeo(new THREE.ConeGeometry(0.58, 1.0, 6));
  const distantBarkMat = new THREE.MeshStandardMaterial({
    color: 0x3a3228,
    roughness: 0.96,
    metalness: 0.0,
  });
  const poplarGroveMat = new THREE.MeshStandardMaterial({
    color: 0x52593e,
    roughness: 0.94,
    metalness: 0.0,
  });
  ownedMats.push(distantBarkMat, poplarGroveMat);

  for (let i = 0; i < 36; i++) {
    const cx = -68 + rand() * 115;
    const cz = -62 - rand() * 44;
    const cy = groundHeightAt(cx, cz) - 0.4;
    const w = 2.8 + rand() * 3.4;
    const h = 3.2 + rand() * 2.6;
    const d = 2.6 + rand() * 3.0;

    const house = new THREE.Mesh(houseGeo, cottageMat);
    house.scale.set(w, h, d);
    house.position.set(cx, cy + h / 2, cz);
    house.rotation.y = rand() * Math.PI;
    villages.add(house);

    const roof = new THREE.Mesh(roofGeo, materials.parisSlateRoof);
    roof.scale.set(w * 0.95, 2.2 + rand() * 1.4, d * 0.95);
    roof.position.set(cx, cy + h + roof.scale.y / 2, cz);
    roof.rotation.y = house.rotation.y;
    villages.add(roof);

    // Adjacent Parisian woodland cluster (slender Lombardy poplars & layered oak/elm crowns)
    const tx = cx + (rand() - 0.5) * 10;
    const tz = cz + (rand() - 0.5) * 10;
    const ty = groundHeightAt(tx, tz) - 0.25;
    const isPoplar = rand() > 0.52;

    if (isPoplar) {
      const pH = 7.5 + rand() * 4.5;
      const trunk = new THREE.Mesh(distantTrunkGeo, distantBarkMat);
      trunk.scale.set(1, pH * 0.35, 1);
      trunk.position.set(tx, ty + pH * 0.17, tz);
      villages.add(trunk);

      const spireCrown = new THREE.Mesh(distantPoplarGeo, poplarGroveMat);
      spireCrown.scale.set(2.1 + rand() * 0.8, pH, 2.1 + rand() * 0.8);
      spireCrown.position.set(tx, ty + pH * 0.62, tz);
      villages.add(spireCrown);
    } else {
      const treeH = 4.6 + rand() * 2.8;
      const trunk = new THREE.Mesh(distantTrunkGeo, distantBarkMat);
      trunk.scale.set(1.2, treeH * 0.55, 1.2);
      trunk.position.set(tx, ty + treeH * 0.26, tz);
      villages.add(trunk);

      for (let tier = 0; tier < 3; tier++) {
        const tierR = (2.2 + rand() * 1.6) * (1.0 - tier * 0.16);
        const tierH = 1.9 + rand() * 1.1;
        const crown = new THREE.Mesh(distantCrownGeo, tier === 1 ? poplarGroveMat : groveMat);
        crown.scale.set(tierR, tierH, tierR * (0.85 + rand() * 0.3));
        crown.position.set(
          tx + (rand() - 0.5) * 1.4,
          ty + treeH * 0.5 + tier * 0.95,
          tz + (rand() - 0.5) * 1.4,
        );
        crown.rotation.y = rand() * Math.PI;
        villages.add(crown);
      }
    }
  }

  return villages;
}

/**
 * Custom GLSL procedural sky dome with multi-octave drifting clouds & atmospheric sun/moon glow.
 */
function createProceduralSkyDome(initial: AtmospherePreset): {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  geometry: THREE.SphereGeometry;
} {
  const geometry = new THREE.SphereGeometry(420, 36, 24);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uZenithColor: { value: new THREE.Color(initial.skyZenith) },
      uHorizonColor: { value: new THREE.Color(initial.skyHorizon) },
      uCloudDark: { value: new THREE.Color(initial.cloudDark) },
      uCloudLight: { value: new THREE.Color(initial.cloudLight) },
      uSunDir: { value: new THREE.Vector3(...initial.sunPosition).normalize() },
      uSunGlowColor: { value: new THREE.Color(initial.sunGlowColor) },
      uSunGlowStrength: { value: initial.sunGlowStrength },
      uFlash: { value: 0 },
      uNight: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uCloudDark;
      uniform vec3 uCloudLight;
      uniform vec3 uSunDir;
      uniform vec3 uSunGlowColor;
      uniform float uSunGlowStrength;
      uniform float uFlash;
      uniform float uNight;

      varying vec3 vWorldDir;

      float hash13(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.zyx + 31.32);
        return fract((p.x + p.y) * p.z);
      }

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float val = 0.0;
        float amp = 0.52;
        for (int i = 0; i < 5; i++) {
          val += amp * noise(p);
          p = p * 2.04 + vec2(13.7, 7.3);
          amp *= 0.5;
        }
        return val;
      }

      // Cheaper 3-octave variant for the sun-ward light probes
      float fbmLite(vec2 p) {
        float val = 0.0;
        float amp = 0.52;
        for (int i = 0; i < 3; i++) {
          val += amp * noise(p);
          p = p * 2.04 + vec2(13.7, 7.3);
          amp *= 0.5;
        }
        return val * 1.32;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float elev = clamp(dir.y, 0.0, 1.0);

        // Smooth atmospheric sky gradient matching horizon fog
        float skyMix = pow(elev, 0.58);
        vec3 col = mix(uHorizonColor, uZenithColor, skyMix);

        // Soft sun / moon atmospheric scattering glow
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunGlowColor * pow(sunAmt, 7.0) * 0.45 * uSunGlowStrength;
        col += uSunGlowColor * pow(sunAmt, 90.0) * 0.85 * uSunGlowStrength;

        // Night sky: twinkling stars and a mottled moon disc (clouds are drawn over both below)
        if (uNight > 0.01 && dir.y > -0.02) {
          vec3 sp = dir * 120.0;
          vec3 cell = floor(sp);
          vec3 fr = fract(sp);
          float sh = hash13(cell);
          vec3 jit = vec3(hash13(cell + 7.1), hash13(cell + 13.7), hash13(cell + 29.3));
          float sd = length(fr - (0.2 + 0.6 * jit));
          float star = smoothstep(0.1, 0.0, sd) * step(0.972, sh);
          float twinkle = 0.7 + 0.3 * sin(uTime * 2.5 + sh * 80.0);
          float mag = 0.35 + 0.65 * fract(sh * 91.7);
          col += vec3(0.82, 0.88, 1.0) * star * twinkle * mag * 1.7 * uNight * smoothstep(0.0, 0.22, dir.y);

          vec3 moonDir = normalize(uSunDir);
          float md = dot(dir, moonDir);
          float disc = smoothstep(0.99979, 0.99984, md);
          if (disc > 0.0) {
            vec3 mt = normalize(cross(moonDir, vec3(0.0, 1.0, 0.0)));
            vec3 mb = cross(moonDir, mt);
            vec2 mp = vec2(dot(dir, mt), dot(dir, mb)) * 53.0;
            float maria = fbmLite(mp * 2.2 + 3.0);
            vec3 moonCol = mix(vec3(0.58, 0.62, 0.7), vec3(0.93, 0.95, 1.0), smoothstep(0.35, 0.7, maria));
            moonCol *= 1.0 - 0.25 * smoothstep(0.55, 1.0, length(mp));
            col = mix(col, moonCol * 1.9, disc * uNight);
          }
        }

        // Multi-layer projected cloud canopy with Mie silver-lining scattering around sun
        if (dir.y > 0.012) {
          vec2 uv = dir.xz / (dir.y + 0.19) * 1.18;
          vec2 drift = vec2(uTime * 0.018, uTime * 0.008);
          float c1 = fbm(uv + drift);
          float c2 = fbm(uv * 2.25 - drift * 1.45 + c1 * 0.62);
          float c3 = fbm(uv * 4.4 + drift * 0.9);
          float cloudDensity = smoothstep(0.28, 0.78, c1 * 0.62 + c2 * 0.38);

          // High-altitude wispy cirrus layer drifting faster
          vec2 highUv = dir.xz / (dir.y + 0.32) * 2.15 + drift * 1.85;
          float highCirrus = smoothstep(0.46, 0.84, fbm(highUv)) * 0.38;

          // Richer filmic cloud self-shading + luminous Mie silver lining on sun-facing cloud edges
          float rimLift = smoothstep(0.32, 0.82, c2 * 0.85 + c3 * 0.3 + pow(sunAmt, 3.0) * 0.42);
          // Volumetric-style lighting: probe the cloud layer toward the sun. Thick cloud between a
          // point and the sun shades it (dark bases, dense cores); thin sun-facing edges glow.
          vec2 sunStep = normalize(uSunDir.xz + vec2(1e-4)) * 0.075;
          vec2 baseUv = uv + drift;
          float dSelf = smoothstep(0.28, 0.78, fbmLite(baseUv));
          float dSun = 0.5 * (smoothstep(0.28, 0.78, fbmLite(baseUv + sunStep)) + smoothstep(0.28, 0.78, fbmLite(baseUv + sunStep * 2.4)));
          float sunLight = exp(-max(dSun - dSelf, 0.0) * 2.8);
          float sunRim = smoothstep(0.02, 0.38, dSelf - dSun) * (1.0 - dSelf * 0.55);
          float powder = 1.0 - 0.34 * cloudDensity * (1.0 - sunLight);
          vec3 cloudCol = mix(uCloudDark, uCloudLight, clamp(rimLift * 0.6 + sunLight * 0.4, 0.0, 1.0)) * powder;
          cloudCol += uSunGlowColor * sunRim * (0.2 + uSunGlowStrength * 0.95) * (0.35 + pow(sunAmt, 1.5));
          float cloudEdge = cloudDensity * (1.0 - cloudDensity) * 4.0;
          float silverLining = (pow(sunAmt, 10.0) * 0.55 + pow(sunAmt, 42.0) * 0.95) * (0.28 + cloudEdge * 0.95);
          cloudCol += uSunGlowColor * silverLining * (0.35 + uSunGlowStrength * 1.15);

          float horizonFade = smoothstep(0.012, 0.20, dir.y);
          col = mix(col, mix(uHorizonColor, uCloudLight, 0.7), highCirrus * horizonFade);
          col = mix(col, cloudCol, cloudDensity * horizonFade * 0.9);
        }

        // Lightning: the whole cloud deck briefly lights up from inside
        if (dir.y > 0.0) {
          col = mix(col, vec3(0.66, 0.74, 0.95) * (0.65 + 0.5 * fbmLite(dir.xz / (dir.y + 0.19) * 1.6)), uFlash * 0.62);
        }

        // Below horizon blends smoothly into horizon fog
        if (dir.y < 0.0) {
          col = mix(uHorizonColor, uHorizonColor * 0.78, clamp(-dir.y * 4.0, 0.0, 1.0));
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, material, geometry };
}

/**
 * The Seine: a wide, winding ribbon on the flat plain behind the walled city, seen as a pale band of water on the
 * far flanks of the Paris panorama. It reflects the live sky colours (shared with the sky dome), fades into the
 * scene fog, shows a drifting ripple pattern and a sun glint. One draw call, no textures.
 */
function buildSeine(
  skyUniforms: Record<string, THREE.IUniform>,
): { mesh: THREE.Mesh; material: THREE.ShaderMaterial; geometry: THREE.BufferGeometry } {
  const segments = 160;
  const aStart = SEINE_A0;
  const aEnd = SEINE_A1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = THREE.MathUtils.lerp(aStart, aEnd, t);
    // A meander across the flat plain between the farms and the ramparts (r ~ 261)
    const r = seineCenterR(a);
    const w = seineHalfW(a);
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    // Radial direction -> bank offsets
    const nx = Math.cos(a);
    const nz = Math.sin(a);
    for (const side of [-1, 1]) {
      positions.push(cx + nx * w * side, PARIS_PLAIN_Y + 0.4, cz + nz * w * side);
      uvs.push(t * 24, side < 0 ? 0 : 1);
    }
    if (i < segments) {
      const k = i * 2;
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uHorizon: skyUniforms.uHorizonColor,
        uZenith: skyUniforms.uZenithColor,
        uSunDir: skyUniforms.uSunDir,
        uNight: skyUniforms.uNight,
      },
    ]),
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uHorizon;
      uniform vec3 uZenith;
      uniform vec3 uSunDir;
      uniform float uNight;
      varying vec2 vUv;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        // Soft banks
        float bank = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        // Fade the river out at both ends so it dissolves into the haze instead of stopping dead
        float along = vUv.x / 24.0;
        bank *= smoothstep(0.0, 0.28, along) * smoothstep(1.0, 0.72, along);
        // Drifting ripple field -> slope that tilts the mirror direction
        vec2 q = vWorld.xz * 0.045;
        float n1 = vnoise(q * 2.0 + vec2(uTime * 0.05, uTime * 0.03));
        float n2 = vnoise(q * 5.0 - vec2(uTime * 0.07, -uTime * 0.04));
        float ripple = (n1 - 0.5) * 0.6 + (n2 - 0.5) * 0.4;
        vec3 V = normalize(cameraPosition - vWorld);
        vec3 N = normalize(vec3(ripple * 0.18, 1.0, (n2 - n1) * 0.12));
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        fres = clamp(0.12 + fres * 0.95, 0.0, 1.0);
        // The water mirrors the horizon haze near the horizon and the zenith higher up
        vec3 R = reflect(-V, N);
        vec3 sky = mix(uHorizon, uZenith, clamp(R.y * 1.6, 0.0, 1.0));
        vec3 deep = mix(vec3(0.07, 0.10, 0.11), uHorizon * 0.3, 0.35);
        vec3 col = mix(deep, sky, fres);
        float glint = pow(max(dot(R, normalize(uSunDir)), 0.0), 140.0) * (1.0 - uNight);
        col += vec3(1.0, 0.92, 0.75) * glint * 0.8;
        col *= 0.92 + ripple * 0.35;
        // Distant water is hazy like the rest of the plain: pull it toward the fog colour
        col = mix(col, fogColor, 0.6);
        gl_FragColor = vec4(col, bank * 0.92);
        #include <fog_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return { mesh, material, geometry };
}

export function buildSurroundings(
  materials: MaterialLibrary,
  perchPoints: THREE.Vector3[],
  initialAtmosphere: AtmospherePreset,
  onAsyncContentLoaded?: () => void,
  onRavenCaw?: (x: number, y: number, z: number) => void,
): SurroundingsBuildResult {
  const group = new THREE.Group();
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTex: THREE.Texture[] = [];
  const rand = mulberry32(1450);

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };

  // 1. Procedural Sky Dome
  const sky = createProceduralSkyDome(initialAtmosphere);
  ownedGeos.push(sky.geometry);
  ownedMats.push(sky.material);
  group.add(sky.mesh);

  // 1b. The Seine on the plain behind Paris
  const seine = buildSeine(sky.material.uniforms);
  ownedGeos.push(seine.geometry);
  ownedMats.push(seine.material);
  group.add(seine.mesh);

  // 2. Gothic Wayside Stone Cross at the Paris-Meaux road fork
  const cross = buildWaysideCross(materials, trackGeo);
  // Per Viollet-le-Duc / Lacoste Jeune and the 1408 calvary "sur le chemin à proximité de l'entrée":
  // beside the approach road a little below the entrance stair, on the Paris (+Z) side.
  const crossX = 3.6;
  const crossZ = 20.5;
  cross.position.set(crossX, groundHeightAt(crossX, crossZ) - 0.04, crossZ);
  cross.rotation.y = -0.2;
  group.add(cross);

  // 3. Subtle medieval travelers walking along the road past the cross toward Paris,
  // plus a 4th standalone Easter-egg monk up on the stone courtyard beside the entrance stairs
  const travelerSpecs: [number, number, number, number, string?, number?][] = [
    [-4.0, 24.5, 0.58, 0x3b3025],
    [-5.6, 29.0, -2.26, 0x453b2f],
    [-6.0, 33.0, 0.35, 0x35312c],
    [2.4, -2.6, 0.42 + Math.PI, 0x3b3025, '/assets/easter-egg-monk.jpg', 4.62],
  ];
  const roadsideTravelers: THREE.Group[] = [];
  // One shared wool weave for every cloak (tinted per person)
  const clothMaps = createClothMaps(128, 4);
  clothMaps.map.repeat.set(4, 3);
  clothMaps.normalMap.repeat.set(4, 3);
  ownedTex.push(clothMaps.map, clothMaps.normalMap);
  let easterEggMonk: THREE.Group | null = null;
  let travelerVariant = 0;
  for (const [tx, tz, rotY, color, faceTex, fixedY] of travelerSpecs) {
    const traveler = buildMedievalTraveler(
      color,
      materials,
      trackGeo,
      ownedMats,
      faceTex,
      ownedTex,
      clothMaps,
      faceTex ? 0 : travelerVariant++,
    );
    traveler.position.set(tx, fixedY ?? groundHeightAt(tx, tz), tz);
    traveler.rotation.y = rotY;
    group.add(traveler);
    if (faceTex) easterEggMonk = traveler;
    else roadsideTravelers.push(traveler);
  }
  // Road travelers pace slowly back and forth along their heading (cloaked: no leg rig needed)
  const walkers = roadsideTravelers.map((t, i) => ({
    obj: t,
    baseX: t.position.x,
    baseZ: t.position.z,
    heading: t.rotation.y,
    amp: 2.6 + i * 0.7,
    speed: 0.17 - i * 0.02,
    phase: i * 1.9,
    yaw: t.rotation.y,
  }));

  // Keep procedural hooded medieval travelers with staffs (traveler.glb cleared & hid them)

  // 3b. Lived-in micro-details: limestone rubble, roadside stakes, cart wheel & broken planks
  group.add(buildMicroDetails(materials, trackGeo));

  // 4. Medieval Paris Panorama on the valley horizon
  const paris = buildMedievalParisPanorama(materials, trackGeo, ownedMats);
  // Seat the distant city down in the Seine valley, far below the hilltop
  paris.position.y = PARIS_PLAIN_Y;
  paris.scale.setScalar(PARIS_SCALE);
  // ~700 static houses, towers, ramparts and cathedral parts -> a few draw calls per material
  const parisChimneys = (paris.userData.chimneys as THREE.Vector3[]) ?? [];
  const parisWindows = (paris.userData.windows as { pos: THREE.Vector3; bright: number }[]) ?? [];
  const windmillSails = (paris.userData.windmillSails as THREE.Group[]) ?? [];
  ownedGeos.push(...mergeStaticByMaterial(paris));
  group.add(paris);

  // Chimney smoke: one Points draw call, plumes rise, widen, drift with the wind and fade
  const PUFFS = 7;
  const smokeCount = parisChimneys.length * PUFFS;
  const smokePos = new Float32Array(smokeCount * 3);
  const smokePhase = new Float32Array(smokeCount);
  const smokeSeed = new Float32Array(smokeCount);
  const smokeRand = mulberry32(8812);
  parisChimneys.forEach((c, ci) => {
    const base = smokeRand();
    for (let k = 0; k < PUFFS; k++) {
      const i = ci * PUFFS + k;
      smokePos[i * 3] = c.x;
      smokePos[i * 3 + 1] = c.y;
      smokePos[i * 3 + 2] = c.z;
      smokePhase[i] = (k / PUFFS + base) % 1;
      smokeSeed[i] = smokeRand();
    }
  });
  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
  smokeGeo.setAttribute('aPhase', new THREE.BufferAttribute(smokePhase, 1));
  smokeGeo.setAttribute('aSeed', new THREE.BufferAttribute(smokeSeed, 1));
  ownedGeos.push(smokeGeo);
  const smokeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: 0.55 },
      uViewH: { value: 900 },
      uColor: { value: new THREE.Color('#bfc2c4') },
    },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aSeed;
      uniform float uTime;
      uniform float uWind;
      uniform float uViewH;
      varying float vLife;
      void main() {
        float life = fract(uTime * 0.055 + aPhase);
        vLife = life;
        vec3 p = position;
        p.y += life * 15.0;
        p.x += (0.35 + uWind * 1.0) * life * life * 26.0 + sin(life * 6.0 + aSeed * 20.0) * life * 1.6;
        p.z += cos(life * 5.0 + aSeed * 15.0) * life * 1.3;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float worldSize = (1.8 + life * 7.5) * 1.7;
        gl_PointSize = clamp(worldSize * projectionMatrix[1][1] * uViewH * 0.5 / max(-mv.z, 1.0), 1.0, 90.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vLife;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.1, d);
        a *= smoothstep(0.0, 0.1, vLife) * (1.0 - smoothstep(0.5, 1.0, vLife));
        gl_FragColor = vec4(uColor, a * 0.3);
      }
    `,
  });
  ownedMats.push(smokeMat);
  const smoke = new THREE.Points(smokeGeo, smokeMat);
  smoke.position.copy(paris.position);
  smoke.scale.copy(paris.scale);
  smoke.frustumCulled = false;
  group.add(smoke);

  // Glowing windows of distant Paris: one additive Points draw call, fades in with the dark
  const winPos = new Float32Array(parisWindows.length * 3);
  const winBright = new Float32Array(parisWindows.length);
  parisWindows.forEach((wnd, i) => {
    winPos[i * 3] = wnd.pos.x;
    winPos[i * 3 + 1] = wnd.pos.y;
    winPos[i * 3 + 2] = wnd.pos.z;
    winBright[i] = wnd.bright;
  });
  const winGeo = new THREE.BufferGeometry();
  winGeo.setAttribute('position', new THREE.BufferAttribute(winPos, 3));
  winGeo.setAttribute('aBright', new THREE.BufferAttribute(winBright, 1));
  ownedGeos.push(winGeo);
  const winMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uLights: { value: 0 },
      uViewH: { value: 900 },
    },
    vertexShader: /* glsl */ `
      attribute float aBright;
      uniform float uTime;
      uniform float uLights;
      uniform float uViewH;
      varying float vA;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float flick = 0.86 + 0.14 * sin(uTime * (1.5 + aBright * 3.0) + aBright * 57.0);
        // Distant haze swallows the farthest lights
        vA = uLights * aBright * flick * 1.6 * exp(-max(-mv.z, 0.0) * 0.003);
        gl_PointSize = clamp(3.6 * projectionMatrix[1][1] * uViewH * 0.5 / max(-mv.z, 1.0), 2.5, 20.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.0, d);
        gl_FragColor = vec4(vec3(1.0, 0.72, 0.38) * a * a, a * vA);
      }
    `,
  });
  ownedMats.push(winMat);
  const windowLights = new THREE.Points(winGeo, winMat);
  windowLights.position.copy(paris.position);
  windowLights.scale.copy(paris.scale);
  windowLights.frustumCulled = false;
  windowLights.visible = false;
  group.add(windowLights);

  // 4b. Hôpital Saint-Louis pavilion & walled garden in the southwestern valley plain
  const hospital = buildHopitalSaintLouis(materials, trackGeo, ownedMats);
  const hx = 72.0;
  const hz = 132.0;
  hospital.position.set(hx, groundHeightAt(hx, hz) - 0.35, hz);
  hospital.rotation.y = -0.35;
  hospital.scale.setScalar(0.82);
  ownedGeos.push(...mergeStaticByMaterial(hospital));
  group.add(hospital);

  // 4c. Distant suburb villages & church spires (La Villette / Belleville) behind the mound
  const villages = buildDistantVillages(materials, trackGeo, ownedMats);
  ownedGeos.push(...mergeStaticByMaterial(villages));
  group.add(villages);

  // 5. Flock of animated circling & perched ravens/crows
  const birdsGroup = new THREE.Group();
  group.add(birdsGroup);

  const ravenMat = new THREE.MeshStandardMaterial({
    color: 0x151619,
    roughness: 0.72,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  ownedMats.push(ravenMat);

  const flyingRavens: FlyingRaven[] = [];
  const perchedRavens: PerchedRaven[] = [];

  const bodyGeo = trackGeo(new THREE.ConeGeometry(0.11, 0.52, 6));
  bodyGeo.rotateX(Math.PI / 2);

  // Tapered bird wing silhouette
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0.08);
  wingShape.lineTo(0.45, 0.14);
  wingShape.lineTo(0.72, 0.01);
  wingShape.lineTo(0.42, -0.15);
  wingShape.lineTo(0, -0.1);
  wingShape.closePath();
  const rightWingGeo = trackGeo(new THREE.ShapeGeometry(wingShape));
  rightWingGeo.rotateX(-Math.PI / 2);

  const leftWingGeo = rightWingGeo.clone();
  leftWingGeo.scale(-1, 1, 1);
  ownedGeos.push(leftWingGeo);

  const flyingCount = 26;
  for (let i = 0; i < flyingCount; i++) {
    const root = new THREE.Group();
    const body = new THREE.Mesh(bodyGeo, ravenMat);
    root.add(body);

    const rWing = new THREE.Mesh(rightWingGeo, ravenMat);
    rWing.position.set(0.05, 0.02, 0);
    root.add(rWing);

    const lWing = new THREE.Mesh(leftWingGeo, ravenMat);
    lWing.position.set(-0.05, 0.02, 0);
    root.add(lWing);

    const scale = 0.78 + rand() * 0.45;
    root.scale.setScalar(scale);
    birdsGroup.add(root);

    flyingRavens.push({
      root,
      leftWing: lWing,
      rightWing: rWing,
      centerX: (rand() - 0.5) * 14,
      centerZ: (rand() - 0.5) * 12,
      radiusX: 9.5 + rand() * 14.5,
      radiusZ: 8.5 + rand() * 13.5,
      baseY: 16.5 + rand() * 11.5,
      speed: 0.24 + rand() * 0.24,
      phase: rand() * Math.PI * 2,
      flapSpeed: 5.2 + rand() * 3.4,
      bobAmp: 0.45 + rand() * 0.75,
      dir: rand() > 0.35 ? 1 : -1,
    });
  }

  // Perched ravens resting along the upper stone capitals & top crossbeams
  const perchBodyGeo = trackGeo(new THREE.SphereGeometry(0.14, 7, 6));
  const perchHeadGeo = trackGeo(new THREE.SphereGeometry(0.09, 6, 6));
  const beakGeo = trackGeo(new THREE.ConeGeometry(0.032, 0.14, 4));
  beakGeo.rotateX(Math.PI / 2);

  // Distribute 16 perched ravens evenly across pillar caps AND all 3 beam tiers
  const selectedPerches: THREE.Vector3[] = [];
  const step = Math.max(1, Math.floor(perchPoints.length / 16));
  for (let i = 0; i < perchPoints.length && selectedPerches.length < 16; i += step) {
    selectedPerches.push(perchPoints[i]);
  }
  const perchedGroups: THREE.Group[] = [];
  for (let i = 0; i < selectedPerches.length; i++) {
    const p = selectedPerches[i];
    const bird = new THREE.Group();
    bird.position.set(p.x + (rand() - 0.5) * 0.28, p.y + 0.14, p.z + (rand() - 0.5) * 0.28);
    bird.rotation.y = rand() * Math.PI * 2;

    const torso = new THREE.Mesh(perchBodyGeo, ravenMat);
    torso.scale.set(0.85, 1.0, 1.55);
    torso.rotation.x = 0.28;
    bird.add(torso);

    const head = new THREE.Mesh(perchHeadGeo, ravenMat);
    head.position.set(0, 0.14, 0.15);
    const beak = new THREE.Mesh(beakGeo, ravenMat);
    beak.position.set(0, -0.01, 0.11);
    head.add(beak);
    bird.add(head);

    birdsGroup.add(bird);
    perchedGroups.push(bird);
    perchedRavens.push({ head, phase: rand() * Math.PI * 2 });
  }

  // Perched raven behaviours: idle breathing, pecking, short hops and calls (sound is spatialised
  // at the calling bird, so the beak movement and the caw come from the same place)
  interface PerchState {
    bird: THREE.Group;
    base: THREE.Vector3;
    from: THREE.Vector3;
    to: THREE.Vector3;
    action: 'idle' | 'peck' | 'hop' | 'call';
    t0: number;
    dur: number;
    next: number;
    phase: number;
    called: boolean;
  }
  const perchStates: PerchState[] = perchedGroups.map((bird) => {
    bird.rotation.order = 'YXZ'; // yaw first, then pitch around the bird's own x axis
    return {
      bird,
      base: bird.position.clone(),
      from: bird.position.clone(),
      to: bird.position.clone(),
      action: 'idle',
      t0: 0,
      dur: 1,
      next: 2 + Math.random() * 8,
      phase: Math.random() * Math.PI * 2,
      called: false,
    };
  });
  let lastCawAt = -99;

  // Asynchronously upgrade perched ravens with the 39 KB Poly Pizza GLB model (/models/raven.glb)
  new GLTFLoader().load(
    '/models/raven.glb',
    (gltf) => {
      const src = gltf.scene;
      const box = new THREE.Box3().setFromObject(src);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const targetH = 0.44;
      const s = targetH / Math.max(0.01, size.y);

      src.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.material = ravenMat;
          o.castShadow = true;
        }
      });

      for (const bird of perchedGroups) {
        bird.clear();
        const clone = src.clone(true);
        clone.scale.setScalar(s);
        clone.position.set(-center.x * s, -box.min.y * s - 0.12, -center.z * s);
        bird.add(clone);
      }
      perchedRavens.length = 0;
      onAsyncContentLoaded?.();
    },
    undefined,
    () => {
      // Keep procedural perched ravens if GLB fails to load
    },
  );

  // Pre-allocated color targets for smooth atmospheric blending
  const targetZenith = new THREE.Color(initialAtmosphere.skyZenith);
  const targetHorizon = new THREE.Color(initialAtmosphere.skyHorizon);
  const targetCloudDark = new THREE.Color(initialAtmosphere.cloudDark);
  const targetCloudLight = new THREE.Color(initialAtmosphere.cloudLight);
  const targetSunGlow = new THREE.Color(initialAtmosphere.sunGlowColor);
  const targetSunDir = new THREE.Vector3(...initialAtmosphere.sunPosition).normalize();

  let easterEgg: EasterEggHandle | null = null;
  if (easterEggMonk) {
    const monk: THREE.Group = easterEggMonk;
    // Close-up in front of the monk along his facing direction, slightly below eye level so the hood reads
    const fwd = new THREE.Vector3(Math.sin(monk.rotation.y), 0, Math.cos(monk.rotation.y));
    const eye = monk.position.clone().add(new THREE.Vector3(0, 1.54, 0));
    const cam = eye.clone().addScaledVector(fwd, 1.75).add(new THREE.Vector3(0, 0.05, 0));
    easterEgg = {
      hit: monk.userData.hit as THREE.Object3D,
      focus: {
        position: [cam.x, cam.y, cam.z],
        target: [eye.x, eye.y - 0.02, eye.z],
        fov: 32,
      },
      ensureFace: monk.userData.ensureFace as () => void,
    };
  }

  return {
    group,
    skyMaterial: sky.material,
    easterEgg,
    setBirdsVisible: (visible: boolean) => {
      birdsGroup.visible = visible;
    },
    setFlash: (value: number) => {
      sky.material.uniforms.uFlash.value = value;
    },
    updateAtmosphere: (preset: AtmospherePreset, delta: number, immediate = false) => {
      targetZenith.set(preset.skyZenith);
      targetHorizon.set(preset.skyHorizon);
      targetCloudDark.set(preset.cloudDark);
      targetCloudLight.set(preset.cloudLight);
      targetSunGlow.set(preset.sunGlowColor);
      targetSunDir.set(...preset.sunPosition).normalize();

      const alpha = immediate ? 1 : 1 - Math.exp(-3.2 * delta);
      sky.material.uniforms.uZenithColor.value.lerp(targetZenith, alpha);
      sky.material.uniforms.uHorizonColor.value.lerp(targetHorizon, alpha);
      sky.material.uniforms.uCloudDark.value.lerp(targetCloudDark, alpha);
      sky.material.uniforms.uCloudLight.value.lerp(targetCloudLight, alpha);
      sky.material.uniforms.uSunGlowColor.value.lerp(targetSunGlow, alpha);
      sky.material.uniforms.uSunDir.value.lerp(targetSunDir, alpha).normalize();
      sky.material.uniforms.uSunGlowStrength.value = THREE.MathUtils.lerp(
        sky.material.uniforms.uSunGlowStrength.value,
        preset.sunGlowStrength,
        alpha,
      );
      // Darkness estimated from the (smoothly blended) horizon colour: stars only in real night,
      // windows already light up at dusk and in a heavy storm
      const hz = sky.material.uniforms.uHorizonColor.value as THREE.Color;
      const horizonLum = hz.r * 0.2126 + hz.g * 0.7152 + hz.b * 0.0722;
      sky.material.uniforms.uNight.value = 1 - THREE.MathUtils.smoothstep(horizonLum, 0.035, 0.11);
      const lights = 1 - THREE.MathUtils.smoothstep(horizonLum, 0.1, 0.3);
      winMat.uniforms.uLights.value = lights;
      windowLights.visible = lights > 0.02;
      // Smoke takes the colour of the haze it rises into (grey in daylight, dark blue at night)
      smokeMat.uniforms.uColor.value.copy(hz).lerp(_smokeWhite, 0.18).multiplyScalar(0.92);
    },
    update: (elapsed: number, delta: number, windStrength: number) => {
      sky.material.uniforms.uTime.value += delta * (0.65 + windStrength * 1.4);
      seine.material.uniforms.uTime.value = elapsed;

      smokeMat.uniforms.uTime.value = elapsed;
      for (const sails of windmillSails) sails.rotation.z += delta * (0.12 + windStrength * 0.5);
      winMat.uniforms.uTime.value = elapsed;
      winMat.uniforms.uViewH.value = window.innerHeight * Math.min(window.devicePixelRatio, 1.5);
      smokeMat.uniforms.uWind.value = windStrength;
      smokeMat.uniforms.uViewH.value = window.innerHeight * Math.min(window.devicePixelRatio, 1.5);

      for (const w of walkers) {
        const t = elapsed * w.speed + w.phase;
        const s = Math.sin(t) * w.amp;
        const dirSign = Math.cos(t) >= 0 ? 0 : Math.PI;
        const x = w.baseX + Math.sin(w.heading) * s;
        const z = w.baseZ + Math.cos(w.heading) * s;
        // Smoothly turn around at the ends of the beat
        const targetYaw = w.heading + dirSign;
        let diff = targetYaw - w.yaw;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        w.yaw += diff * (1 - Math.exp(-4 * delta));
        const step = Math.abs(Math.sin(elapsed * 3.3 + w.phase));
        w.obj.position.set(x, groundHeightAt(x, z) + step * 0.035, z);
        w.obj.rotation.set(0, w.yaw, Math.sin(elapsed * 3.3 + w.phase) * 0.03);
      }

      if (!birdsGroup.visible) return;

      // Update soaring ravens
      for (let i = 0; i < flyingRavens.length; i++) {
        const b = flyingRavens[i];
        const t = elapsed * b.speed * b.dir + b.phase;
        const x = b.centerX + Math.cos(t) * b.radiusX;
        const z = b.centerZ + Math.sin(t) * b.radiusZ;
        const y = b.baseY + Math.sin(t * 1.8 + b.phase) * b.bobAmp;

        // Tangent heading for realistic facing & bank angle
        const dx = -Math.sin(t) * b.radiusX * b.dir;
        const dz = Math.cos(t) * b.radiusZ * b.dir;

        b.root.position.set(x, y, z);
        b.root.rotation.set(0, Math.atan2(dx, dz), -b.dir * 0.28);

        // Intermittent glide + wing flap cycle
        const glideCycle = Math.sin(elapsed * 0.7 + b.phase * 1.3);
        const flapAmp = glideCycle > -0.25 ? 0.58 : 0.1;
        const flap = Math.sin(elapsed * b.flapSpeed + b.phase) * flapAmp;
        b.rightWing.rotation.z = flap;
        b.leftWing.rotation.z = -flap;
      }

      // Perched raven behaviours
      for (const st of perchStates) {
        const b = st.bird;
        if (st.action === 'idle') {
          b.rotation.x = Math.sin(elapsed * 1.7 + st.phase) * 0.025;
          if (elapsed >= st.next) {
            const r = Math.random();
            st.t0 = elapsed;
            st.called = false;
            if (r < 0.2 && elapsed - lastCawAt > 5) {
              st.action = 'call';
              st.dur = 0.8;
              lastCawAt = elapsed;
            } else if (r < 0.65) {
              st.action = 'peck';
              st.dur = 0.9 + Math.random() * 0.5;
            } else {
              st.action = 'hop';
              st.dur = 0.42;
              st.from.copy(b.position);
              st.to.set(
                st.base.x + (Math.random() - 0.5) * 0.6,
                st.base.y,
                st.base.z + (Math.random() - 0.5) * 0.6,
              );
            }
          }
        } else {
          const u = Math.min(1, (elapsed - st.t0) / st.dur);
          if (st.action === 'peck') {
            b.rotation.x = 0.72 * Math.pow(Math.abs(Math.sin(u * Math.PI * 2.5)), 0.8) * (1 - u * 0.3);
          } else if (st.action === 'call') {
            b.rotation.x = -0.5 * Math.sin(Math.min(1, u * 1.5) * Math.PI);
            if (!st.called && u > 0.15) {
              st.called = true;
              onRavenCaw?.(b.position.x, b.position.y, b.position.z);
            }
          } else {
            const e = u * u * (3 - 2 * u);
            b.position.lerpVectors(st.from, st.to, e);
            b.position.y += Math.sin(u * Math.PI) * 0.13;
            b.rotation.x = -0.18 * Math.sin(u * Math.PI);
          }
          if (u >= 1) {
            st.action = 'idle';
            st.next = elapsed + 3 + Math.random() * 9;
          }
        }
      }

      // Subtle head turns on perched ravens
      for (let i = 0; i < perchedRavens.length; i++) {
        const pr = perchedRavens[i];
        const lookWave = Math.sin(elapsed * 0.55 + pr.phase);
        pr.head.rotation.y = Math.sign(lookWave) * Math.pow(Math.abs(lookWave), 3) * 0.75;
      }
    },
    dispose: () => {
      ownedGeos.forEach((g) => g.dispose());
      ownedMats.forEach((m) => m.dispose());
      ownedTex.forEach((t) => t.dispose());
    },
  };
}
