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
import { GpuTimer } from './gpuTimer';
import { PerfOverlay } from './perfStats';
import { applyWindSway, windUniforms } from './windSway';
import { buildAtmosphereEffects, type AtmosphereEffectsResult } from './atmosphereEffects';

/**
 * Desktop quality tiers, from richest (0) to cheapest (4). The governor steps down while the
 * frame time stays above budget and back up when there is plenty of headroom.
 */
interface QualityTier {
  dpr: number;
  msaa: number;
  dof: boolean;
  gtao: boolean;
  shafts: boolean;
  bloom: boolean;
  /** SMAA anti-aliasing pass (the HDR buffers themselves are no longer multisampled). */
  smaa: boolean;
  /** Stone weathering shader detail (see SharedRealismUniforms.uDetail). */
  detail: number;
}
const QUALITY_TIERS: QualityTier[] = [
  { dpr: 1.5, msaa: 0, smaa: true, dof: true, gtao: true, shafts: true, bloom: true, detail: 1 },
  { dpr: 1.25, msaa: 0, smaa: true, dof: false, gtao: true, shafts: true, bloom: true, detail: 1 },
  { dpr: 1.0, msaa: 0, smaa: true, dof: false, gtao: true, shafts: true, bloom: true, detail: 0.5 },
  { dpr: 1.0, msaa: 0, smaa: true, dof: false, gtao: false, shafts: false, bloom: true, detail: 0.5 },
  { dpr: 0.8, msaa: 0, smaa: false, dof: false, gtao: false, shafts: false, bloom: false, detail: 0 },
];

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

/** Monument-local point -> world point, for a monument group turned 180° about Y. */
function turnedToWorld(v: THREE.Vector3): THREE.Vector3 {
  return new THREE.Vector3(-v.x, v.y, -v.z);
}

export interface SceneCallbacks {
  onHotspotsProjected?: (points: ProjectedHotspot[]) => void;
  onWebglUnavailable?: () => void;
  onManualCameraControl?: () => void;
  onLoadProgress?: (progress: LoadProgress) => void;
  /** A perched raven calls at this world position (spatial audio). */
  onRavenCaw?: (x: number, y: number, z: number) => void;
  /** A lightning strike happened: play thunder after `delaySec` (louder = closer). */
  onThunder?: (delaySec: number, loudness: number) => void;
  /** Camera pose for the spatial audio listener (called every few frames). */
  onListenerUpdate?: (px: number, py: number, pz: number, fx: number, fy: number, fz: number) => void;
  /** The author's easter-egg monk was tapped / clicked (camera is already flying to his face). */
  onEasterEgg?: () => void;
  /** The scene switched the (auto-enabled) cutaway on/off because the camera came close to / left the vault. */
  onCutawayAuto?: (enabled: boolean) => void;
  /** Free view was left from inside the scene (e.g. a preset flight started). */
  onFreeViewExit?: () => void;
}

const FV_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyR', 'KeyF', 'ShiftLeft', 'ShiftRight',
]);

/** Free view limits (scene units ≈ metres). Keep in sync with the user-facing text in i18n `freeView`. */
export const FREE_VIEW_LIMITS = {
  eyeHeight: 1.7, // minimum height above the terrain
  maxY: 55, // ceiling
  maxRadius: 88, // horizontal distance from the monument axis
  maxPitch: 1.35, // ≈ 77° up/down
  walkSpeed: 4.5,
  sprintFactor: 3,
  keepOut: [
    // [minX, maxX, minZ, maxZ, topY]: podium + pillars, and the entrance stair with its parapets
    [-8.4, 8.4, -7.4, 7.4, 15.8],
    [-2.6, 2.6, -10.4, -7.0, 5.6],
  ] as const,
};

/** Cutaway that was switched on by a preset/hotspot turns itself off beyond this camera distance… */
const CUTAWAY_AUTO_OFF_DIST = 25;
/** …and back on when the camera returns inside this one (hysteresis avoids flicker). */
const CUTAWAY_AUTO_ON_DIST = 18;

/**
 * Khronos PBR Neutral keeps scanned albedo colours faithful (ACES shifts hues and crushes
 * saturation in highlights). `?tm=aces|agx|neutral` overrides it for A/B comparisons.
 */
function pickToneMapping(): THREE.ToneMapping {
  const override =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tm') : null;
  if (override === 'aces') return THREE.ACESFilmicToneMapping;
  if (override === 'agx') return THREE.AgXToneMapping;
  return THREE.NeutralToneMapping;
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
const _sunGlowTarget = new THREE.Color();
const _grassLight = new THREE.Color();
const _listenerFwd = new THREE.Vector3();
const _blendA = new THREE.Color();
const _blendB = new THREE.Color();

const BLEND_COLOR_KEYS = [
  'skyZenith', 'skyHorizon', 'cloudDark', 'cloudLight', 'fogColor', 'sunColor',
  'hemiSky', 'hemiGround', 'rimColor', 'sunGlowColor',
] as const;
const BLEND_NUMBER_KEYS = [
  'fogDensity', 'sunIntensity', 'hemiIntensity', 'rimIntensity', 'exposure', 'torchIntensity',
  'sunGlowStrength', 'godRayIntensity', 'godRayThreshold', 'rainIntensity', 'cloudShadow', 'lightning',
] as const;
/** Time of day 0..1 runs: night -> dawn -> day -> dusk -> night (dawn reuses the dusk look). */
const TIME_ANCHORS: AtmosphereId[] = ['night', 'dusk', 'overcast', 'dusk', 'night'];
const BASE_ENV_INTENSITY = 0.58;
const _sunPosTarget = new THREE.Vector3();
const _fvDir = new THREE.Vector3();
const _fvWish = new THREE.Vector3();
const _shaftSunDir = new THREE.Vector3();
const _shaftCamForward = new THREE.Vector3();
const _shaftSunProjected = new THREE.Vector3();

function detectSoftwareRenderer(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    // A working context already exists, so assume hardware rendering
    return false;
  }
}

