import * as THREE from 'three';
import { groundHeightAt, roadInfluenceAt } from './terrain';

export interface AtmosphereEffectsResult {
  group: THREE.Group;
  update: (
    elapsed: number,
    windStrength: number,
    torchIntensity: number,
    fogColor: THREE.Color,
    fogDensity: number,
    rainIntensity: number,
    lightColor: THREE.Color,
    wetness: number,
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
 * Builds one grass tuft: 7 curved blades fanned around the root. Each blade has a wide base,
 * a bent mid-section and a single pointed tip (5 vertices / 3 triangles). UV.y carries the
 * height fraction (0 root → 1 tip) for root AO, tip colour and the GPU wind bend.
 */
function createGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const blades = 7;
  const rnd = mulberry32(7741);

  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + rnd() * 0.5;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const radius = 0.03 + rnd() * 0.07; // root offset from tuft centre
    const ox = c * radius;
    const oz = s * radius;
    // tangent (blade width direction) and outward lean direction
    const tx = -s;
    const tz = c;
    const h = 0.3 + rnd() * 0.32;
    const halfW = 0.026 + rnd() * 0.014;
    const lean = 0.07 + rnd() * 0.14;
    const base = positions.length / 3;

    // Base pair
    positions.push(ox - tx * halfW, 0, oz - tz * halfW, ox + tx * halfW, 0, oz + tz * halfW);
    // Mid pair (bent outward, slightly narrower)
    const mx = ox + c * lean * 0.45;
    const mz = oz + s * lean * 0.45;
    positions.push(mx - tx * halfW * 0.78, h * 0.55, mz - tz * halfW * 0.78);
    positions.push(mx + tx * halfW * 0.78, h * 0.55, mz + tz * halfW * 0.78);
    // Tip (drooping further out)
    positions.push(ox + c * lean, h, oz + s * lean);

    uvs.push(0, 0, 1, 0, 0, 0.55, 1, 0.55, 0.5, 1);
    indices.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, base + 4);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds ultra-lightweight GPU-driven atmosphere & ground realism effects:
 * 1. Instanced wind-swayed dry grass & weeds around the podium, stairs, cross & road edges (1 draw call)
 * 2. Wind-blown atmospheric dust / mist particles (1 Points draw call, 100% GPU vertex animation)
 * 3. Torch embers & soft additive glow halos (hidden during daytime for 0 GPU cost)
 */
export function buildAtmosphereEffects(
  torchPositions: THREE.Vector3[],
  isMobile: boolean,
  dripPositions: THREE.Vector3[] = [],
  flamePositions: THREE.Vector3[] = [],
): AtmosphereEffectsResult {
  const group = new THREE.Group();
  const rand = mulberry32(9137);
  const disposables: Array<{ dispose: () => void }> = [];

  // =========================================================================
  // 1. GPU-SWAYED INSTANCED GRASS & WEEDS (1 draw call, zero CPU per-frame cost)
  // =========================================================================
  const grassCount = isMobile ? 750 : 1850;
  const grassGeo = createGrassTuftGeometry();
  disposables.push(grassGeo);

  const grassMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: 0.55 },
      uFogColor: { value: new THREE.Color('#d2d6d9') },
      uFogDensity: { value: 0.005 },
      uLight: { value: new THREE.Color(1, 1, 1) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uWind;
      varying float vTip;
      varying vec3 vColor;
      varying float vFogDepth;

      void main() {
        vTip = uv.y;
        #ifdef USE_INSTANCING_COLOR
          vColor = instanceColor;
        #else
          vColor = vec3(0.36, 0.38, 0.24);
        #endif

        vec3 pos = position;
        vec4 worldPos = modelMatrix * instanceMatrix * vec4(pos, 1.0);

        // GPU wind sway quadratically weighted toward blade tips
        float swayPhase = uTime * (1.8 + uWind * 2.4) + worldPos.x * 0.35 + worldPos.z * 0.28;
        float bend = (sin(swayPhase) * 0.65 + cos(swayPhase * 1.7) * 0.35) * (0.04 + uWind * 0.16);
        worldPos.x += bend * vTip * vTip;
        worldPos.z += bend * 0.6 * vTip * vTip;

        vec4 mvPos = viewMatrix * worldPos;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uLight;
      varying float vTip;
      varying vec3 vColor;
      varying float vFogDepth;

      void main() {
        // Soft root AO and sun-lit, slightly yellower tips; tinted by the scene's current light
        vec3 rootCol = vColor * 0.72;
        vec3 tipCol = vColor * vec3(1.14, 1.12, 0.96);
        vec3 col = mix(rootCol, tipCol, smoothstep(0.0, 0.9, vTip));
        col *= uLight;

        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  disposables.push(grassMat);

  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
  grassMesh.castShadow = false;
  grassMesh.receiveShadow = false;
  grassMesh.frustumCulled = false;

  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  const palette = [0x56633a, 0x646e41, 0x737448, 0x4e5b33, 0x7b7549, 0x5d6839];

  let placed = 0;
  let attempts = 0;
  while (placed < grassCount && attempts < grassCount * 6) {
    attempts++;
    let gx = 0;
    let gz = 0;

    if (placed < grassCount * 0.45) {
      // Hugging the podium perimeter walls & entrance stair cheeks
      const side = placed % 4;
      if (side === 0) {
        gx = -8.6 + rand() * 17.2;
        gz = 6.2 + rand() * 4.5;
      } else if (side === 1) {
        gx = -8.6 + rand() * 17.2;
        gz = -6.2 - rand() * 4.8;
      } else if (side === 2) {
        gx = 7.2 + rand() * 4.8;
        gz = -7.5 + rand() * 15.0;
      } else {
        gx = -7.2 - rand() * 4.8;
        gz = -7.5 + rand() * 15.0;
      }
      // Keep clear of the entrance stairs footprint
      if (gz < -5.8 && gz > -12.6 && Math.abs(gx) < 2.2) continue;
    } else if (placed < grassCount * 0.65) {
      // Around the wayside stone cross beside the approach road (3.6, 20.5)
      const a = rand() * Math.PI * 2;
      const d = 1.1 + rand() * 5.2;
      gx = 3.6 + Math.cos(a) * d;
      gz = 20.5 + Math.sin(a) * d;
    } else {
      // Scattered hilltop tufts outside the podium footprint
      const a = rand() * Math.PI * 2;
      const d = 8.4 + rand() * 18.5;
      gx = Math.cos(a) * d;
      gz = Math.sin(a) * d;
      if (Math.abs(gx) < 7.3 && Math.abs(gz) < 6.3) continue;
    }

    // Keep the dirt road track clear of grass
    if (roadInfluenceAt(gx, gz) > 0.22) continue;

    const gy = groundHeightAt(gx, gz);
    const scaleXZ = 0.8 + rand() * 0.9;
    const scaleY = 0.6 + rand() * 0.9;
    dummy.position.set(gx, gy - 0.02, gz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(scaleXZ, scaleY, scaleXZ);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(placed, dummy.matrix);

    cTmp.setHex(palette[Math.floor(rand() * palette.length)]);
    cTmp.offsetHSL((rand() - 0.5) * 0.03, (rand() - 0.5) * 0.06, (rand() - 0.5) * 0.06);
    grassMesh.setColorAt(placed, cTmp);
    placed++;
  }
  grassMesh.count = placed;
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  group.add(grassMesh);

  // =========================================================================
  // 2. WIND-BLOWN ATMOSPHERIC DUST / MIST PARTICLES (1 Points draw call, GPU)
  // =========================================================================
  const dustCount = isMobile ? 110 : 240;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustSeeds = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (rand() - 0.5) * 44;
    dustPositions[i * 3 + 1] = rand() * 16;
    dustPositions[i * 3 + 2] = (rand() - 0.5) * 44;
    dustSeeds[i] = rand();
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dustSeeds, 1));
  disposables.push(dustGeo);

  const dustMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: 0.55 },
      uColor: { value: new THREE.Color('#e4e0d8') },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime;
      uniform float uWind;
      varying float vAlpha;

      void main() {
        vec3 p = position;
        float speed = 0.8 + uWind * 2.8;
        p.x = mod(p.x + uTime * speed + 22.0, 44.0) - 22.0;
        p.z = mod(p.z + uTime * speed * 0.45 + 22.0, 44.0) - 22.0;
        p.y += sin(uTime * (0.7 + aSeed) + aSeed * 6.28) * 0.45;

        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp((18.0 + aSeed * 16.0) / max(1.0, -mvPos.z), 1.5, 4.5);
        vAlpha = (0.14 + aSeed * 0.16) * smoothstep(38.0, 8.0, -mvPos.z);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float soft = smoothstep(0.5, 0.1, d);
        gl_FragColor = vec4(uColor, soft * vAlpha);
      }
    `,
  });
  disposables.push(dustMat);
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  group.add(dustPoints);

  // =========================================================================
  // 3. TORCH EMBERS & SOFT ADDITIVE GLOW HALOS (0 cost when torches are off)
  // =========================================================================
  const torchGroup = new THREE.Group();
  torchGroup.visible = false;
  group.add(torchGroup);

  const emberCount = torchPositions.length * (isMobile ? 12 : 24);
  let emberMat: THREE.ShaderMaterial | null = null;
  const glowMats: THREE.SpriteMaterial[] = [];

  if (emberCount > 0) {
    const emberPos = new Float32Array(emberCount * 3);
    const emberPhase = new Float32Array(emberCount);
    for (let i = 0; i < emberCount; i++) {
      const origin = torchPositions[i % torchPositions.length];
      emberPos[i * 3] = origin.x;
      emberPos[i * 3 + 1] = origin.y + 0.15;
      emberPos[i * 3 + 2] = origin.z;
      emberPhase[i] = rand();
    }
    const emberGeo = new THREE.BufferGeometry();
    emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
    emberGeo.setAttribute('aPhase', new THREE.BufferAttribute(emberPhase, 1));
    disposables.push(emberGeo);

    emberMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uWind: { value: 0.55 },
      },
      vertexShader: /* glsl */ `
        attribute float aPhase;
        uniform float uTime;
        uniform float uWind;
        varying float vLife;

        void main() {
          float life = fract(uTime * 0.45 + aPhase);
          vLife = life;
          vec3 p = position;
          p.y += life * 2.2;
          p.x += sin(uTime * 3.0 + aPhase * 12.0) * 0.14 * life + uWind * life * 0.65;
          p.z += cos(uTime * 2.4 + aPhase * 9.0) * 0.14 * life;
          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp((24.0 * (1.0 - life * 0.6)) / max(1.0, -mvPos.z), 1.5, 5.5);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vLife;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float glow = smoothstep(0.5, 0.05, d);
          vec3 col = mix(vec3(1.0, 0.78, 0.35), vec3(0.95, 0.32, 0.08), vLife);
          float alpha = glow * sin(vLife * 3.14159) * 0.85;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    disposables.push(emberMat);
    const embers = new THREE.Points(emberGeo, emberMat);
    embers.frustumCulled = false;
    torchGroup.add(embers);

    // Soft radial glow sprite around each torch flame
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 64;
    glowCanvas.height = 64;
    const gctx = glowCanvas.getContext('2d')!;
    const grad = gctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255, 210, 130, 0.75)');
    grad.addColorStop(0.4, 'rgba(255, 135, 45, 0.26)');
    grad.addColorStop(1, 'rgba(255, 90, 20, 0.0)');
    gctx.fillStyle = grad;
    gctx.fillRect(0, 0, 64, 64);
    const glowTex = new THREE.CanvasTexture(glowCanvas);
    disposables.push(glowTex);

    for (const tp of torchPositions) {
      const sm = new THREE.SpriteMaterial({
        map: glowTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.65,
      });
      disposables.push(sm);
      glowMats.push(sm);
      const sp = new THREE.Sprite(sm);
      sp.position.set(tp.x, tp.y + 0.16, tp.z);
      sp.scale.set(1.65, 1.65, 1.0);
      torchGroup.add(sp);
    }
  }

