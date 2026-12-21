import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  ARCHITECTURAL_HOTSPOTS,
  ATMOSPHERE_PRESETS,
  CAMERA_PRESETS,
  type AtmosphereId,
  type AtmospherePreset,
  type CameraPresetId,
} from '../data/montfauconData';
import { createMaterialLibrary } from './textures';
import { buildHilltopTerrain, groundHeightAt } from './terrain';
import { buildMontfauconMonument } from './monument';
import { buildSurroundings } from './surroundings';
import {
  applyExternalPbrToMaterial,
  disposeExternalPBRTextures,
  loadExternalPBRTextures,
  type ExternalTextureBundle,
} from './pbrTextures';
import { buildSkyEnvironmentMap } from './skyEnvironment';
import {
  applyHeightFogToObjectTree,
  applyRealismShaderPatch,
  createSharedRealismUniforms,
  type SharedRealismUniforms,
} from './realismShaders';
import {
  createPostProcessingRig,
  type PostProcessingRig,
  type SunShaftsState,
} from './postProcessing';
import { buildAtmosphereEffects, type AtmosphereEffectsResult } from './atmosphereEffects';

export interface ProjectedHotspot {
  id: string;
  x: number;
  y: number;
  visible: boolean;
}

export type LoadStageId =
  | 'renderer'
  | 'materials'
  | 'terrain'
  | 'monument'
  | 'surroundings'
  | 'shaders'
  | 'textures'
  | 'ready';

export interface LoadProgress {
  stage: LoadStageId;
  percent: number;
  loadedAssets?: number;
  totalAssets?: number;
}

export interface SceneCallbacks {
  onHotspotsProjected?: (points: ProjectedHotspot[]) => void;
  onWebglUnavailable?: () => void;
  onManualCameraControl?: () => void;
  onLoadProgress?: (progress: LoadProgress) => void;
}

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