export class MontfauconSceneController {
  private container: HTMLElement;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private controls!: OrbitControls;
  private isSoftwareGl = false;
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
  // Tap-to-focus on the easter-egg monk (works for mouse and touch)
  private readonly tapRaycaster = new THREE.Raycaster();
  private readonly tapNdc = new THREE.Vector2();
  private tapDown: { x: number; y: number; t: number } | null = null;
  private readonly handleTapDown = (e: PointerEvent): void => {
    this.tapDown = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
  };
  private readonly handleTapUp = (e: PointerEvent): void => {
    const down = this.tapDown;
    this.tapDown = null;
    const egg = this.surroundings?.easterEgg;
    if (!down || !egg || !e.isPrimary) return;
    // A tap, not a drag or long press
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10 || performance.now() - down.t > 450) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.tapNdc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.tapRaycaster.setFromCamera(this.tapNdc, this.camera);
    if (this.tapRaycaster.intersectObject(egg.hit, false).length === 0) return;
    egg.ensureFace();
    this.flyTo(egg.focus.position, egg.focus.target, egg.focus.fov);
    this.callbacks.onEasterEgg?.();
  };

  // ---- Free view input -------------------------------------------------------------------------
  private readonly handleFvDown = (e: PointerEvent): void => {
    if (!this.freeView) return;
    this.fvPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      // pointer already gone
    }
  };
  private readonly handleFvMove = (e: PointerEvent): void => {
    if (!this.freeView) return;
    const prev = this.fvPointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    if (this.fvPointers.size === 1) {
      // One pointer: look around
      const k = e.pointerType === 'touch' ? 0.0042 : 0.0034;
      this.fvYaw -= dx * k;
      this.fvPitch = THREE.MathUtils.clamp(this.fvPitch - dy * k, -FREE_VIEW_LIMITS.maxPitch, FREE_VIEW_LIMITS.maxPitch);
    } else if (this.fvPointers.size === 2) {
      // Two fingers: drag = strafe / rise, pinch = forward / back
      const other = [...this.fvPointers.entries()].find(([id]) => id !== e.pointerId)?.[1];
      if (other) {
        const before = Math.hypot(prev.x - other.x, prev.y - other.y);
        const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        const right = Math.cos(this.fvYaw);
        const rightZ = -Math.sin(this.fvYaw);
        const fwdX = -Math.sin(this.fvYaw);
        const fwdZ = -Math.cos(this.fvYaw);
        // each finger contributes half of the drag so the pair moves at finger speed
        this.fvImpulse.x += (-dx * 0.5 * right + (after - before) * 0.5 * fwdX) * 0.05;
        this.fvImpulse.z += (-dx * 0.5 * rightZ + (after - before) * 0.5 * fwdZ) * 0.05;
        this.fvImpulse.y += dy * 0.5 * 0.04;
      }
    }
    this.fvPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  private readonly handleFvUp = (e: PointerEvent): void => {
    this.fvPointers.delete(e.pointerId);
  };
  private readonly handleFvWheel = (e: WheelEvent): void => {
    if (!this.freeView) return;
    e.preventDefault();
    const amount = -THREE.MathUtils.clamp(e.deltaY, -120, 120) * 0.02;
    this.fvImpulse.x += -Math.sin(this.fvYaw) * amount;
    this.fvImpulse.z += -Math.cos(this.fvYaw) * amount;
  };
  private readonly handleFvKeyDown = (e: KeyboardEvent): void => {
    if (!this.freeView) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (FV_KEYS.has(e.code)) {
      this.fvKeys.add(e.code);
      e.preventDefault();
    }
  };
  private readonly handleFvKeyUp = (e: KeyboardEvent): void => {
    this.fvKeys.delete(e.code);
  };
  private readonly handleFvBlur = (): void => {
    this.fvKeys.clear();
    this.fvPointers.clear();
  };
  private atmoEffects: AtmosphereEffectsResult | null = null;
  // Sky PMREM maps are cached per atmosphere preset so weather switches never rebuild on click
  private envCache = new Map<AtmosphereId, THREE.WebGLRenderTarget>();
  private envPrebuildHandle = 0;
  private envPrebuildIsIdle = false;
  private externalPbr: ExternalTextureBundle | null = null;
  private realismUniforms: SharedRealismUniforms = createSharedRealismUniforms();
  private postFx: PostProcessingRig | null = null;
  private perf: PerfOverlay | null = null;
  private benchSink: number[] | null = null;
  /** GPU milliseconds per frame, collected during benchmark runs (EXT_disjoint_timer_query). */
  private gpuSink: number[] | null = null;
  private gpuTimer: GpuTimer | null = null;
  private benchRunning = false;
  private listenerTick = 0;
  // Continuous time of day (null = a discrete weather preset is active)
  private timeOfDay: number | null = null;
  private blended: AtmospherePreset = {
    ...ATMOSPHERE_PRESETS.overcast,
    sunPosition: [...ATMOSPHERE_PRESETS.overcast.sunPosition],
  };
  // Lightning state
  private lightningTimer = 5;
  private flash = 0;
  private flashAge = -1;
  private exposureBoost = 1;
  // Rain soaks the stone gradually and it dries slowly afterwards (0 dry .. 1 soaked)
  private rainWet = -1;
  // Eye adaptation: slow luminance reference vs. the live reading
  private adaptSlow = 0;
  private adaptExposure = 1;
  private adaptApplied = 1;
  private adaptPending = false;
  /** Hitch probe (key J): per-frame samples and the causes flagged during the current frame. */
  private hitchSink: { delta: number; js: number; readback: boolean; shadow: boolean }[] | null = null;
  private probeReadback = false;
  private probeShadow = false;
  private probeNoAdapt = false;
  private adaptTarget = 1;
  private adaptWarmUntil = 0;
  private adaptFrame = 0;
  private adaptLastAt = 0;
  private bolt: THREE.LineSegments | null = null;
  // Quality governor state
  private qualityTier = 0;
  private qualityAuto = true;
  private qualityAcc = 0;
  private qualityFrames = 0;
  private qualityIgnoreWindows = 3; // skip start-up shader compilation
  private qualityNoUpgradeUntil = 0;
  private qualitySlowFrames = 0;
  // Oak & iron materials whose clearcoat tracks rain wetness (wet sheen)
  private wetSheenMats: THREE.MeshPhysicalMaterial[] = [];
  private sunShaftsState: SunShaftsState = {
    intensity: 0,
    sunX: 0.5,
    sunY: 0.75,
    threshold: 0.45,
  };

  private frameId = 0;
  private viewportWidth = 1;
  private viewportHeight = 1;
  // Reactive shadow updates: re-render the shadow map only when the sun moves or casters change
  private shadowDirty = false;
  private shadowInitialized = false;
  private lastShadowSunX = 0;
  private lastShadowSunY = 0;
  private lastShadowSunZ = 0;
  private cutawayShadowTime = 0;
  // Pointer orbit/zoom & scripted flights temporarily skip GTAO + sun shafts
  private pointerInteracting = false;
  private interactionTimer = 0;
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
  private timer = new THREE.Timer();
  private elapsed = 0;

  // Dynamic simulation parameters
  private atmosphereId: AtmosphereId = 'overcast';
  private windStrength = 0.55;
  private cutawayEnabled = false;
  private cutawayAuto = false; // current cutaway state came from a preset/hotspot, not from the toggle button
  private cutawayAutoOff = false; // …and was switched off by moving away; comes back when the camera returns
  private cutawayCheckTick = 0;
  // Free view (first-person style camera with constraints; OrbitControls is disabled meanwhile)
  private freeView = false;
  private fvYaw = 0;
  private fvPitch = 0;
  private readonly fvKeys = new Set<string>();
  private readonly fvPointers = new Map<number, { x: number; y: number }>();
  private readonly fvVel = new THREE.Vector3();
  private readonly fvImpulse = new THREE.Vector3();
  private readonly fvEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private autoOrbit = false;
  private showHotspots = true;
  private showBirds = true;
  private showFigures = true;
  private torchesActive = false;

  // Smooth camera transition targets
  private isTransitioning = false;
  private targetCamPos = new THREE.Vector3();
  private targetLookAt = new THREE.Vector3();
  private targetFov = 44;
  private baseFov = 44;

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
    this.isMobileDevice =
      typeof window !== 'undefined' &&
      (window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768);

    void this.init().catch((err) => {
      console.error('[Montfaucon] Scene initialisation failed', err);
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
      // Desktop renders through the composer's 4x MSAA target, so context MSAA is redundant;
      // mobile (no post-processing) keeps hardware antialiasing.
      antialias: this.isMobileDevice,
      powerPreference: 'high-performance',
    });
    // Probe the real context instead of spinning up (and losing) a throwaway WebGL2 context
    this.isSoftwareGl = detectSoftwareRenderer(this.renderer);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = pickToneMapping();
    this.renderer.toneMappingExposure = ATMOSPHERE_PRESETS.overcast.exposure;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, this.isMobileDevice ? 1.25 : 1.5),
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    // r187 unified filter: 5-sample Vogel-disk PCF with hardware bilinear compare
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Throttle shadow map re-renders; the loop marks the map dirty only on sun/caster changes
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;

    // Kick off 2K PBR texture downloads immediately so network I/O overlaps with CPU geometry build
    const pbrTotal = 27;
    const pbrPromise = loadExternalPBRTextures(this.renderer, { lowRes: this.isMobileDevice });

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    this.container.appendChild(canvas);
    this.perf = new PerfOverlay(this.container, this.renderer);
    this.gpuTimer = new GpuTimer(this.renderer.getContext());
    this.gpuTimer.onSample = (ms) => this.gpuSink?.push(ms);
    this.perf.setGpuTimer(this.gpuTimer);
    if (import.meta.env.DEV) (window as unknown as { __mf?: unknown }).__mf = this;

    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);
    canvas.addEventListener('pointerdown', this.handleTapDown);
    canvas.addEventListener('pointerup', this.handleTapUp);
    canvas.addEventListener('pointerdown', this.handleFvDown);
    canvas.addEventListener('pointermove', this.handleFvMove);
    canvas.addEventListener('pointerup', this.handleFvUp);
    canvas.addEventListener('pointercancel', this.handleFvUp);
    canvas.addEventListener('wheel', this.handleFvWheel, { passive: false });
    window.addEventListener('keydown', this.handleFvKeyDown);
    window.addEventListener('keyup', this.handleFvKeyUp);
    window.addEventListener('blur', this.handleFvBlur);

    // Scene & horizon-matched fog
    this.scene = new THREE.Scene();
    const initialAtmo = ATMOSPHERE_PRESETS[this.atmosphereId];
    this.scene.background = new THREE.Color(initialAtmo.fogColor);
    this.fog = new THREE.FogExp2(initialAtmo.fogColor, initialAtmo.fogDensity);
    this.scene.fog = this.fog;

    // Outdoor sky-driven PMREM environment map (cached per preset) for authentic IBL reflections
    this.scene.environment = this.getSkyEnvironment(this.atmosphereId).texture;
    this.scene.environmentIntensity = BASE_ENV_INTENSITY;

    // Camera positioned at iconic 3/4 Montfaucon panorama angle
    const startPreset = CAMERA_PRESETS[0];
    this.camera = new THREE.PerspectiveCamera(startPreset.fov ?? 44, width / height, 0.35, 480);
    this.camera.position.set(...startPreset.position);
    this.baseFov = startPreset.fov ?? 44;
    this.camera.fov = this.effectiveFov(this.baseFov);
    this.targetFov = this.camera.fov;
    this.camera.updateProjectionMatrix();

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
    // Several presets (Panorama, Engraving, Road) deliberately sit below their look-at point to look
    // up at the gibbet; a 0.495π limit silently lifted those cameras by 5–9 m. The ground clamp in
    // tick() still keeps the camera above the terrain.
    this.controls.maxPolarAngle = Math.PI * 0.62;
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
      // Skip GTAO & sun shafts while dragging; restored after the controls settle
      this.pointerInteracting = true;
      window.clearTimeout(this.interactionTimer);
    });

    this.controls.addEventListener('end', () => {
      this.scheduleInteractionRestore();
    });

    // Damping keeps the camera moving after release; keep quality low until controls go quiet
    this.controls.addEventListener('change', () => {
      if (this.pointerInteracting) {
        this.scheduleInteractionRestore();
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
    // 2048² on desktop (~2 cm/texel), 1024² on mobile GPUs; PCF softening hides the difference
    const shadowSize = this.isMobileDevice ? 1024 : 2048;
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
    // Tighter PCF kernel keeps thin chain/ring/hook shadows crisp at ~2 cm/texel
    this.sunLight.shadow.radius = 1.35;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(initialAtmo.rimColor, initialAtmo.rimIntensity);
    this.rimLight.position.set(-38, 22, 34);
    this.scene.add(this.rimLight);

    // Build modular 3D world in non-blocking stages so the loader updates smoothly
    this.emitProgress('materials', 16);
    await yieldFrame();
    if (this.disposed) return;
    this.materials = createMaterialLibrary(this.renderer, this.isMobileDevice);

    this.emitProgress('terrain', 28);
    await yieldFrame();
    if (this.disposed) return;
    this.terrain = buildHilltopTerrain(this.renderer, this.materials);
    this.scene.add(this.terrain.group);

    this.emitProgress('monument', 40);
    await yieldFrame();
    if (this.disposed) return;
    this.monument = buildMontfauconMonument(this.materials);
    // The monument is modelled with the stair on +Z; Viollet-le-Duc's plate 2 (road, cross, camera) shows its plain
    // faces towards the viewer, so the whole building is turned 180° about Y. Everything the monument reports in its
    // own local frame (lights, chains, raven perches) is therefore mirrored (x, z) -> (-x, -z) for world use.
    this.monument.group.rotation.y = Math.PI;
    this.monument.setFiguresVisible(this.showFigures);
    // Daytime presets have torchIntensity 0: keep torch PointLights out of the light loop
    this.torchesActive = initialAtmo.torchIntensity > 0.05;
    this.monument.setTorchesActive(this.torchesActive);
    this.scene.add(this.monument.group);

    this.emitProgress('surroundings', 50);
    await yieldFrame();
    if (this.disposed) return;
    this.surroundings = buildSurroundings(
      this.materials,
      this.monument.perchPoints.map(turnedToWorld),
      initialAtmo,
      // Perched raven GLB swaps in asynchronously and casts shadows — refresh the map once
      () => {
        this.shadowDirty = true;
      },
      (x, y, z) => this.callbacks.onRavenCaw?.(x, y, z),
    );
    this.surroundings.setBirdsVisible(this.showBirds);
    this.scene.add(this.surroundings.group);

    // GPU-driven instanced grass, wind dust particles & torch embers/glow (mobile-budgeted)
    const torchPositions = this.monument.torchLights.map((l) => turnedToWorld(l.position));
    const dripPositions = this.monument.swayingChains.map((c) => turnedToWorld(c.pivot.position));
    // The flame quad is anchored at its base: start a little below the old cone's centre
    const flamePositions = this.monument.torchFlames.map((f) => turnedToWorld(f.position).add(new THREE.Vector3(0, -0.12, 0)));
    this.atmoEffects = buildAtmosphereEffects(torchPositions, this.isMobileDevice, dripPositions, flamePositions);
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

    // Give fast-resolving PBR textures a brief grace window so the pre-warm compile below
    // already includes the final map defines and no material recompiles at runtime.
    const earlyBundle = await Promise.race([
      pbrPromise,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 150)),
    ]);

    // Late-arriving sets (slow network or texture failure) upgrade non-blocking with an
    // async shader warm-up (KHR_parallel_shader_compile) instead of a sync recompile hitch.
    void pbrPromise.then((bundle) => {
      if (this.disposed) {
        disposeExternalPBRTextures(bundle);
        return;
      }
      if (!bundle || bundle === earlyBundle) return;
      this.applyExternalTextureBundle(bundle);
      this.shadowDirty = true;
      void this.renderer.compileAsync(this.scene, this.camera).catch(() => {});
    });

    if (this.disposed) {
      disposeExternalPBRTextures(earlyBundle);
      return;
    }
    if (earlyBundle) {
      this.applyExternalTextureBundle(earlyBundle);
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
    this.timer.connect(document); // Page Visibility aware: no huge delta after a tab switch
    this.tick();
    this.emitProgress('ready', 100, pbrTotal, pbrTotal);

    // Build remaining sky PMREM presets in idle slices so weather switches are instant
    this.scheduleEnvironmentPrebuild();
  }

  private getSkyEnvironment(id: AtmosphereId): THREE.WebGLRenderTarget {
    let env = this.envCache.get(id);
    if (!env) {
      env = buildSkyEnvironmentMap(this.renderer, ATMOSPHERE_PRESETS[id]);
      this.envCache.set(id, env);
    }
    return env;
  }

  private scheduleEnvironmentPrebuild(): void {
    const pending = (Object.keys(ATMOSPHERE_PRESETS) as AtmosphereId[]).filter(
      (id) => !this.envCache.has(id),
    );
    if (pending.length === 0) return;

    const buildNext = (): void => {
      this.envPrebuildHandle = 0;
      if (this.disposed) return;
      const id = pending.shift();
      if (!id) return;
      if (!this.envCache.has(id)) {
        this.envCache.set(id, buildSkyEnvironmentMap(this.renderer, ATMOSPHERE_PRESETS[id]));
      }
      if (pending.length > 0) {
        this.queueEnvironmentPrebuild(buildNext);
      }
    };

    this.queueEnvironmentPrebuild(buildNext);
  }

  private queueEnvironmentPrebuild(cb: () => void): void {
    if (typeof window.requestIdleCallback === 'function') {
      this.envPrebuildIsIdle = true;
      this.envPrebuildHandle = window.requestIdleCallback(cb, { timeout: 2000 });
    } else {
      this.envPrebuildIsIdle = false;
      this.envPrebuildHandle = window.setTimeout(cb, 250);
    }
  }

  private applyRealismShaders(): void {
    const fog = this.realismUniforms;
    const stoneOpts = {
      macroScale: 0.16,
      macroStrength: 0.15,
      groundDampness: 0.85,
      rainStreaks: 0.72,
      detailGrain: 0.24,
      edgeWear: 0.88,
      architecturalGrime: 0.9,
      parallaxDepth: this.isMobileDevice ? 0 : 0.032,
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
    this.wetSheenMats = [
      this.materials.agedOak,
      this.materials.gateOak,
      this.materials.wroughtIron,
    ].filter((m): m is THREE.MeshPhysicalMaterial => m instanceof THREE.MeshPhysicalMaterial);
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
      macroScale: 0.075,
      macroStrength: 0.16,
      groundDampness: 0.42,
      rainStreaks: 0.45,
      heightFog: fog,
    });
    applyRealismShaderPatch(this.materials.parisRampartStone, {
      macroScale: 0.065,
      macroStrength: 0.16,
      groundDampness: 0.5,
      rainStreaks: 0.5,
      heightFog: fog,
    });
    applyRealismShaderPatch(this.materials.parisClayRoof, {
      macroScale: 0.09,
      macroStrength: 0.15,
      heightFog: fog,
    });
    applyRealismShaderPatch(this.materials.parisSlateRoof, {
      macroScale: 0.09,
      macroStrength: 0.14,
      heightFog: fog,
    });
    applyRealismShaderPatch(this.terrain.groundMaterial, {
      macroScale: 0.065,
      macroStrength: 0.16,
      wetRuts: 0.5,
      cloudShadows: true,
      heightFog: fog,
    });
    applyRealismShaderPatch(this.terrain.roadMaterial, {
      macroScale: 0.11,
      macroStrength: 0.14,
      wetRuts: 0.78,
      cloudShadows: true,
      heightFog: fog,
    });

    // Apply valley height-fog seamlessly to remaining foliage, travelers & distant structures
    applyHeightFogToObjectTree(this.terrain.group, fog);
    applyHeightFogToObjectTree(this.surroundings.group, fog);

    // GPU wind sway for tree limbs and foliage (after the fog patch so cache keys stay unique)
    this.terrain.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      if (mesh.material === this.materials.treeBark) applyWindSway(mesh.material, 'bark');
      else if ((mesh as THREE.InstancedMesh).isInstancedMesh && mesh.material.userData.windLeaf) {
        applyWindSway(mesh.material, 'leaf');
      }
    });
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

    // 5. Distant medieval Paris: weathered plaster walls & grey slate roofs
    applyExternalPbrToMaterial(this.materials.parisWallStone, bundle.parisWall, {
      normalScale: 0.9,
      aoIntensity: 0.6,
      color: 0xd9d2c3,
    });
    applyExternalPbrToMaterial(this.materials.parisSlateRoof, bundle.parisRoof, {
      normalScale: 1.0,
      aoIntensity: 0.6,
      color: 0xb4bac4,
      metalness: 0.06,
    });

    applyExternalPbrToMaterial(this.materials.parisRampartStone, bundle.parisRampart, {
      normalScale: 0.9,
      aoIntensity: 0.6,
      color: 0xcfc6b4,
    });
    applyExternalPbrToMaterial(this.materials.parisClayRoof, bundle.parisClay, {
      normalScale: 1.0,
      aoIntensity: 0.6,
      color: 0xe0b8a0,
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

    // Release procedural maps that are no longer referenced by any material in the scene
    this.pruneReplacedProceduralTextures();
  }

  /**
   * Frees CPU-generated procedural textures that were replaced by scanned PBR sets, so
   * their GPU memory is not held alongside the external maps. Textures still referenced by
   * any material (including shared normal maps) are kept.
   */
  private pruneReplacedProceduralTextures(): void {
    const used = new Set<THREE.Texture>();
    const collect = (material: THREE.Material): void => {
      const props = material as unknown as Record<string, unknown>;
      for (const key in props) {
        const value = props[key];
        if (value instanceof THREE.Texture) {
          used.add(value);
        }
      }
    };

    this.scene.traverse((obj) => {
      const material = (obj as THREE.Mesh).material;
      if (Array.isArray(material)) {
        material.forEach(collect);
      } else if (material) {
        collect(material);
      }
    });

    this.materials.pruneUnusedTextures(used);
    this.terrain.pruneUnusedTextures(used);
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
      this.timer.reset(); // discard elapsed time while hidden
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
    // Portrait screens keep a usable horizontal field of view instead of cropping the gibbet
    this.targetFov = this.effectiveFov(this.baseFov);
    if (!this.isTransitioning) this.camera.fov = this.targetFov;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.postFx?.setSize(width, height);
  };

  /**
   * Automated frame-time benchmark: every camera preset in the overcast preset, then the
   * remaining weather presets from the panorama view. ~4 s per row. Prints a table to the
   * console and into the overlay; restores camera and weather afterwards.
   */
  public async runBenchmark(): Promise<string> {
    if (this.benchRunning || !this.camera || !this.perf) return '';
    this.benchRunning = true;
    const savedPos = this.camera.position.clone();
    const savedTarget = this.controls.target.clone();
    const savedFov = this.camera.fov;
    const savedAtmo = this.atmosphereId;
    const wasAutoOrbit = this.autoOrbit;
    this.autoOrbit = false;
    if (!this.perf.isEnabled) this.perf.toggle();

    const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
    const rows: string[] = [];
    const capSamples: [number, number, number][] = [];
    const sample = async (label: string, warmupMs: number): Promise<void> => {
      this.perf?.showReport(`benchmark… ${label}`, 120000);
      await wait(warmupMs);
      this.benchSink = [];
      this.gpuSink = [];
      await wait(3000);
      const frames = this.benchSink ?? [];
      const gpuFrames = this.gpuSink ?? [];
      this.benchSink = null;
      this.gpuSink = null;
      if (frames.length === 0) {
        rows.push(`${label.padEnd(22)} no frames (tab hidden?)`);
        return;
      }
      const sorted = [...frames].sort((a, b) => a - b);
      const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
      const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
      const info = this.renderer.info.render;
      const gpu = median(gpuFrames);
      const gpuText = Number.isNaN(gpu) ? '' : `  gpu ${gpu.toFixed(1)} ms (~${(1000 / gpu).toFixed(0)} fps)`;
      rows.push(
        `${label.padEnd(22)} ${(1000 / avg).toFixed(0).padStart(3)} fps  avg ${avg.toFixed(1)} ms  p95 ${p95.toFixed(1)} ms${gpuText}  calls ${info.calls}  tris ${(info.triangles / 1000).toFixed(0)}k`,
      );
      capSamples.push([avg, p95, gpu]);
    };
    const snapTo = (preset: (typeof CAMERA_PRESETS)[number]): void => {
      this.isTransitioning = false;
      this.camera.position.set(...preset.position);
      this.controls.target.set(...preset.target);
      this.camera.fov = preset.fov ?? 44;
      this.camera.updateProjectionMatrix();
      this.controls.update();
      this.hasLastCam = false;
    };

    try {
      this.setAtmosphere('overcast');
      for (const preset of CAMERA_PRESETS) {
        snapTo(preset);
        await sample(preset.shortLabel, 1500);
      }
      snapTo(CAMERA_PRESETS[0]);
      for (const id of ['dusk', 'fog', 'night'] as AtmosphereId[]) {
        this.setAtmosphere(id);
        // The sun glides toward the new preset for several seconds and re-renders shadows each
        // frame meanwhile, so wait it out to measure the settled state
        await sample(`Панорама / ${id}`, 7000);
      }
    } finally {
      this.camera.position.copy(savedPos);
      this.controls.target.copy(savedTarget);
      this.camera.fov = savedFov;
      this.camera.updateProjectionMatrix();
      this.controls.update();
      this.setAtmosphere(savedAtmo);
      this.autoOrbit = wasAutoOrbit;
      this.benchRunning = false;
    }

    let meshCount = 0;
    let instancedCount = 0;
    let shadowCasters = 0;
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh && !(o as THREE.Points).isPoints && !(o as THREE.Line).isLine) return;
      meshCount++;
      if ((m as THREE.InstancedMesh).isInstancedMesh) instancedCount++;
      if (m.castShadow) shadowCasters++;
    });
    const header = `scene objects ${meshCount} (instanced ${instancedCount}, shadow casters ${shadowCasters})\nGPU/renderer: ${this.isSoftwareGl ? 'SOFTWARE (numbers not representative)' : 'hardware'}  ${this.viewportWidth}x${this.viewportHeight}  dpr ${this.renderer.getPixelRatio()}  post-fx ${this.postFx ? 'on' : 'off'}  quality tier ${this.qualityTier}${this.qualityAuto ? ' (auto, paused during run)' : ''}`;
    const report = [header, this.gpuTimerNote(), frameCapWarning(capSamples), ...rows].filter(Boolean).join('\n');
    console.info(`[Montfaucon] benchmark\n${report}`);
    this.perf.showReport(report);
    return report;
  }

  /**
   * GPU cost breakdown at the current camera and quality tier: re-measures the frame time with one
   * feature disabled at a time. Press G; takes ~40 s. Larger "saved" values = bigger savings.
   */
  public async runCostBreakdown(): Promise<string> {
    if (this.benchRunning || !this.postFx || !this.perf) return '';
    this.benchRunning = true; // also pauses the quality governor
    const tier = this.qualityTier;
    const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
    const measure = async (label: string, apply: () => void, warmup = 2600): Promise<[string, number, number, boolean]> => {
      this.applyQualityTier(tier); // back to the baseline of this tier
      apply();
      this.perf?.showReport(`cost breakdown… ${label}`, 120000);
      await wait(warmup);
      this.benchSink = [];
      this.gpuSink = [];
      await wait(3000);
      const frames = this.benchSink ?? [];
      const gpuFrames = this.gpuSink ?? [];
      this.benchSink = null;
      this.gpuSink = null;
      // Median, not mean: one shader-compile / reallocation hitch must not skew a variant.
      // Prefer GPU time: frame time is flat at the refresh cap when the browser limits rAF.
      const gpu = median(gpuFrames);
      return [label, Number.isNaN(gpu) ? median(frames) : gpu, median(frames), !Number.isNaN(gpu)];
    };
    const fx = this.postFx;
    const rows: [string, number, number, boolean][] = [];
    try {
      rows.push(await measure('baseline', () => {}, 5000));
      rows.push(await measure('no depth of field', () => fx.setFeatures({ dof: false })));
      rows.push(await measure('no GTAO (+DoF)', () => fx.setFeatures({ gtao: false })));
      rows.push(await measure('no sun shafts', () => fx.setFeatures({ shafts: false })));
      rows.push(await measure('no bloom', () => fx.setFeatures({ bloom: false })));
      rows.push(await measure('SMAA off', () => fx.setFeatures({ smaa: false })));
      rows.push(await measure('old: MSAA x4, no SMAA', () => {
        fx.setFeatures({ smaa: false });
        fx.setMsaa(4);
      }));
      rows.push(await measure('stone detail 0', () => (this.realismUniforms.uDetail.value = 0)));
      rows.push(
        await measure('render scale x0.7', () => {
          const dpr = this.renderer.getPixelRatio() * 0.7;
          this.renderer.setPixelRatio(dpr);
          this.renderer.setSize(this.viewportWidth, this.viewportHeight);
          fx.setPixelRatio(dpr, this.viewportWidth, this.viewportHeight);
        }),
      );
      rows.push(await measure('baseline (again)', () => {}));
    } finally {
      this.applyQualityTier(tier);
      this.benchRunning = false;
    }
    const base = rows[0][1];
    const usingGpu = rows[0][3];
    const lines = rows.map(([label, ms]) => {
      if (Number.isNaN(ms)) return `${label.padEnd(20)} no frames (tab hidden?)`;
      const saved = label.startsWith('baseline') ? '' : `  saved ${(base - ms).toFixed(1)} ms (${(((base - ms) / base) * 100).toFixed(0)}%)`;
      return `${label.padEnd(20)} ${ms.toFixed(1).padStart(5)} ms ${(1000 / ms).toFixed(0).padStart(3)} fps${saved}`;
    });
    const header = `cost breakdown, tier ${tier}, ${this.viewportWidth}x${this.viewportHeight}  [${usingGpu ? 'GPU time per frame' : 'frame time (no GPU timer in this browser)'}]`;
    const report = [header, ...lines].join('\n');
    console.info(`[Montfaucon] ${report}`);
    this.perf.showReport(report);
    return report;
  }

  /**
   * Hitch probe (key J): records ~8 s of frames twice (normal, then with the eye-adaptation readback off) and
   * reports how often a frame takes > 2.5x the median (and > 50 ms), whether those frames line up with the
   * luminance readback or a shadow-map redraw, and whether the time went into the JS tick (CPU / blocked
   * submit) or outside it (waiting for the GPU / display).
   */
  public async runHitchProbe(): Promise<string> {
    if (this.benchRunning || !this.perf) return '';
    this.benchRunning = true; // pauses the quality governor
    if (!this.perf.isEnabled) this.perf.toggle();
    const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
    const lines: string[] = [`hitch probe, tier ${this.qualityTier}, ${this.viewportWidth}x${this.viewportHeight}`];
    const phase = async (label: string, noAdapt: boolean): Promise<void> => {
      this.probeNoAdapt = noAdapt;
      this.perf?.showReport(`hitch probe… ${label}`, 120000);
      await wait(1500);
      this.hitchSink = [];
      await wait(8000);
      const frames = this.hitchSink ?? [];
      this.hitchSink = null;
      if (frames.length < 10) {
        lines.push(`${label}: no frames (tab hidden?)`);
        return;
      }
      const sorted = frames.map((f) => f.delta).sort((a, b) => a - b);
      const med = sorted[Math.floor(sorted.length / 2)];
      const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
      const avg = sorted.reduce((a, b) => a + b, 0) / sorted.length;
      const hitchIdx: number[] = [];
      frames.forEach((f, i) => {
        if (f.delta > med * 2.5 && f.delta > 50) hitchIdx.push(i);
      });
      const near = (i: number, key: 'readback' | 'shadow'): boolean =>
        [i - 2, i - 1, i].some((j) => j >= 0 && frames[j][key]);
      const share = (n: number): string => (hitchIdx.length ? `${Math.round((100 * n) / hitchIdx.length)}%` : '-');
      const gaps = hitchIdx.slice(1).map((v, k) => v - hitchIdx[k]).sort((a, b) => a - b);
      const gap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : NaN;
      const jsHeavy = hitchIdx.filter((i) => frames[i].js > 0.6 * frames[i].delta).length;
      lines.push(
        `${label}: ${frames.length} frames  med ${med.toFixed(1)}  avg ${avg.toFixed(1)}  p95 ${p95.toFixed(1)}  max ${sorted[sorted.length - 1].toFixed(0)} ms`,
        `   hitches ${hitchIdx.length}  every ~${Number.isNaN(gap) ? '-' : gap} frames  | at readback ${share(hitchIdx.filter((i) => near(i, 'readback')).length)}  at shadow redraw ${share(hitchIdx.filter((i) => near(i, 'shadow')).length)}  inside JS tick ${share(jsHeavy)}`,
      );
    };
    try {
      await phase('normal', false);
      await phase('eye-adaptation readback off', true);
    } finally {
      this.probeNoAdapt = false;
      this.hitchSink = null;
      this.benchRunning = false;
    }
    const report = lines.join('\n');
    console.info(`[Montfaucon] ${report}`);
    this.perf.showReport(report);
    return report;
  }

  private gpuTimerNote(): string {
    return this.gpuTimer?.available
      ? ''
      : 'GPU timer unavailable in this browser (use Chrome/Edge): only frame time is shown';
  }

  /** World positions of the hanging chains/ropes, used as spatial audio sources. */
  public getChainPositions(): { x: number; y: number; z: number }[] {
    return this.monument ? this.monument.swayingChains.map((c) => turnedToWorld(c.pivot.position)) : [];
  }

  /** Applies a quality tier: render resolution, MSAA and the optional post effects. */
  private applyQualityTier(tier: number): void {
    if (!this.postFx || !this.renderer) return;
    const t = QUALITY_TIERS[Math.max(0, Math.min(QUALITY_TIERS.length - 1, tier))];
    this.qualityTier = QUALITY_TIERS.indexOf(t);
    const dpr = Math.min(window.devicePixelRatio, t.dpr);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.viewportWidth, this.viewportHeight);
    this.postFx.setPixelRatio(dpr, this.viewportWidth, this.viewportHeight);
    this.postFx.setMsaa(t.msaa);
    this.postFx.setFeatures({ dof: t.dof, gtao: t.gtao, shafts: t.shafts, bloom: t.bloom, smaa: t.smaa });
    this.realismUniforms.uDetail.value = t.detail;
    this.hasLastCam = false;
    this.shadowDirty = true;
    this.qualityFrames = 0;
    this.qualityAcc = 0;
    this.qualityIgnoreWindows = 1; // first window after a change includes reallocation hitches
    this.perf?.setExtra(`quality ${this.qualityAuto ? 'auto' : 'fixed'} tier ${this.qualityTier}/${QUALITY_TIERS.length - 1} (dpr ${dpr})`);
  }

  /**
   * Adaptive quality: averages frame time over ~45-frame windows and drops a tier when the
   * average is above ~21 ms (below ~48 fps), or climbs back when it is comfortably under 10.5 ms.
   */
  private governQuality(rawDelta: number): void {
    if (!this.postFx || !this.qualityAuto || this.benchRunning || document.hidden) return;
    if (this.pointerInteracting || this.isTransitioning) {
      this.qualityFrames = 0;
      this.qualityAcc = 0;
      return;
    }
    // Frames of half a second or more mean the device cannot keep up at all: after three in a
    // row step down at once (ignored during start-up shader compilation and for tab-switch gaps).
    if (rawDelta > 0.5) {
      this.qualityFrames = 0;
      this.qualityAcc = 0;
      if (rawDelta < 8 && this.elapsed > 8 && ++this.qualitySlowFrames >= 3 && this.qualityTier < QUALITY_TIERS.length - 1) {
        console.info(`[Montfaucon] quality ${this.qualityTier} -> ${this.qualityTier + 1} (slow frames)`);
        this.qualityNoUpgradeUntil = performance.now() + 60000;
        this.qualitySlowFrames = 0;
        this.applyQualityTier(this.qualityTier + 1);
      }
      return;
    }
    this.qualitySlowFrames = 0;
    this.qualityAcc += rawDelta;
    if (++this.qualityFrames < 45) return;
    const avgMs = (this.qualityAcc / this.qualityFrames) * 1000;
    this.qualityAcc = 0;
    this.qualityFrames = 0;
    if (this.qualityIgnoreWindows > 0) {
      this.qualityIgnoreWindows--;
      return;
    }
    const now = performance.now();
    if (avgMs > 21 && this.qualityTier < QUALITY_TIERS.length - 1) {
      console.info(`[Montfaucon] quality ${this.qualityTier} -> ${this.qualityTier + 1} (avg ${avgMs.toFixed(1)} ms)`);
      this.qualityNoUpgradeUntil = now + 45000;
      this.applyQualityTier(this.qualityTier + 1);
    } else if (avgMs < 10.5 && this.qualityTier > 0 && now > this.qualityNoUpgradeUntil) {
      console.info(`[Montfaucon] quality ${this.qualityTier} -> ${this.qualityTier - 1} (avg ${avgMs.toFixed(1)} ms)`);
      this.qualityNoUpgradeUntil = now + 20000;
      this.applyQualityTier(this.qualityTier - 1);
    }
  }

  /** Cycles auto -> high -> medium -> low; returns the label of the new mode. */
  public cycleQuality(): string {
    if (!this.postFx) return 'n/a';
    let label: string;
    if (this.qualityAuto) {
      this.qualityAuto = false;
      this.applyQualityTier(0);
      label = 'high (tier 0)';
    } else if (this.qualityTier === 0) {
      this.applyQualityTier(2);
      label = 'medium (tier 2)';
    } else if (this.qualityTier === 2) {
      this.applyQualityTier(4);
      label = 'low (tier 4)';
    } else {
      this.qualityAuto = true;
      this.applyQualityTier(this.qualityTier);
      label = 'auto';
    }
    this.perf?.setExtra(`quality ${label}`);
    return label;
  }

  public togglePerfOverlay(): boolean {
    return this.perf?.toggle() ?? false;
  }

  /** Vertical FOV that keeps at least ~55° horizontally; unchanged on landscape screens. */
  private effectiveFov(base: number): number {
    const aspect = this.camera ? this.camera.aspect : 16 / 9;
    const needed = (2 * Math.atan(0.52 / Math.max(0.3, aspect)) * 180) / Math.PI;
    return Math.min(78, Math.max(base, needed));
  }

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
    if (this.freeView) {
      this.setFreeView(false);
      this.callbacks.onFreeViewExit?.();
    }
    this.targetCamPos.set(position[0], position[1], position[2]);
    this.targetLookAt.set(target[0], target[1], target[2]);
    this.baseFov = fov;
    this.targetFov = this.effectiveFov(fov);
    this.isTransitioning = true;
  }

  /** Picks one of the discrete weather presets (leaves the continuous time-of-day mode). */
  public setAtmosphere(id: AtmosphereId): void {
    this.timeOfDay = null;
    this.setAtmosphereId(id);
  }

  /** Continuous time of day, 0..1: night, dawn, day, dusk, night. Blends the neighbouring looks. */
  public setTimeOfDay(t: number): void {
    this.timeOfDay = THREE.MathUtils.clamp(t, 0, 1);
    const x = this.timeOfDay * (TIME_ANCHORS.length - 1);
    const seg = Math.min(TIME_ANCHORS.length - 2, Math.floor(x));
    const f = x - seg;
    const a = ATMOSPHERE_PRESETS[TIME_ANCHORS[seg]];
    const b = ATMOSPHERE_PRESETS[TIME_ANCHORS[seg + 1]];
    const out = this.blended as unknown as Record<string, unknown>;
    for (const k of BLEND_COLOR_KEYS) {
      _blendA.set(a[k]);
      _blendB.set(b[k]);
      out[k] = `#${_blendA.lerp(_blendB, f).getHexString()}`;
    }
    for (const k of BLEND_NUMBER_KEYS) out[k] = a[k] + (b[k] - a[k]) * f;
    for (let i = 0; i < 3; i++) this.blended.sunPosition[i] = a.sunPosition[i] + (b.sunPosition[i] - a.sunPosition[i]) * f;
    const nearest = f < 0.5 ? a.id : b.id;
    this.blended.id = nearest;
    this.setAtmosphereId(nearest);
  }

  private currentPreset(): AtmospherePreset {
    return this.timeOfDay === null ? ATMOSPHERE_PRESETS[this.atmosphereId] : this.blended;
  }

  private setAtmosphereId(id: AtmosphereId): void {
    if (this.atmosphereId === id) return;
    this.atmosphereId = id;
    this.adaptSlow = 0; // a new preset is a new baseline, not something to adapt away
    if (this.renderer && this.scene && !this.disposed) {
      this.shadowDirty = true;
      this.applyTorchLightVisibility();
      this.scene.environment = this.getSkyEnvironment(id).texture;
    }
  }

  /**
   * Eye adaptation: the average scene luminance is read back a few times a second. A slow
   * reference (~25 s, reset whenever the weather preset changes) is compared with the live value, and exposure eases toward sqrt(ref/live)
   * (clamped 0.85..1.2) with a ~1.4 s time constant, so cutting from a bright view into the dark
   * vault first brightens the image, then everything settles back to the preset's own exposure.
   */
  private updateEyeAdaptation(delta: number): void {
    if (!this.probeNoAdapt && this.postFx && !this.adaptPending && (this.adaptFrame++ & 7) === 0 && this.flash < 0.05 && !document.hidden) {
      this.adaptPending = true;
      this.probeReadback = true;
      void this.postFx
        .measureLuminance()
        .then((live) => {
          const l = THREE.MathUtils.clamp(live, 0.003, 4);
          const now = performance.now();
          const dt = Math.min(2, (now - this.adaptLastAt) / 1000);
          this.adaptLastAt = now;
          if (this.adaptSlow === 0) this.adaptWarmUntil = now + 20000;
          // Quick reference while warming up and while the time-of-day slider is moving the whole look
          const tau = this.timeOfDay !== null || now < this.adaptWarmUntil ? 3 : 25;
          this.adaptSlow = this.adaptSlow === 0 ? l : this.adaptSlow + (l - this.adaptSlow) * (1 - Math.exp(-dt / tau));
          this.adaptTarget = THREE.MathUtils.clamp(Math.sqrt(this.adaptSlow / l), 0.85, 1.2);
        })
        .catch(() => {})
        .finally(() => {
          this.adaptPending = false;
        });
    }
    this.adaptExposure += (this.adaptTarget - this.adaptExposure) * (1 - Math.exp(-delta / 1.4));
    // Apply as a divided-out multiplier on top of the preset exposure lerp (never compounds)
    this.renderer.toneMappingExposure *= this.adaptExposure / this.adaptApplied;
    this.adaptApplied = this.adaptExposure;
  }

  /** Thunderstorm lightning: random strikes with a jagged bolt, a sky flash and delayed thunder. */
  private updateLightning(delta: number, atmo: AtmospherePreset): void {
    if (atmo.lightning > 0.05) {
      this.lightningTimer -= delta;
      if (this.lightningTimer <= 0) {
        this.triggerLightning();
        this.lightningTimer = (5 + Math.random() * 11) / atmo.lightning;
      }
    }
    if (this.flashAge >= 0) {
      this.flashAge += delta;
      const t = this.flashAge;
      const bump = (t0: number, w: number) => Math.exp(-(((t - t0) / w) ** 2));
      // Double strike with a fading afterglow
      this.flash = Math.max(bump(0.05, 0.03), bump(0.19, 0.045) * 0.8, bump(0.33, 0.09) * 0.35);
      if (t > 0.85) {
        this.flashAge = -1;
        this.flash = 0;
        if (this.bolt) this.bolt.visible = false;
      }
    }
    this.scene.environmentIntensity = BASE_ENV_INTENSITY + this.flash * 2.6;
    // Exposure kick on top of the IBL burst; divide out last frame's kick so it never compounds
    const boost = 1 + this.flash * 0.45;
    this.renderer.toneMappingExposure *= boost / this.exposureBoost;
    this.exposureBoost = boost;
    this.surroundings?.setFlash(this.flash);
    if (this.bolt?.visible) {
      (this.bolt.material as THREE.LineBasicMaterial).opacity = Math.min(1, this.flash * 1.3);
    }
  }

  private triggerLightning(): void {
    this.flashAge = 0;
    const MAX_SEGS = 24 * 3;
    if (!this.bolt) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_SEGS * 2 * 3), 3));
      const mat = new THREE.LineBasicMaterial({
        color: 0xdce8ff,
        transparent: true,
        opacity: 0,
        fog: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.bolt = new THREE.LineSegments(geo, mat);
      this.bolt.frustumCulled = false;
      this.scene.add(this.bolt);
    }
    const pos = this.bolt.geometry.getAttribute('position') as THREE.BufferAttribute;
    const az = Math.random() * Math.PI * 2;
    const dist = 80 + Math.random() * 55;
    const cx = Math.cos(az) * dist;
    const cz = Math.sin(az) * dist;
    let n = 0;
    const seg = (ax: number, ay: number, az2: number, bx: number, by: number, bz: number) => {
      // Three slightly offset copies make the 1 px line read as a thicker, glowing bolt
      for (const o of [0, 0.35, -0.35]) {
        if (n >= MAX_SEGS) return;
        pos.setXYZ(n * 2, ax + o, ay, az2);
        pos.setXYZ(n * 2 + 1, bx + o, by, bz);
        n++;
      }
    };
    let px = cx;
    let py = 85;
    let pz = cz;
    const steps = 12;
    let branchFrom: [number, number, number] | null = null;
    for (let i = 1; i <= steps; i++) {
      const spread = 5.5 * (1 - i / (steps + 2));
      const nx = px + (Math.random() - 0.5) * spread * 2;
      const nz = pz + (Math.random() - 0.5) * spread * 2;
      const ny = 85 - (i / steps) * 92;
      seg(px, py, pz, nx, ny, nz);
      if (i === 5) branchFrom = [nx, ny, nz];
      px = nx;
      py = ny;
      pz = nz;
    }
    if (branchFrom) {
      let bx = branchFrom[0];
      let by = branchFrom[1];
      let bz = branchFrom[2];
      const dir = Math.random() > 0.5 ? 1 : -1;
      for (let i = 0; i < 4; i++) {
        const nx = bx + dir * (2 + Math.random() * 4);
        const nz = bz + (Math.random() - 0.5) * 4;
        const ny = by - 6 - Math.random() * 4;
        seg(bx, by, bz, nx, ny, nz);
        bx = nx;
        by = ny;
        bz = nz;
      }
    }
    pos.needsUpdate = true;
    this.bolt.geometry.setDrawRange(0, n * 2);
    this.bolt.visible = true;
    // Thunder arrives later the farther the strike (stylised: 0.5 .. 3.7 s)
    const far = Math.random();
    this.callbacks.onThunder?.(0.5 + far * 3.2, 0.95 - far * 0.45);
  }

  private applyTorchLightVisibility(): void {
    if (!this.monument || !this.scene) return;
    const active = this.currentPreset().torchIntensity > 0.05;
    if (active === this.torchesActive) return;
    this.torchesActive = active;
    this.monument.setTorchesActive(active);
    // Point-light count is part of three.js's program cache key: warm the new shader
    // variants asynchronously (KHR_parallel_shader_compile) instead of stalling a frame.
    if (!this.isSoftwareGl) {
      void this.renderer.compileAsync(this.scene, this.camera).catch(() => {});
    }
  }

  public setWindStrength(value: number): void {
    this.windStrength = THREE.MathUtils.clamp(value, 0, 1);
  }

  /** First-person style camera. Limits are listed in FREE_VIEW_LIMITS (ground, ceiling, radius, monument keep-out). */
  public setFreeView(enabled: boolean): void {
    if (enabled === this.freeView) return;
    this.freeView = enabled;
    this.fvKeys.clear();
    this.fvPointers.clear();
    this.fvVel.set(0, 0, 0);
    this.fvImpulse.set(0, 0, 0);
    if (enabled) {
      this.isTransitioning = false;
      if (this.autoOrbit) {
        this.autoOrbit = false;
        this.callbacks.onManualCameraControl?.();
      }
      this.controls.enabled = false;
      this.fvEuler.setFromQuaternion(this.camera.quaternion, 'YXZ');
      this.fvYaw = this.fvEuler.y;
      this.fvPitch = THREE.MathUtils.clamp(this.fvEuler.x, -FREE_VIEW_LIMITS.maxPitch, FREE_VIEW_LIMITS.maxPitch);
      this.constrainFreeView(this.camera.position);
    } else {
      // Hand over to the orbit controls: orbit around a point 14 m ahead of where we stand
      this.camera.getWorldDirection(_fvDir);
      this.controls.target.copy(this.camera.position).addScaledVector(_fvDir, 14);
      this.controls.enabled = true;
      this.controls.update();
    }
  }

  private updateFreeView(delta: number): void {
    const keys = this.fvKeys;
    const fwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const strafe = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const rise = (keys.has('KeyR') ? 1 : 0) - (keys.has('KeyF') ? 1 : 0);
    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') ? FREE_VIEW_LIMITS.sprintFactor : 1;
    const speed = FREE_VIEW_LIMITS.walkSpeed * sprint;

    const sy = Math.sin(this.fvYaw);
    const cy = Math.cos(this.fvYaw);
    _fvWish.set(-sy * fwd + cy * strafe, rise, -cy * fwd - sy * strafe);
    if (_fvWish.lengthSq() > 1) _fvWish.normalize();
    _fvWish.multiplyScalar(speed);

    // Smooth acceleration
    this.fvVel.lerp(_fvWish, 1 - Math.exp(-9 * delta));
    this.camera.position.addScaledVector(this.fvVel, delta);
    // Touch / wheel impulses are distances, spent over a few frames
    if (this.fvImpulse.lengthSq() > 1e-6) {
      const take = 1 - Math.exp(-14 * delta);
      this.camera.position.addScaledVector(this.fvImpulse, take);
      this.fvImpulse.multiplyScalar(1 - take);
    }

    this.constrainFreeView(this.camera.position);
    this.fvEuler.set(this.fvPitch, this.fvYaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this.fvEuler);
  }

  /** Applies the free view limits to a position in place. */
  private constrainFreeView(p: THREE.Vector3): void {
    const L = FREE_VIEW_LIMITS;
    const r = Math.hypot(p.x, p.z);
    if (r > L.maxRadius) {
      p.x *= L.maxRadius / r;
      p.z *= L.maxRadius / r;
    }
    // Keep out of the building (push to the nearest face) unless flying above it
    for (const [x0, x1, z0, z1, top] of L.keepOut) {
      if (p.y < top && p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1) {
        const dl = p.x - x0;
        const dr = x1 - p.x;
        const dn = p.z - z0;
        const df = z1 - p.z;
        const m = Math.min(dl, dr, dn, df);
        if (m === dl) p.x = x0;
        else if (m === dr) p.x = x1;
        else if (m === dn) p.z = z0;
        else p.z = z1;
      }
    }
    p.y = THREE.MathUtils.clamp(p.y, groundHeightAt(p.x, p.z) + L.eyeHeight, L.maxY);
  }

  /** A cutaway chosen by a preset/hotspot follows the camera: off when far from the vault, back on when near. */
  private updateAutoCutaway(): void {
    // Not while a scripted flight is under way: a preset that opens the vault starts far away from it
    if (!this.cutawayAuto || this.isTransitioning || (this.cutawayCheckTick++ & 7) !== 0) return;
    const p = this.camera.position;
    const dist = Math.hypot(p.x, p.y - 2.5, p.z);
    if (this.cutawayEnabled && dist > CUTAWAY_AUTO_OFF_DIST) {
      this.cutawayAutoOff = true;
      this.callbacks.onCutawayAuto?.(false);
    } else if (!this.cutawayEnabled && this.cutawayAutoOff && dist < CUTAWAY_AUTO_ON_DIST) {
      this.cutawayAutoOff = false;
      this.callbacks.onCutawayAuto?.(true);
    }
  }

  /** `auto`: the state was chosen by a preset/hotspot, so the scene may revert it as the camera moves away. */
  public setCutaway(enabled: boolean, auto = false): void {
    this.cutawayAuto = auto;
    if (!auto) this.cutawayAutoOff = false;
    if (this.cutawayEnabled === enabled) return;
    this.cutawayEnabled = enabled;
    this.monument?.setVaultLightActive(enabled);
    if (this.renderer && this.scene && !this.isSoftwareGl) {
      void this.renderer.compileAsync(this.scene, this.camera).catch(() => {});
    }
    // The cutaway wall animates for ~1.5 s; keep refreshing shadows while it slides
    this.cutawayShadowTime = 1.5;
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
    this.shadowDirty = true;
  }

  public setShowFigures(visible: boolean): void {
    this.showFigures = visible;
    this.monument?.setFiguresVisible(visible);
    this.shadowDirty = true;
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
    const atmo = this.currentPreset();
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
      atmo.id === 'fog'
        ? atmo.fogDensity * 0.85
        : atmo.id === 'storm'
          ? atmo.fogDensity * 0.7
          : atmo.id === 'night' || atmo.id === 'dusk'
            ? atmo.fogDensity * 0.45
            : atmo.fogDensity * 0.12;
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
      atmo.id === 'fog' ? 0.048 : atmo.id === 'storm' ? 0.03 : atmo.id === 'night' ? 0.022 : atmo.id === 'dusk' ? 0.014 : 0.0;
    this.realismUniforms.uHeightFogDensity.value = THREE.MathUtils.lerp(
      this.realismUniforms.uHeightFogDensity.value,
      targetValleyFog,
      alpha,
    );
    this.realismUniforms.uSunDir.value.copy(this.sunLight.position).normalize();
    // Sun in-scattering tint for distant fog + drifting cloud shadows on the terrain
    this.realismUniforms.uTime.value = this.elapsed;
    _sunGlowTarget.set(atmo.sunGlowColor);
    this.realismUniforms.uSunFogColor.value.lerp(_sunGlowTarget, alpha);
    this.realismUniforms.uSunFogStrength.value = THREE.MathUtils.lerp(
      this.realismUniforms.uSunFogStrength.value,
      0.15 + atmo.sunGlowStrength * 0.9,
      alpha,
    );
    this.realismUniforms.uCloudShadow.value = THREE.MathUtils.lerp(
      this.realismUniforms.uCloudShadow.value,
      atmo.cloudShadow,
      alpha,
    );
    // Wetness accumulates while it rains (~25 s to soak) and dries slowly (~110 s) afterwards
    const rain = atmo.rainIntensity;
    if (this.rainWet < 0) this.rainWet = rain > 0.3 ? 1 : 0;
    this.rainWet = THREE.MathUtils.clamp(
      this.rainWet + (rain * delta) / 25 - ((1 - Math.min(1, rain * 2)) * delta) / 110,
      0,
      1,
    );
    const dry =
      atmo.id === 'fog' ? 0.55 : atmo.id === 'overcast' ? 0.5 : atmo.id === 'storm' ? 0.4 : atmo.id === 'dusk' ? 0.3 : 0.25;
    const targetWetness = dry + (1 - dry) * this.rainWet;
    this.realismUniforms.uWetness.value = THREE.MathUtils.lerp(
      this.realismUniforms.uWetness.value,
      targetWetness,
      alpha,
    );
    // Wet sheen on oak & iron follows the weather (kept > 0 so shaders never recompile)
    const sheen = 0.02 + this.realismUniforms.uWetness.value * 0.34;
    for (let i = 0; i < this.wetSheenMats.length; i++) {
      this.wetSheenMats[i].clearcoat = sheen;
    }

    this.surroundings.updateAtmosphere(atmo, delta);
  }

  private computeGrassLight(): THREE.Color {
    const sun = this.sunLight;
    const hemi = this.hemiLight;
    const k = sun.intensity * 0.15;
    const h = hemi.intensity * 0.4;
    _grassLight.setRGB(
      Math.min(1.25, hemi.color.r * h + sun.color.r * k),
      Math.min(1.25, hemi.color.g * h + sun.color.g * k),
      Math.min(1.25, hemi.color.b * h + sun.color.b * k),
    );
    return _grassLight;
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

  private scheduleInteractionRestore(): void {
    window.clearTimeout(this.interactionTimer);
    this.interactionTimer = window.setTimeout(() => {
      this.pointerInteracting = false;
    }, 180);
  }

  /** Re-renders the shadow map only when the sun actually moved or casters changed. */
  private updateShadowMap(delta: number): void {
    if (!this.renderer.shadowMap.enabled) return;

    if (this.cutawayShadowTime > 0) {
      this.cutawayShadowTime = Math.max(0, this.cutawayShadowTime - delta);
      this.shadowDirty = true;
    }

    const sun = this.sunLight.position;
    const sunMoved =
      !this.shadowInitialized ||
      Math.abs(sun.x - this.lastShadowSunX) > 1e-3 ||
      Math.abs(sun.y - this.lastShadowSunY) > 1e-3 ||
      Math.abs(sun.z - this.lastShadowSunZ) > 1e-3;

    if (sunMoved || this.shadowDirty) {
      this.renderer.shadowMap.needsUpdate = true;
      this.probeShadow = true;
      this.shadowInitialized = true;
      this.lastShadowSunX = sun.x;
      this.lastShadowSunY = sun.y;
      this.lastShadowSunZ = sun.z;
      this.shadowDirty = false;
    }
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
    const jsStart = performance.now();

    this.timer.update();
    const rawDelta = this.timer.getDelta();
    const delta = Math.min(rawDelta, 0.1);
    this.benchSink?.push(rawDelta * 1000);
    this.governQuality(rawDelta);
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

    if (this.freeView) this.updateFreeView(delta);
    else this.controls.update();
    this.updateAutoCutaway();

    // Prevent camera from dipping beneath the hilltop terrain
    const minGroundY = groundHeightAt(this.camera.position.x, this.camera.position.z) + 1.25;
    if (this.camera.position.y < minGroundY) {
      this.camera.position.y = minGroundY;
    }

    // 2. Update lighting, sky, monument animations & soaring ravens
    this.updateLighting(delta);
    this.updateLightning(delta, this.currentPreset());
    this.updateEyeAdaptation(delta);
    const currentAtmo = this.currentPreset();
    this.monument.update(
      this.elapsed,
      delta,
      this.windStrength,
      this.cutawayEnabled ? 1 : 0,
      currentAtmo.torchIntensity,
    );
    windUniforms.uWindTime.value = this.elapsed;
    windUniforms.uWindAmp.value = 0.025 + this.windStrength * 0.13;
    this.surroundings.update(this.elapsed, delta, this.windStrength);
    this.atmoEffects?.update(
      this.elapsed,
      this.windStrength,
      currentAtmo.torchIntensity,
      this.fog.color,
      this.fog.density,
      currentAtmo.rainIntensity,
      // Unlit grass shader: approximate the scene's hemisphere + sun light so it tracks the preset
      this.computeGrassLight(),
      this.realismUniforms.uWetness.value,
    );

    // 3. Render & project 3D architectural hotspots
    this.perf?.beginFrame();
    // GPU timing only while someone looks at it (overlay or a benchmark run): queries are not free
    const timeGpu = !!this.gpuTimer?.available && (this.perf?.isEnabled || this.gpuSink !== null);
    if (timeGpu) this.gpuTimer!.begin();
    this.updateShadowMap(delta);
    this.postFx?.setLowQuality(this.pointerInteracting || this.isTransitioning);
    if (this.postFx) {
      const bloomStrength =
        // Plain overcast daylight has nothing worth blooming: skip the whole bloom chain there
        currentAtmo.torchIntensity > 0 ? 0.22 : currentAtmo.id === 'dusk' ? 0.16 : 0;
      this.postFx.update(this.elapsed, bloomStrength, this.updateSunShafts(currentAtmo));
      this.postFx.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    if (timeGpu) this.gpuTimer!.end();
    this.perf?.endFrame(rawDelta);
    this.projectHotspots();

    if (this.callbacks.onListenerUpdate && (this.listenerTick++ & 3) === 0) {
      this.camera.getWorldDirection(_listenerFwd);
      const p = this.camera.position;
      this.callbacks.onListenerUpdate(p.x, p.y, p.z, _listenerFwd.x, _listenerFwd.y, _listenerFwd.z);
    }

    if (this.hitchSink) {
      this.hitchSink.push({
        delta: rawDelta * 1000,
        js: performance.now() - jsStart,
        readback: this.probeReadback,
        shadow: this.probeShadow,
      });
    }
    this.probeReadback = false;
    this.probeShadow = false;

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
    window.clearTimeout(this.interactionTimer);

    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.resizeObserver?.disconnect();

    if (this.renderer) {
      const canvas = this.renderer.domElement;
      canvas.removeEventListener('webglcontextlost', this.handleContextLost);
      canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
      canvas.removeEventListener('pointerdown', this.handleTapDown);
      canvas.removeEventListener('pointerup', this.handleTapUp);
      canvas.removeEventListener('pointerdown', this.handleFvDown);
      canvas.removeEventListener('pointermove', this.handleFvMove);
      canvas.removeEventListener('pointerup', this.handleFvUp);
      canvas.removeEventListener('pointercancel', this.handleFvUp);
      canvas.removeEventListener('wheel', this.handleFvWheel);
      window.removeEventListener('keydown', this.handleFvKeyDown);
      window.removeEventListener('keyup', this.handleFvKeyUp);
      window.removeEventListener('blur', this.handleFvBlur);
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
    this.gpuTimer?.dispose();
    this.gpuTimer = null;
    this.perf?.dispose();
    this.perf = null;
    if (this.bolt) {
      this.scene?.remove(this.bolt);
      this.bolt.geometry.dispose();
      (this.bolt.material as THREE.Material).dispose();
      this.bolt = null;
    }
    if (this.envPrebuildHandle) {
      if (this.envPrebuildIsIdle) {
        if (typeof window.cancelIdleCallback === 'function') {
          window.cancelIdleCallback(this.envPrebuildHandle);
        }
      } else {
        window.clearTimeout(this.envPrebuildHandle);
      }
      this.envPrebuildHandle = 0;
    }
    for (const env of this.envCache.values()) {
      env.dispose();
    }
    this.envCache.clear();
  }
}

function median(values: number[]): number {
  if (!values.length) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * Detects a capped frame rate: nearly every frame lasts one refresh interval (16.7 / 33.3 / 8.3 ms) even though
 * the GPU needs far less. Then fps numbers say nothing about the scene.
 */
function frameCapWarning(samples: [number, number, number][]): string {
  const capped = samples.filter(([avg, p95, gpu]) => {
    if (Number.isNaN(gpu)) return false;
    const nearCap = [1000 / 30, 1000 / 60, 1000 / 120].some((c) => Math.abs(avg - c) < 1.2 && p95 - avg < 2);
    return nearCap && gpu < avg * 0.75;
  });
  if (capped.length < Math.max(2, samples.length / 2)) return '';
  const gpuMedian = median(capped.map((s) => s[2]));
  return `!! frame rate is capped by the browser or display (Low Power Mode / vsync / 30 Hz). GPU needs only ${gpuMedian.toFixed(1)} ms per frame (~${(1000 / gpuMedian).toFixed(0)} fps of headroom): trust the gpu column, not fps.`;
}