  // Animated flame tongues: camera-facing quads with a noise-licked teardrop shape, 1 draw call per torch while lit
  let flameMat: THREE.ShaderMaterial | null = null;
  if (flamePositions.length > 0) {
    const flameGeo = new THREE.PlaneGeometry(1, 1);
    flameGeo.translate(0, 0.5, 0); // anchor at the base of the flame
    disposables.push(flameGeo);
    flameMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uSeed: { value: 0 }, uSize: { value: new THREE.Vector2(0.3, 0.62) } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        uniform vec2 uSize;
        void main() {
          vUv = uv;
          // Billboard: keep the quad's centre, expand it in view space
          vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          c.xy += position.xy * uSize;
          gl_Position = projectionMatrix * c;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uSeed;
        float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
        }
        void main() {
          float t = uTime + uSeed;
          vec2 p = vec2(vUv.x - 0.5, vUv.y);
          // Licking motion: noise scrolls upward and shears the flame sideways more towards the tip
          float n = vnoise(vec2(p.x * 5.0, p.y * 3.2 - t * 3.4)) * 0.6 + vnoise(vec2(p.x * 11.0 + 7.0, p.y * 6.0 - t * 5.8)) * 0.4;
          p.x += (n - 0.5) * 0.34 * p.y + sin(t * 7.0 + p.y * 4.0) * 0.045 * p.y;
          // Teardrop silhouette that thins to a flickering tip
          float height = 0.88 + 0.12 * sin(t * 9.0) * sin(t * 4.3 + 1.0);
          float yy = p.y / height;
          float width = 0.34 * pow(max(1.0 - yy, 0.0), 0.8) * smoothstep(0.0, 0.16, yy);
          float shape = 1.0 - smoothstep(width * 0.55, width, abs(p.x));
          shape *= 1.0 - smoothstep(0.55, 1.0, yy + (n - 0.5) * 0.35);
          float core = shape * (1.0 - smoothstep(0.0, 0.5, abs(p.x) / max(width, 0.001))) * (1.0 - yy * 0.7);
          vec3 col = mix(vec3(0.95, 0.30, 0.05), vec3(1.0, 0.68, 0.22), clamp(shape * 1.4 - yy * 0.5, 0.0, 1.0));
          col = mix(col, vec3(1.0, 0.95, 0.75), core * 0.85);
          gl_FragColor = vec4(col, shape * 0.9);
        }
      `,
    });
    disposables.push(flameMat);
    flamePositions.forEach((fp, i) => {
      // One material per torch would break the shared time uniform; a shared material with a per-mesh phase
      // is done by cloning cheaply: the clone keeps the same program, only the seed differs.
      const m = flameMat!.clone();
      m.uniforms = { uTime: flameMat!.uniforms.uTime, uSeed: { value: i * 3.7 }, uSize: flameMat!.uniforms.uSize };
      disposables.push(m);
      const mesh = new THREE.Mesh(flameGeo, m);
      mesh.position.copy(fp);
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      torchGroup.add(mesh);
    });
  }

  // =========================================================================
  // 4. GPU RAIN STREAKS (1 LineSegments draw call; wraps in a box around the camera,
  //    hidden entirely — zero GPU cost — when the preset has no rain)
  // =========================================================================
  const rainCount = isMobile ? 700 : 1800;
  const RAIN_BOX = 26;
  const rainPos = new Float32Array(rainCount * 2 * 3);
  const rainEnd = new Float32Array(rainCount * 2);
  const rainSeed = new Float32Array(rainCount * 2);
  for (let i = 0; i < rainCount; i++) {
    const x = rand();
    const y = rand();
    const z = rand();
    const seed = rand();
    for (let v = 0; v < 2; v++) {
      const k = i * 2 + v;
      rainPos[k * 3] = x;
      rainPos[k * 3 + 1] = y;
      rainPos[k * 3 + 2] = z;
      rainEnd[k] = v;
      rainSeed[k] = seed;
    }
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  rainGeo.setAttribute('aEnd', new THREE.BufferAttribute(rainEnd, 1));
  rainGeo.setAttribute('aSeed', new THREE.BufferAttribute(rainSeed, 1));
  disposables.push(rainGeo);
  const rainMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: 0.55 },
      uIntensity: { value: 0 },
      uColor: { value: new THREE.Color('#cfd6dc') },
    },
    vertexShader: /* glsl */ `
      attribute float aEnd;
      attribute float aSeed;
      uniform float uTime;
      uniform float uWind;
      varying float vAlpha;
      void main() {
        const float BOX = ${RAIN_BOX.toFixed(1)};
        vec3 slant = vec3(uWind * 1.6, -1.0, uWind * 0.5);
        float fall = 9.0 + aSeed * 3.0;
        // Position inside a camera-centred box; fract() wraps drops that leave it
        vec3 p = position * BOX;
        p += slant * fall * uTime;
        vec3 centre = cameraPosition + vec3(0.0, -BOX * 0.25, 0.0);
        p = mod(p - centre + BOX * 0.5, BOX) - BOX * 0.5 + centre;
        // Streak: top vertex trails along the fall direction
        p -= normalize(slant) * aEnd * 0.9;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float dist = -mv.z;
        // Fade drops in right at the lens and out toward the edge of the box
        float fade = smoothstep(0.6, 3.0, dist) * (1.0 - smoothstep(BOX * 0.4, BOX * 0.55, dist));
        vAlpha = (1.0 - aEnd * 0.85) * fade * 0.9;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying float vAlpha;
      void main() {
        gl_FragColor = vec4(uColor, vAlpha * uIntensity);
      }
    `,
  });
  disposables.push(rainMat);
  let rainSmooth = 0;
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false;
  rain.visible = false;
  group.add(rain);

  // =========================================================================
  // 5. GROUND DETAIL: scattered pebbles (1 InstancedMesh) + wet mud patches on the road (1 draw call)
  // =========================================================================
  const pebbleCount = isMobile ? 260 : 720;
  const pebbleGeo = new THREE.IcosahedronGeometry(1, 0);
  disposables.push(pebbleGeo);
  const pebbleMat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, flatShading: true });
  disposables.push(pebbleMat);
  const pebbles = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebbleCount);
  pebbles.receiveShadow = true;
  pebbles.castShadow = false;
  const pebbleRand = mulberry32(2203);
  const pebbleColors = [0x8d877a, 0x77726a, 0x9a9283, 0x6c675f, 0xa39a86, 0x857a68];
  let pebblePlaced = 0;
  for (let attempt = 0; pebblePlaced < pebbleCount && attempt < pebbleCount * 12; attempt++) {
    const mode = pebblePlaced % 4; // 0,1: podium surroundings; 2: road shoulders; 3: scatter
    let px: number;
    let pz: number;
    if (mode <= 1) {
      px = (pebbleRand() - 0.5) * 30;
      pz = (pebbleRand() - 0.5) * 30;
      if (Math.abs(px) < 7.6 && Math.abs(pz) < 6.6) continue;
    } else {
      const a = pebbleRand() * Math.PI * 2;
      const d = 6 + pebbleRand() * 30;
      px = Math.cos(a) * d;
      pz = Math.sin(a) * d;
      const r = roadInfluenceAt(px, pz);
      if (mode === 2 && (r < 0.08 || r > 0.7)) continue;
    }
    const size = 0.022 + Math.pow(pebbleRand(), 2.4) * 0.12;
    const gy = groundHeightAt(px, pz);
    dummy.position.set(px, gy + size * 0.18, pz);
    dummy.rotation.set(pebbleRand() * 3, pebbleRand() * 6, pebbleRand() * 3);
    dummy.scale.set(size * (0.8 + pebbleRand() * 0.6), size * 0.55, size * (0.8 + pebbleRand() * 0.6));
    dummy.updateMatrix();
    pebbles.setMatrixAt(pebblePlaced, dummy.matrix);
    cTmp.setHex(pebbleColors[Math.floor(pebbleRand() * pebbleColors.length)]);
    cTmp.offsetHSL(0, (pebbleRand() - 0.5) * 0.06, (pebbleRand() - 0.5) * 0.08);
    pebbles.setColorAt(pebblePlaced, cTmp);
    pebblePlaced++;
  }
  pebbles.count = pebblePlaced;
  pebbles.instanceMatrix.needsUpdate = true;
  if (pebbles.instanceColor) pebbles.instanceColor.needsUpdate = true;
  group.add(pebbles);

  // Dark, damp mud patches in wheel ruts and hollows along the road
  const mudCanvas = document.createElement('canvas');
  mudCanvas.width = mudCanvas.height = 64;
  const mctx = mudCanvas.getContext('2d')!;
  const mgrad = mctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  mgrad.addColorStop(0, 'rgba(255,255,255,0.95)');
  mgrad.addColorStop(0.6, 'rgba(255,255,255,0.55)');
  mgrad.addColorStop(1, 'rgba(255,255,255,0)');
  mctx.fillStyle = mgrad;
  mctx.fillRect(0, 0, 64, 64);
  const mudTex = new THREE.CanvasTexture(mudCanvas);
  disposables.push(mudTex);
  const mudMat = new THREE.MeshStandardMaterial({
    map: mudTex,
    color: 0x30261c,
    roughness: 0.35,
    metalness: 0,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  disposables.push(mudMat);
  const mudGeo = new THREE.PlaneGeometry(1, 1);
  mudGeo.rotateX(-Math.PI / 2);
  disposables.push(mudGeo);
  const mudCount = isMobile ? 36 : 90;
  const mud = new THREE.InstancedMesh(mudGeo, mudMat, mudCount);
  mud.receiveShadow = true;
  let mudPlaced = 0;
  for (let attempt = 0; mudPlaced < mudCount && attempt < mudCount * 40; attempt++) {
    const a = pebbleRand() * Math.PI * 2;
    const d = 5 + pebbleRand() * 32;
    const mx = Math.cos(a) * d;
    const mz = Math.sin(a) * d;
    if (roadInfluenceAt(mx, mz) < 0.45) continue;
    const sx = 0.35 + pebbleRand() * 0.95;
    dummy.position.set(mx, groundHeightAt(mx, mz) + 0.035, mz);
    dummy.rotation.set(0, pebbleRand() * Math.PI, 0);
    dummy.scale.set(sx, 1, sx * (0.4 + pebbleRand() * 0.6));
    dummy.updateMatrix();
    mud.setMatrixAt(mudPlaced++, dummy.matrix);
  }
  mud.count = mudPlaced;
  mud.instanceMatrix.needsUpdate = true;
  group.add(mud);

  // =========================================================================
  // 6. DRIPS: rainwater falling from the beams, chains and ropes once everything is soaked
  // =========================================================================
  const DRIPS_PER = 2;
  const dripCount = dripPositions.length * DRIPS_PER;
  const dripPos = new Float32Array(dripCount * 3);
  const dripPhase = new Float32Array(dripCount);
  const dripSeed = new Float32Array(dripCount);
  const dripRand = mulberry32(6601);
  dripPositions.forEach((p, i) => {
    for (let k = 0; k < DRIPS_PER; k++) {
      const j = i * DRIPS_PER + k;
      dripPos[j * 3] = p.x;
      dripPos[j * 3 + 1] = p.y - 0.2;
      dripPos[j * 3 + 2] = p.z;
      dripPhase[j] = dripRand();
      dripSeed[j] = dripRand();
    }
  });
  const dripGeo = new THREE.BufferGeometry();
  dripGeo.setAttribute('position', new THREE.BufferAttribute(dripPos, 3));
  dripGeo.setAttribute('aPhase', new THREE.BufferAttribute(dripPhase, 1));
  dripGeo.setAttribute('aSeed', new THREE.BufferAttribute(dripSeed, 1));
  disposables.push(dripGeo);
  const dripMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uWet: { value: 0 }, uViewH: { value: 900 } },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aSeed;
      uniform float uTime;
      uniform float uViewH;
      varying float vA;
      void main() {
        float life = fract(uTime * (0.55 + aSeed * 0.5) + aPhase);
        // Water gathers, then falls with gravity (quadratic drop)
        vec3 p = position + vec3((aSeed - 0.5) * 0.22, -life * life * 3.2, (aPhase - 0.5) * 0.22);
        vA = smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.7, 1.0, life));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = clamp(0.045 * projectionMatrix[1][1] * uViewH * 0.5 / max(-mv.z, 0.5), 1.5, 6.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uWet;
      varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(0.78, 0.86, 0.95, smoothstep(1.0, 0.2, d) * vA * uWet * 0.7);
      }
    `,
  });
  disposables.push(dripMat);
  const drips = new THREE.Points(dripGeo, dripMat);
  drips.frustumCulled = false;
  drips.visible = false;
  group.add(drips);