// Pre-allocated math helpers outside the render loop (Zero GC)
const _projVec = new THREE.Vector3();
const _sunColorTarget = new THREE.Color();
const _hemiSkyTarget = new THREE.Color();
const _hemiGroundTarget = new THREE.Color();
const _rimColorTarget = new THREE.Color();
const _fogColorTarget = new THREE.Color();
const _sunPosTarget = new THREE.Vector3();
const _shaftSunDir = new THREE.Vector3();
const _shaftCamForward = new THREE.Vector3();
const _shaftSunProjected = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class MontfauconSceneController {
  private container: HTMLElement;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private controls!: OrbitControls;
  private isSoftwareGl: boolean;
  private isMobileDevice: boolean;
  private callbacks: SceneCallbacks;

  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private fog!: THREE.FogExp2;

  private materials!: ReturnType<typeof createMaterialLibrary>;
  private terrain!: ReturnType<typeof buildHilltopTerrain>;
  private monument!: ReturnType<typeof buildMontfauconMonument>;
  private surroundings!: ReturnType<typeof buildSurroundings>;
  private atmoEffects: AtmosphereEffectsResult | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private externalPbr: ExternalTextureBundle | null = null;
  private realismUniforms: SharedRealismUniforms = createSharedRealismUniforms();
  private postFx: PostProcessingRig | null = null;
  private sunShaftsState: SunShaftsState = {
    intensity: 0,
    sunX: 0.5,
    sunY: 0.75,
    threshold: 0.45,
  };

  private frameId = 0;
  private frameCounter = 0;
  private viewportWidth = 1;
  private viewportHeight = 1;
  private hasLastCam = false;
  private lastCamX = 0;
  private lastCamY = 0;
  private lastCamZ = 0;
  private lastCamQx = 0;
  private lastCamQy = 0;
  private lastCamQz = 0;
  private lastCamQw = 0;
  private lastCamFov = 0;
  private disposed = false;
  private paused = false;
  private clock = new THREE.Clock();
  private elapsed = 0;

  // Dynamic simulation parameters
  private atmosphereId: AtmosphereId = 'overcast';
  private windStrength = 0.55;
  private cutawayEnabled = false;
  private autoOrbit = false;
  private showHotspots = true;
  private showBirds = true;
  private showFigures = true;

  // Smooth camera transition targets
  private isTransitioning = false;
  private targetCamPos = new THREE.Vector3();
  private targetLookAt = new THREE.Vector3();
  private targetFov = 44;

  // Pre-allocated hotspot world vectors and output array
  private hotspotVectors = ARCHITECTURAL_HOTSPOTS.map(
    (h) => new THREE.Vector3(h.worldPos[0], h.worldPos[1], h.worldPos[2]),
  );
  private projectedBuffer: ProjectedHotspot[] = ARCHITECTURAL_HOTSPOTS.map((h) => ({
    id: h.id,
    x: 0,
    y: 0,
    visible: false,
  }));

  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement, callbacks: SceneCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();
    this.isMobileDevice =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768);

    void this.init().catch(() => {
      if (!this.disposed) {
        this.callbacks.onWebglUnavailable?.();
      }
    });
  }

  private emitProgress(
    stage: LoadStageId,
    percent: number,
    loadedAssets?: number,
    totalAssets?: number,
  ): void {
    if (this.disposed) return;
    this.callbacks.onLoadProgress?.({ stage, percent, loadedAssets, totalAssets });
  }

  private async init(): Promise<void> {
    this.emitProgress('renderer', 6);
    await yieldFrame();
    if (this.disposed) return;

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.viewportWidth = width;
    this.viewportHeight = height;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = ATMOSPHERE_PRESETS.overcast.exposure;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, this.isMobileDevice ? 1.25 : 1.5),
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    // r187 unified filter: 5-sample Vogel-disk PCF with hardware bilinear compare
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Throttle 4096² shadow map re-renders to every 4th frame (~15 Hz) to cut shadow GPU load by 75%
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;

    // Kick off 2K PBR texture downloads immediately so network I/O overlaps with CPU geometry build
    const pbrTotal = 15;
    const pbrPromise = loadExternalPBRTextures(this.renderer);

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    this.container.appendChild(canvas);

    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    // Scene & horizon-matched fog
    this.scene = new THREE.Scene();
    const initialAtmo = ATMOSPHERE_PRESETS[this.atmosphereId];
    this.scene.background = new THREE.Color(initialAtmo.fogColor);
    this.fog = new THREE.FogExp2(initialAtmo.fogColor, initialAtmo.fogDensity);
    this.scene.fog = this.fog;

    // Outdoor sky-driven PMREM environment map for authentic iron & limestone IBL reflections
    this.envRT = buildSkyEnvironmentMap(this.renderer, initialAtmo);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.58;

    // Camera positioned at iconic 3/4 Montfaucon panorama angle
    const startPreset = CAMERA_PRESETS[0];
    this.camera = new THREE.PerspectiveCamera(startPreset.fov ?? 44, width / height, 0.35, 360);
    this.camera.position.set(...startPreset.position);

    // OrbitControls with smooth damping on GPU and instant response on software GL
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(...startPreset.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = true;
    this.controls.panSpeed = 0.65;
    this.controls.rotateSpeed = this.isMobileDevice ? 0.85 : 0.72;
    this.controls.minDistance = 2.2;
    this.controls.maxDistance = 92.0;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minPolarAngle = 0.14;
    this.controls.update();

    // Cancel any scripted camera transition immediately when user grabs the scene
    this.controls.addEventListener('start', () => {
      if (this.isTransitioning) {
        this.isTransitioning = false;
      }
      if (this.autoOrbit) {
        this.autoOrbit = false;
        this.callbacks.onManualCameraControl?.();
      }
    });

    // Balanced outdoor 3-point + hemisphere lighting rig
    this.hemiLight = new THREE.HemisphereLight(
      initialAtmo.hemiSky,
      initialAtmo.hemiGround,
      initialAtmo.hemiIntensity,
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(initialAtmo.sunColor, initialAtmo.sunIntensity);
    this.sunLight.position.set(...initialAtmo.sunPosition);
    this.sunLight.castShadow = !this.isSoftwareGl;
    // High-resolution 4096² shadow map on desktop, 2048² on mobile GPUs for smooth 60 FPS
    const shadowSize = this.isMobileDevice ? 2048 : 4096;
    this.sunLight.shadow.mapSize.width = shadowSize;
    this.sunLight.shadow.mapSize.height = shadowSize;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 135;
    const shadowBound = 22;
    this.sunLight.shadow.camera.left = -shadowBound;
    this.sunLight.shadow.camera.right = shadowBound;
    this.sunLight.shadow.camera.top = shadowBound;
    this.sunLight.shadow.camera.bottom = -shadowBound;
    this.sunLight.shadow.bias = -0.00025;
    this.sunLight.shadow.normalBias = 0.012;
    // Tighter PCF kernel keeps thin chain/ring/hook shadows crisp at ~1 cm/texel
    this.sunLight.shadow.radius = 1.35;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(initialAtmo.rimColor, initialAtmo.rimIntensity);
    this.rimLight.position.set(-38, 22, 34);
    this.scene.add(this.rimLight);

    // Build modular 3D world in non-blocking stages so the loader updates smoothly
    this.emitProgress('materials', 16);
    await yieldFrame();
    if (this.disposed) return;
    this.materials = createMaterialLibrary(this.renderer);

    this.emitProgress('terrain', 28);
    await yieldFrame();
    if (this.disposed) return;
    this.terrain = buildHilltopTerrain(this.renderer, this.materials);
    this.scene.add(this.terrain.group);

    this.emitProgress('monument', 40);
    await yieldFrame();
    if (this.disposed) return;
    this.monument = buildMontfauconMonument(this.materials);
    this.monument.setFiguresVisible(this.showFigures);
    this.scene.add(this.monument.group);

    this.emitProgress('surroundings', 50);
    await yieldFrame();
    if (this.disposed) return;
    this.surroundings = buildSurroundings(
      this.materials,
      this.monument.perchPoints,
      initialAtmo,
    );
    this.surroundings.setBirdsVisible(this.showBirds);
    this.scene.add(this.surroundings.group);

    // GPU-driven instanced grass, wind dust particles & torch embers/glow (mobile-budgeted)
    const torchPositions = this.monument.torchLights.map((l) => l.position.clone());
    this.atmoEffects = buildAtmosphereEffects(torchPositions, this.isMobileDevice);
    this.scene.add(this.atmoEffects.group);

    // Inject world-space weathering, anti-tiling macro-noise & valley height-fog
    this.emitProgress('shaders', 58);
    await yieldFrame();
    if (this.disposed) return;
    this.applyRealismShaders();

    // Post-processing (MSAA, full-res GTAO, sun shafts, restrained Bloom, film vignette/grain) on desktop hardware GPUs
    if (!this.isSoftwareGl && !this.isMobileDevice) {
      try {
        this.postFx = createPostProcessingRig(this.renderer, this.scene, this.camera, width, height, {
          msaaSamples: 4,
          gtaoScale: 0.65,
          gtaoSamples: 8,
        });
      } catch (err) {
        console.warn('[Montfaucon] Post-processing unavailable — falling back to direct render.', err);
        this.postFx = null;
      }
    }

    // Pre-warm shaders on hardware GPUs so the first frame renders without stutter
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Resize observer & tab visibility pause for zero background GPU usage
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    // Kick off animation loop and dismiss loader immediately using procedural maps
    this.clock.start();
    this.tick();
    this.emitProgress('ready', 100, pbrTotal, pbrTotal);

    // Apply 2K scanned PBR textures seamlessly once downloaded (non-blocking)
    void pbrPromise.then((bundle) => {
      if (this.disposed) {
        disposeExternalPBRTextures(bundle);
        return;
      }
      if (bundle) {
        this.applyExternalTextureBundle(bundle);
        this.renderer.shadowMap.needsUpdate = true;
      }
    });
  }

  private applyRealismShaders(): void {
    const fog = this.realismUniforms;
    const stoneOpts = {
      macroScale: 0.16,
      macroStrength: 0.11,
      groundDampness: 0.85,
      rainStreaks: 0.72,
      detailGrain: 0.24,
      edgeWear: 0.7,
      architecturalGrime: 0.9,
      parallaxDepth: this.isMobileDevice ? 0 : 0.018,
      heightFog: fog,
    };

    applyRealismShaderPatch(this.materials.ashlarStone, stoneOpts);
    applyRealismShaderPatch(this.monument.cutawayBlockMaterial, stoneOpts);
    applyRealismShaderPatch(this.materials.podiumStone, stoneOpts);
    applyRealismShaderPatch(this.materials.pillarStone, stoneOpts);
    applyRealismShaderPatch(this.materials.corniceStone, stoneOpts);
    applyRealismShaderPatch(this.materials.courtyardStone, {
      macroScale: 0.18,
      macroStrength: 0.12,
      groundDampness: 0.55,
      wetRuts: 0.68,
      heightFog: fog,
    });
    applyRealismShaderPatch(this.materials.crossStone, {
      macroScale: 0.25,
      macroStrength: 0.1,
      groundDampness: 0.75,
      rainStreaks: 0.5,
      heightFog: fog,
    });
    applyRealismShaderPatch(this.materials.agedOak, {
      macroScale: 0.24,
      macroStrength: 0.14,
      weatheredWood: 0.9,
      heightFog: fog,
    });
    applyRealismShaderPatch(this.materials.gateOak, {
      macroScale: 0.24,
      macroStrength: 0.12,
      groundDampness: 0.55,
      weatheredWood: 0.5,
      heightFog: fog,
    });
    applyRealismShaderPatch(this.materials.wroughtIron, {
      macroScale: 0.45,
      macroStrength: 0.08,
      layeredRust: 0.85,
      heightFog: fog,
    });
    applyRealismShaderPatch(this.materials.rockStone, {
      macroScale: 0.18,
      macroStrength: 0.14,
      groundDampness: 0.65,
      heightFog: fog,
    });
    applyRealismShaderPatch(this.materials.parisWallStone, {
      macroScale: 0.08,
      macroStrength: 0.1,
      heightFog: fog,
    });
    applyRealismShaderPatch(this.materials.parisSlateRoof, {
      macroScale: 0.1,
      macroStrength: 0.09,
      heightFog: fog,
    });
    applyRealismShaderPatch(this.terrain.groundMaterial, {
      macroScale: 0.065,
      macroStrength: 0.16,
      heightFog: fog,
    });
    applyRealismShaderPatch(this.terrain.roadMaterial, {
      macroScale: 0.11,
      macroStrength: 0.14,
      wetRuts: 0.78,
      heightFog: fog,
    });

    // Apply valley height-fog seamlessly to remaining foliage, travelers & distant structures
    applyHeightFogToObjectTree(this.terrain.group, fog);
    applyHeightFogToObjectTree(this.surroundings.group, fog);
  }

  private applyExternalTextureBundle(bundle: ExternalTextureBundle): void {
    this.externalPbr = bundle;

    // 1. Dressed limestone blocks (podium, pillars, steps, portal details + cutaway clone)
    applyExternalPbrToMaterial(this.materials.ashlarStone, bundle.limestone, {
      normalScale: 0.95,
      aoIntensity: 0.72,
    });
    applyExternalPbrToMaterial(this.monument.cutawayBlockMaterial, bundle.limestone, {
      normalScale: 0.95,
      aoIntensity: 0.72,
    });
    applyExternalPbrToMaterial(this.materials.podiumCutawayStone, bundle.limestone, {
      normalScale: 0.9,
      aoIntensity: 0.7,
    });
    applyExternalPbrToMaterial(this.materials.courtyardStone, bundle.limestone, {
      normalScale: 0.85,
      aoIntensity: 0.68,
      color: 0xc8c3b8,
    });
    applyExternalPbrToMaterial(this.materials.crossStone, bundle.limestone, {
      normalScale: 0.85,
      aoIntensity: 0.65,
      color: 0xd8d3c8,
    });

    // 2. Weathered rough-hewn oak beams, knee braces, ladders & gate doors
    applyExternalPbrToMaterial(this.materials.agedOak, bundle.wood, {
      normalScale: 1.15,
      aoIntensity: 0.75,
      color: 0x91806d,
    });
    applyExternalPbrToMaterial(this.materials.gateOak, bundle.wood, {
      normalScale: 1.1,
      aoIntensity: 0.72,
      color: 0x7d6d5c,
    });

    // 3. Forged & rusted wrought iron (chains, hooks, cellar grate, door straps)
    applyExternalPbrToMaterial(this.materials.wroughtIron, bundle.iron, {
      normalScale: 1.0,
      aoIntensity: 0.7,
      color: 0x6b645c,
      metalness: 0.72,
    });

    // 4. Natural limestone outcrops / boulders
    applyExternalPbrToMaterial(this.materials.rockStone, bundle.limestone, {
      normalScale: 0.8,
      aoIntensity: 0.55,
      color: 0xdfdbcf,
    });

    // 3. Hilltop ground (scanned dry grass/soil layer, tinted by vertex-colour masks)
    const groundMat = this.terrain.groundMaterial;
    groundMat.map = bundle.ground.map;
    groundMat.normalMap = bundle.ground.normalMap;
    groundMat.normalScale.set(0.85, 0.85);
    groundMat.roughnessMap = bundle.ground.armMap;
    groundMat.aoMap = bundle.ground.armMap;
    groundMat.aoMapIntensity = 0.55;
    groundMat.bumpMap = null;
    groundMat.needsUpdate = true;

    // 4. Dedicated dirt road ribbon
    const roadMat = this.terrain.roadMaterial;
    roadMat.map = bundle.road.map;
    roadMat.normalMap = bundle.road.normalMap;
    roadMat.normalScale.set(0.95, 0.95);
    roadMat.roughnessMap = bundle.road.armMap;
    roadMat.aoMap = bundle.road.armMap;
    roadMat.aoMapIntensity = 0.6;
    roadMat.color.setHex(0xc9bca7);
    roadMat.needsUpdate = true;
  }

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
  };

  private handleContextRestored = (): void => {
    if (!this.disposed) {
      this.tick();
    }
  };

  private handleVisibilityChange = (): void => {
    if (this.disposed) return;
    if (document.hidden) {
      this.paused = true;
      cancelAnimationFrame(this.frameId);
      window.clearTimeout(this.frameId);
    } else if (this.paused) {
      this.paused = false;
      this.clock.getDelta(); // discard elapsed time while hidden
      this.tick();
    }
  };

  private handleResize = (): void => {
    if (this.disposed || !this.renderer || !this.camera) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.viewportWidth = width;
    this.viewportHeight = height;
    this.hasLastCam = false;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.postFx?.setSize(width, height);
  };

  public setCameraPreset(presetId: CameraPresetId): void {
    const preset = CAMERA_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    this.flyTo(preset.position, preset.target, preset.fov ?? 44);
  }

  public flyTo(
    position: [number, number, number],
    target: [number, number, number],
    fov = 44,
  ): void {
    this.targetCamPos.set(position[0], position[1], position[2]);
    this.targetLookAt.set(target[0], target[1], target[2]);
    this.targetFov = fov;
    this.isTransitioning = true;
  }

  public setAtmosphere(id: AtmosphereId): void {
    if (this.atmosphereId === id) return;
    this.atmosphereId = id;
    if (this.renderer && this.scene && !this.disposed) {
      this.renderer.shadowMap.needsUpdate = true;
      const nextEnv = buildSkyEnvironmentMap(this.renderer, ATMOSPHERE_PRESETS[id]);
      this.envRT?.dispose();
      this.envRT = nextEnv;
      this.scene.environment = nextEnv.texture;
    }
  }

  public setWindStrength(value: number): void {
    this.windStrength = THREE.MathUtils.clamp(value, 0, 1);
  }

  public setCutaway(enabled: boolean): void {
    this.cutawayEnabled = enabled;
  }

  public setAutoOrbit(enabled: boolean): void {
    this.autoOrbit = enabled;
    if (enabled) {
      this.isTransitioning = false;
    }
  }

  public setShowHotspots(visible: boolean): void {
    this.showHotspots = visible;
  }

  public setShowBirds(visible: boolean): void {
    this.showBirds = visible;
    this.surroundings?.setBirdsVisible(visible);
  }

  public setShowFigures(visible: boolean): void {
    this.showFigures = visible;
    this.monument?.setFiguresVisible(visible);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateLighting(delta: number): void {
    const atmo = ATMOSPHERE_PRESETS[this.atmosphereId];
    const alpha = 1 - Math.exp(-3.2 * delta);

    _sunColorTarget.set(atmo.sunColor);
    _hemiSkyTarget.set(atmo.hemiSky);
    _hemiGroundTarget.set(atmo.hemiGround);
    _rimColorTarget.set(atmo.rimColor);
    _fogColorTarget.set(atmo.fogColor);
    _sunPosTarget.set(...atmo.sunPosition);

    this.sunLight.color.lerp(_sunColorTarget, alpha);
    this.sunLight.intensity = THREE.MathUtils.lerp(this.sunLight.intensity, atmo.sunIntensity, alpha);
    this.sunLight.position.lerp(_sunPosTarget, alpha);

    this.hemiLight.color.lerp(_hemiSkyTarget, alpha);
    this.hemiLight.groundColor.lerp(_hemiGroundTarget, alpha);
    this.hemiLight.intensity = THREE.MathUtils.lerp(this.hemiLight.intensity, atmo.hemiIntensity, alpha);

    this.rimLight.color.lerp(_rimColorTarget, alpha);
    this.rimLight.intensity = THREE.MathUtils.lerp(this.rimLight.intensity, atmo.rimIntensity, alpha);

    this.fog.color.lerp(_fogColorTarget, alpha);
    // Remove heavy fog during clear daytime presets; keep atmospheric haze for fog/dusk/night
    const targetFogDensity =
      atmo.id === 'fog' ? atmo.fogDensity * 0.85 : atmo.id === 'night' || atmo.id === 'dusk' ? atmo.fogDensity * 0.45 : atmo.fogDensity * 0.12;
    this.fog.density = THREE.MathUtils.lerp(this.fog.density, targetFogDensity, alpha);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.fog.color);
    }

    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(
      this.renderer.toneMappingExposure,
      atmo.exposure,
      alpha,
    );

    const targetValleyFog =
      atmo.id === 'fog' ? 0.048 : atmo.id === 'night' ? 0.022 : atmo.id === 'dusk' ? 0.014 : 0.0;
    this.realismUniforms.uHeightFogDensity.value = THREE.MathUtils.lerp(
      this.realismUniforms.uHeightFogDensity.value,
      targetValleyFog,
      alpha,
    );
    this.realismUniforms.uSunDir.value.copy(this.sunLight.position).normalize();
    const targetWetness =
      atmo.id === 'fog' ? 0.88 : atmo.id === 'overcast' ? 0.65 : atmo.id === 'dusk' ? 0.32 : 0.25;
    this.realismUniforms.uWetness.value = THREE.MathUtils.lerp(
      this.realismUniforms.uWetness.value,
      targetWetness,
      alpha,
    );

    this.surroundings.updateAtmosphere(atmo, delta);
  }

  private updateSunShafts(atmo: AtmospherePreset): SunShaftsState {
    const state = this.sunShaftsState;
    this.camera.updateMatrixWorld();
    _shaftSunDir.copy(this.sunLight.position).normalize();
    this.camera.getWorldDirection(_shaftCamForward);
    const facing = _shaftCamForward.dot(_shaftSunDir);

    let intensity = 0;
    if (facing > 0.02 && _shaftSunDir.y > 0.015) {
      _shaftSunProjected
        .copy(this.camera.position)
        .addScaledVector(_shaftSunDir, 120)
        .project(this.camera);
      const edge = Math.max(Math.abs(_shaftSunProjected.x), Math.abs(_shaftSunProjected.y));
      const edgeFade = 1 - THREE.MathUtils.smoothstep(edge, 0.9, 1.55);
      const facingFade = THREE.MathUtils.smoothstep(facing, 0.02, 0.35);
      intensity = atmo.godRayIntensity * edgeFade * facingFade;
      state.sunX = _shaftSunProjected.x * 0.5 + 0.5;
      state.sunY = _shaftSunProjected.y * 0.5 + 0.5;
    }

    state.intensity = intensity;
    state.threshold = atmo.godRayThreshold;
    return state;
  }

  private projectHotspots(): void {
    if (!this.showHotspots || !this.callbacks.onHotspotsProjected) return;

    // Skip DOM writes when camera has not moved since last frame (zero string allocations)
    const p = this.camera.position;
    const q = this.camera.quaternion;
    const fov = this.camera.fov;
    if (
      this.hasLastCam &&
      Math.abs(p.x - this.lastCamX) < 1e-3 &&
      Math.abs(p.y - this.lastCamY) < 1e-3 &&
      Math.abs(p.z - this.lastCamZ) < 1e-3 &&
      Math.abs(q.x - this.lastCamQx) < 1e-4 &&
      Math.abs(q.y - this.lastCamQy) < 1e-4 &&
      Math.abs(q.z - this.lastCamQz) < 1e-4 &&
      Math.abs(q.w - this.lastCamQw) < 1e-4 &&
      Math.abs(fov - this.lastCamFov) < 1e-2
    ) {
      return;
    }
    this.hasLastCam = true;
    this.lastCamX = p.x;
    this.lastCamY = p.y;
    this.lastCamZ = p.z;
    this.lastCamQx = q.x;
    this.lastCamQy = q.y;
    this.lastCamQz = q.z;
    this.lastCamQw = q.w;
    this.lastCamFov = fov;

    const width = this.viewportWidth;
    const height = this.viewportHeight;

    for (let i = 0; i < this.hotspotVectors.length; i++) {
      _projVec.copy(this.hotspotVectors[i]).project(this.camera);
      const inFront = _projVec.z >= -1 && _projVec.z <= 1;
      const sx = (_projVec.x * 0.5 + 0.5) * width;
      const sy = (-_projVec.y * 0.5 + 0.5) * height;
      const inBounds = sx > 24 && sx < width - 24 && sy > 60 && sy < height - 96;

      this.projectedBuffer[i].x = sx;
      this.projectedBuffer[i].y = sy;
      this.projectedBuffer[i].visible = inFront && inBounds;
    }

    this.callbacks.onHotspotsProjected(this.projectedBuffer);
  }

  private tick = (): void => {
    if (this.disposed || this.paused) return;

    const rawDelta = this.clock.getDelta();
    const delta = Math.min(rawDelta, 0.1);
    this.elapsed += delta;

    // 1. Smooth scripted camera flight with exponential damping
    if (this.isTransitioning) {
      const k = 4.6;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.targetCamPos.x, k, delta);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.targetCamPos.y, k, delta);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.targetCamPos.z, k, delta);

      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.targetLookAt.x, k, delta);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.targetLookAt.y, k, delta);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.targetLookAt.z, k, delta);

      if (Math.abs(this.camera.fov - this.targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, this.targetFov, k, delta);
        this.camera.updateProjectionMatrix();
      }

      const posDist = this.camera.position.distanceTo(this.targetCamPos);
      const tgtDist = this.controls.target.distanceTo(this.targetLookAt);
      if (posDist < 0.08 && tgtDist < 0.08) {
        this.isTransitioning = false;
      }
    } else if (this.autoOrbit && !this.isSoftwareGl) {
      // Gentle panoramic orbital drift around the monument
      const orbitAngle = delta * 0.12;
      const offsetX = this.camera.position.x - this.controls.target.x;
      const offsetZ = this.camera.position.z - this.controls.target.z;
      const cos = Math.cos(orbitAngle);
      const sin = Math.sin(orbitAngle);
      this.camera.position.x = this.controls.target.x + offsetX * cos - offsetZ * sin;
      this.camera.position.z = this.controls.target.z + offsetX * sin + offsetZ * cos;
    }

    this.controls.update();

    // Prevent camera from dipping beneath the hilltop terrain
    const minGroundY = groundHeightAt(this.camera.position.x, this.camera.position.z) + 1.25;
    if (this.camera.position.y < minGroundY) {
      this.camera.position.y = minGroundY;
    }

    // 2. Update lighting, sky, monument animations & soaring ravens
    this.updateLighting(delta);
    const currentAtmo = ATMOSPHERE_PRESETS[this.atmosphereId];
    this.monument.update(
      this.elapsed,
      delta,
      this.windStrength,
      this.cutawayEnabled ? 1 : 0,
      currentAtmo.torchIntensity,
    );
    this.surroundings.update(this.elapsed, delta, this.windStrength);
    this.atmoEffects?.update(
      this.elapsed,
      this.windStrength,
      currentAtmo.torchIntensity,
      this.fog.color,
      this.fog.density,
    );

    // 3. Render & project 3D architectural hotspots
    this.frameCounter = (this.frameCounter + 1) & 3;
    if (this.frameCounter === 0 && this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (this.postFx) {
      const bloomStrength =
        currentAtmo.torchIntensity > 0 ? 0.22 : currentAtmo.id === 'dusk' ? 0.16 : 0.11;
      this.postFx.update(this.elapsed, bloomStrength, this.updateSunShafts(currentAtmo));
      this.postFx.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.projectHotspots();

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.resizeObserver?.disconnect();

    if (this.renderer) {
      const canvas = this.renderer.domElement;
      canvas.removeEventListener('webglcontextlost', this.handleContextLost);
      canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
      if (canvas.parentElement === this.container) {
        this.container.removeChild(canvas);
      }
      this.renderer.dispose();
    }

    this.controls?.dispose();
    this.monument?.dispose();
    this.terrain?.dispose();
    this.surroundings?.dispose();
    this.atmoEffects?.dispose();
    this.atmoEffects = null;
    this.materials?.dispose();
    disposeExternalPBRTextures(this.externalPbr);
    this.externalPbr = null;
    this.postFx?.dispose();
    this.postFx = null;
    this.envRT?.dispose();
  }
}