  return {
    group,
    update: (elapsed, windStrength, torchIntensity, fogColor, fogDensity, rainIntensity, lightColor, wetness) => {
      const dripWet = THREE.MathUtils.smoothstep(wetness, 0.55, 0.9);
      drips.visible = dripWet > 0.01;
      if (drips.visible) {
        dripMat.uniforms.uTime.value = elapsed;
        dripMat.uniforms.uWet.value = dripWet;
        dripMat.uniforms.uViewH.value = window.innerHeight * Math.min(window.devicePixelRatio, 1.5);
      }
      grassMat.uniforms.uLight.value.copy(lightColor);
      // Ease rain in/out when switching presets (frame-rate independent enough for a fade)
      rainSmooth += (rainIntensity - rainSmooth) * 0.03;
      rain.visible = rainSmooth > 0.01;
      if (rain.visible) {
        rainMat.uniforms.uTime.value = elapsed;
        rainMat.uniforms.uWind.value = windStrength;
        rainMat.uniforms.uIntensity.value = rainSmooth;
        rainMat.uniforms.uColor.value.copy(fogColor).lerp(cTmp.setHex(0xffffff), 0.45);
      }

      grassMat.uniforms.uTime.value = elapsed;
      grassMat.uniforms.uWind.value = windStrength;
      grassMat.uniforms.uFogColor.value.copy(fogColor);
      grassMat.uniforms.uFogDensity.value = fogDensity;

      dustMat.uniforms.uTime.value = elapsed;
      dustMat.uniforms.uWind.value = windStrength;
      dustMat.uniforms.uColor.value.copy(fogColor).lerp(cTmp.setHex(0xffffff), 0.35);

      const torchesOn = torchIntensity > 0.05;
      torchGroup.visible = torchesOn;
      if (torchesOn && flameMat) flameMat.uniforms.uTime.value = elapsed;
      if (torchesOn && emberMat) {
        emberMat.uniforms.uTime.value = elapsed;
        emberMat.uniforms.uWind.value = windStrength;
        const flicker = 0.55 + Math.sin(elapsed * 11.0) * 0.08 + Math.cos(elapsed * 17.3) * 0.05;
        for (let i = 0; i < glowMats.length; i++) {
          glowMats[i].opacity = flicker * Math.min(1, torchIntensity * 0.35);
        }
      }
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
