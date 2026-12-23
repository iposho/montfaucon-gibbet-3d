import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.24 },
    uGrain: { value: 0.018 },
    // Radial lateral chromatic aberration (fraction of UV at the frame corner)
    uAberration: { value: 0.0016 },
    // Split-toning strength: cool shadows / warm highlights (linear HDR, pre tone-map)
    uSplitTone: { value: 0.07 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uAberration;
    uniform float uSplitTone;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

      // Lens-like lateral chromatic aberration: zero at the centre, grows toward the corners.
      // Only R and B are re-sampled, so the centre of the frame stays pixel-sharp.
      vec2 toCenter = vUv - 0.5;
      vec2 caOffset = toCenter * dot(toCenter, toCenter) * uAberration * 4.0;
      col.r = texture2D(tDiffuse, vUv + caOffset).r;
      col.b = texture2D(tDiffuse, vUv - caOffset).b;

      // Cool-shadow / warm-highlight split-toning (a subtle filmic colour contrast)
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float hi = smoothstep(0.05, 1.2, lum);
      vec3 shadowTint = vec3(0.94, 0.99, 1.07);
      vec3 highlightTint = vec3(1.06, 1.0, 0.93);
      col *= mix(vec3(1.0), mix(shadowTint, highlightTint, hi), uSplitTone * 6.0);

      // Subtle cinematic vignette
      vec2 centered = vUv - 0.5;
      float dist = dot(centered, centered);
      float vig = 1.0 - dist * uVignette * 2.2;
      col *= clamp(vig, 0.65, 1.0);

      // Fine organic film grain (breaks 8-bit sky/fog banding & digital sterility)
      float grain = (rand(vUv * vec2(1280.0, 720.0) + fract(uTime * 0.37)) - 0.5) * uGrain;
      col += grain;

      gl_FragColor = vec4(max(col, 0.0), texel.a);
    }
  `,
};

/**
 * Light depth-of-field for the distance: blurs only far geometry (Paris, far hills) by up to a
 * couple of pixels using GTAO's depth buffer, so the skyline sits softly like a photograph.
 * Near/mid ground and the sky dome are skipped entirely (zero cost there).
 */
const DistanceBlurShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    uNear: { value: 0.35 },
    uFar: { value: 360 },
    uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uFocusStart: { value: 55 },
    uFocusEnd: { value: 230 },
    uSkyDist: { value: 355 },
    uMaxBlur: { value: 2.2 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform float uNear;
    uniform float uFar;
    uniform vec2 uTexel;
    uniform float uFocusStart;
    uniform float uFocusEnd;
    uniform float uSkyDist;
    uniform float uMaxBlur;
    varying vec2 vUv;

    float linearDist(float d) {
      return (uNear * uFar) / (uFar - (uFar - uNear) * d);
    }

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float dist = linearDist(texture2D(tDepth, vUv).x);
      // Skip the sky dome (written at ~235 m by the depth pre-pass) and everything in focus
      float coc = smoothstep(uFocusStart, uFocusEnd, dist) * uMaxBlur;
      if (dist > uSkyDist || coc < 0.4) {
        gl_FragColor = base;
        return;
      }
      vec3 acc = base.rgb;
      float wsum = 1.0;
      for (int i = 0; i < 9; i++) {
        float fi = float(i);
        float a = fi * 2.399963;
        float r = sqrt((fi + 0.5) / 9.0) * coc;
        vec2 uv = vUv + vec2(cos(a), sin(a)) * r * uTexel;
        float sd = linearDist(texture2D(tDepth, uv).x);
        // Do not let nearer objects (the tower) bleed into the blurred distance
        float w = sd < dist * 0.6 ? 0.0 : 1.0;
        acc += texture2D(tDiffuse, uv).rgb * w;
        wsum += w;
      }
      gl_FragColor = vec4(acc / wsum, base.a);
    }
  `,
};

const FULLSCREEN_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Half-resolution radial light scattering ("god rays") extraction. Marches toward the
 * active sun/moon screen position through bright sky pixels. Rendered into a half-res
 * HDR target so the 16-tap march costs ~1/8 of a full-resolution 32-tap pass.
 */
const SunShaftsExtractShader = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float uTime;
  uniform vec2 uSunScreen;
  uniform float uIntensity;
  uniform float uThreshold;
  uniform float uDensity;
  uniform float uDecay;
  varying vec2 vUv;

  float shaftHash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }

  void main() {
    const int SHAFT_SAMPLES = 16;
    vec2 delta = (uSunScreen - vUv) * (uDensity / float(SHAFT_SAMPLES));
    // Per-pixel jitter breaks radial banding between samples
    float jitter = shaftHash(vUv * 1024.0 + fract(uTime * 0.37) * 61.0);
    vec2 coord = vUv + delta * (jitter - 0.5);
    float illumination = 1.0;
    vec3 accum = vec3(0.0);

    for (int i = 0; i < SHAFT_SAMPLES; i++) {
      coord += delta;
      vec2 clampedUv = clamp(coord, vec2(0.001), vec2(0.999));
      float inside =
        step(0.0, coord.x) * step(coord.x, 1.0) *
        step(0.0, coord.y) * step(coord.y, 1.0);
      vec3 sampleCol = texture2D(tDiffuse, clampedUv).rgb;
      float luma = dot(sampleCol, vec3(0.2126, 0.7152, 0.0722));
      float brightMask = smoothstep(uThreshold, uThreshold + 0.38, luma);
      accum += sampleCol * brightMask * inside * illumination;
      illumination *= uDecay;
    }

    gl_FragColor = vec4(accum / float(SHAFT_SAMPLES) * (uIntensity * 1.5), 1.0);
  }
`;

/** Full-resolution additive composite of base color + half-res sun shafts. */
const SunShaftsCompositeShader = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform sampler2D tShafts;
  varying vec2 vUv;

  void main() {
    vec4 base = texture2D(tDiffuse, vUv);
    vec3 shafts = texture2D(tShafts, vUv).rgb;
    gl_FragColor = vec4(max(base.rgb + shafts, 0.0), base.a);
  }
`;

/**
 * Screen-space volumetric light scattering pass: extracts shafts at half resolution,
 * then composites them additively over the linear HDR buffer.
 */
export class SunShaftsPass extends Pass {
  public readonly uniforms = {
    uTime: { value: 0 },
    uSunScreen: { value: new THREE.Vector2(0.5, 0.75) },
    uIntensity: { value: 0 },
    uThreshold: { value: 0.45 },
    uDensity: { value: 0.88 },
    uDecay: { value: 0.935 },
  };

  private extractMaterial: THREE.ShaderMaterial;
  private compositeMaterial: THREE.ShaderMaterial;
  private fsQuad: FullScreenQuad;
  private shaftTarget: THREE.WebGLRenderTarget;

  constructor(width: number, height: number) {
    super();
    this.shaftTarget = new THREE.WebGLRenderTarget(this.halfSize(width), this.halfSize(height), {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      stencilBuffer: false,
    });
    this.shaftTarget.texture.name = 'SunShafts.halfRes';

    this.extractMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        ...this.uniforms,
      },
      vertexShader: FULLSCREEN_VERTEX_SHADER,
      fragmentShader: SunShaftsExtractShader,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });

    this.compositeMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tShafts: { value: null },
      },
      vertexShader: FULLSCREEN_VERTEX_SHADER,
      fragmentShader: SunShaftsCompositeShader,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });

    this.fsQuad = new FullScreenQuad(this.compositeMaterial);
  }

  private halfSize(value: number): number {
    return Math.max(1, Math.floor(value * 0.5));
  }

  setSize(width: number, height: number): void {
    this.shaftTarget.setSize(this.halfSize(width), this.halfSize(height));
  }

  render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    const previousAutoClear = renderer.autoClear;
    renderer.autoClear = false;

    // 1. Half-resolution shaft extraction from the linear HDR read buffer
    this.extractMaterial.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.shaftTarget);
    this.fsQuad.material = this.extractMaterial;
    this.fsQuad.render(renderer);

    // 2. Full-resolution additive composite into the write buffer
    this.compositeMaterial.uniforms.tDiffuse.value = readBuffer.texture;
    this.compositeMaterial.uniforms.tShafts.value = this.shaftTarget.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.fsQuad.material = this.compositeMaterial;
    this.fsQuad.render(renderer);

    renderer.autoClear = previousAutoClear;
  }

  dispose(): void {
    this.extractMaterial.dispose();
    this.compositeMaterial.dispose();
    this.shaftTarget.dispose();
    this.fsQuad.dispose();
  }
}

export interface SunShaftsState {
  intensity: number;
  sunX: number;
  sunY: number;
  threshold: number;
}

export interface PostProcessingOptions {
  /** MSAA sample count for the HDR composer buffers (clamped to GPU max). */
  msaaSamples?: number;
  /** Resolution scale of the GTAO pass relative to the composer buffer. */
  gtaoScale?: number;
  /** GTAO horizon sample count. */
  gtaoSamples?: number;
}

/**
 * Average-luminance meter for eye adaptation: draws the HDR frame into a tiny 16x16 target (no swap,
 * the main chain is untouched). The controller reads it back asynchronously a few times a second.
 */
class LuminanceMeterPass extends Pass {
  public readonly target = new THREE.WebGLRenderTarget(16, 16, { depthBuffer: false, stencilBuffer: false });
  private material = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null as THREE.Texture | null } },
    vertexShader: FULLSCREEN_VERTEX_SHADER,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      varying vec2 vUv;
      void main() {
        // 5 taps around the cell centre: a cheap, slightly blurred sample of the frame
        vec3 c = texture2D(tDiffuse, vUv).rgb * 0.4;
        c += texture2D(tDiffuse, vUv + vec2( 0.012,  0.012)).rgb * 0.15;
        c += texture2D(tDiffuse, vUv + vec2(-0.012,  0.012)).rgb * 0.15;
        c += texture2D(tDiffuse, vUv + vec2( 0.012, -0.012)).rgb * 0.15;
        c += texture2D(tDiffuse, vUv + vec2(-0.012, -0.012)).rgb * 0.15;
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        gl_FragColor = vec4(l / (1.0 + l), 0.0, 0.0, 1.0); // 8-bit friendly encoding
      }
    `,
    depthTest: false,
    depthWrite: false,
  });
  private quad = new FullScreenQuad(this.material);

  constructor() {
    super();
    this.needsSwap = false;
  }

  render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    this.material.uniforms.tDiffuse.value = read.texture;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer);
    renderer.setRenderTarget(prev);
  }

  setSize(): void {
    /* fixed 16x16 */
  }

  dispose(): void {
    this.target.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}

export interface PostFxFeatures {
  dof: boolean;
  gtao: boolean;
  shafts: boolean;
  bloom: boolean;
  /** Post-process SMAA on the tone-mapped image (replaces hardware MSAA of the HDR buffers). */
  smaa: boolean;
}

export interface PostProcessingRig {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  gtaoPass: GTAOPass;
  gradePass: ShaderPass;
  dofPass: ShaderPass;
  sunShaftsPass: SunShaftsPass;
  setSize: (width: number, height: number) => void;
  /** Changes the internal render resolution (device-pixel ratio) at runtime. */
  setPixelRatio: (ratio: number, width: number, height: number) => void;
  /** Changes hardware MSAA sample count of the HDR targets (0 disables). */
  setMsaa: (samples: number) => void;
  setFeatures: (next: Partial<PostFxFeatures>) => void;
  /** Asynchronously reads the scene's average luminance (linear, pre-exposure). */
  measureLuminance: () => Promise<number>;
  update: (elapsed: number, bloomStrength: number, sunShafts?: SunShaftsState) => void;
  /** Temporarily disables the two most expensive full-scene passes (GTAO & sun shafts). */
  setLowQuality: (active: boolean) => void;
  render: () => void;
  dispose: () => void;
}

export function createPostProcessingRig(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number,
  options: PostProcessingOptions = {},
): PostProcessingRig {
  const msaaSamples = Math.min(options.msaaSamples ?? 0, renderer.capabilities.maxSamples ?? 0);
  const gtaoScale = options.gtaoScale ?? 0.65;
  const gtaoSamples = options.gtaoSamples ?? 8;
  // Cap DPR at 1.5 to cut Retina fragment load by ~44% while keeping crisp visuals
  let pixelRatio = Math.min(renderer.getPixelRatio(), 1.5);
  // Quality-tier switches (see MontfauconSceneController quality governor)
  const features: PostFxFeatures = { dof: true, gtao: true, shafts: true, bloom: true, smaa: true };

  // Multisampled HDR buffers restore hardware MSAA that EffectComposer's default target drops
  const composerTarget = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    samples: msaaSamples,
  });
  composerTarget.texture.name = 'EffectComposer.rt1';

  const composer = new EffectComposer(renderer, composerTarget);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(width, height);

  const gtaoDimensions = (w: number, h: number): [number, number] => [
    Math.max(1, Math.floor(w * pixelRatio * gtaoScale)),
    Math.max(1, Math.floor(h * pixelRatio * gtaoScale)),
  ];

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // Ground-Truth Ambient Occlusion — full resolution & 16 samples on desktop GPUs
  const [gtaoW, gtaoH] = gtaoDimensions(width, height);
  const gtaoPass = new GTAOPass(scene, camera, gtaoW, gtaoH);
  gtaoPass.output = GTAOPass.OUTPUT.Default;
  gtaoPass.blendIntensity = 0.66;
  gtaoPass.updateGtaoMaterial({
    radius: 0.72,
    distanceExponent: 1.55,
    thickness: 1.2,
    scale: 1.05,
    samples: gtaoSamples,
    distanceFallOff: 1.0,
    screenSpaceRadius: false,
  });
  composer.addPass(gtaoPass);
  // composer.addPass() resizes every pass to full resolution, so re-apply the GTAO budget
  gtaoPass.setSize(gtaoW, gtaoH);

  // Additive half-res sun shafts before bloom so bright cores pick up a gentle glow
  const sunShaftsPass = new SunShaftsPass(
    Math.max(1, Math.floor(width * pixelRatio)),
    Math.max(1, Math.floor(height * pixelRatio)),
  );
  composer.addPass(sunShaftsPass);

  // Gentle distance blur (uses GTAO's depth pre-pass; skipped together with GTAO while orbiting)
  const dofPass = new ShaderPass(DistanceBlurShader);
  dofPass.uniforms.tDepth.value = gtaoPass.depthTexture;
  dofPass.uniforms.uNear.value = (camera as THREE.PerspectiveCamera).near;
  dofPass.uniforms.uFar.value = (camera as THREE.PerspectiveCamera).far;
  dofPass.uniforms.uTexel.value.set(1 / Math.max(1, width * pixelRatio), 1 / Math.max(1, height * pixelRatio));
  composer.addPass(dofPass);

  // Restrained bloom at quarter resolution: the glow is blurry by nature, and the 5-mip blur chain
  // was a measurable share of the frame at half resolution
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, Math.floor(width * 0.25)), Math.max(1, Math.floor(height * 0.25))),
    0.14,
    0.55,
    0.92,
  );
  composer.addPass(bloomPass);

  const meterPass = new LuminanceMeterPass();
  composer.addPass(meterPass);
  const meterBuf = new Uint8Array(16 * 16 * 4);

  // Subtle photographic vignette + micro film grain
  const gradePass = new ShaderPass(CinematicGradeShader);
  composer.addPass(gradePass);

  // Final ACES Filmic tone-mapping & sRGB output
  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  // SMAA works on the display-referred (tone-mapped, sRGB) image, so it goes last. Far cheaper than 4x MSAA on
  // half-float HDR targets, where the multisample resolve dominated the frame (see CHANGELOG, GPU cost breakdown).
  const smaaPass = new SMAAPass();
  composer.addPass(smaaPass);

  // While the user orbits/zooms or a camera flight runs, GTAO (extra scene pass)
  // and sun shafts are skipped to keep interaction at a high frame rate.
  let lowQuality = false;

  const resizeAll = (w: number, h: number): void => {
    composer.setSize(w, h);
    dofPass.uniforms.uTexel.value.set(1 / Math.max(1, w * pixelRatio), 1 / Math.max(1, h * pixelRatio));
    const [gw, gh] = gtaoDimensions(w, h);
    gtaoPass.setSize(gw, gh);
    bloomPass.setSize(
      Math.max(1, Math.floor(w * pixelRatio * 0.25)),
      Math.max(1, Math.floor(h * pixelRatio * 0.25)),
    );
  };

  return {
    composer,
    bloomPass,
    gtaoPass,
    gradePass,
    dofPass,
    sunShaftsPass,
    setSize: (w: number, h: number) => resizeAll(w, h),
    setPixelRatio: (ratio: number, w: number, h: number) => {
      pixelRatio = ratio;
      composer.setPixelRatio(ratio);
      resizeAll(w, h);
    },
    setMsaa: (samples: number) => {
      const n = Math.min(samples, renderer.capabilities.maxSamples ?? 0);
      for (const target of [composer.renderTarget1, composer.renderTarget2]) {
        if (target.samples === n) continue;
        target.samples = n;
        target.dispose(); // re-allocated with the new sample count on next use
      }
    },
    setFeatures: (next: Partial<PostFxFeatures>) => {
      Object.assign(features, next);
    },
    measureLuminance: async () => {
      await renderer.readRenderTargetPixelsAsync(meterPass.target, 0, 0, 16, 16, meterBuf);
      let sum = 0;
      for (let i = 0; i < meterBuf.length; i += 4) {
        const r = Math.min(0.995, meterBuf[i] / 255);
        sum += r / (1 - r);
      }
      return sum / (meterBuf.length / 4);
    },
    setLowQuality: (active: boolean) => {
      lowQuality = active;
    },
    update: (elapsed: number, bloomStrength: number, sunShafts?: SunShaftsState) => {
      gradePass.uniforms.uTime.value = elapsed;
      bloomPass.strength = bloomStrength;
      bloomPass.enabled = features.bloom && bloomStrength > 0.005;
      smaaPass.enabled = features.smaa;

      gtaoPass.enabled = !lowQuality && features.gtao;
      // The distance blur reads GTAO's depth pre-pass, so it needs GTAO running as well
      dofPass.enabled = !lowQuality && features.gtao && features.dof;

      sunShaftsPass.uniforms.uTime.value = elapsed;
      if (!lowQuality && features.shafts && sunShafts && sunShafts.intensity > 0.005) {
        sunShaftsPass.enabled = true;
        sunShaftsPass.uniforms.uIntensity.value = sunShafts.intensity;
        sunShaftsPass.uniforms.uThreshold.value = sunShafts.threshold;
        sunShaftsPass.uniforms.uSunScreen.value.set(sunShafts.sunX, sunShafts.sunY);
      } else {
        sunShaftsPass.enabled = false;
        sunShaftsPass.uniforms.uIntensity.value = 0;
      }
    },
    render: () => {
      composer.render();
    },
    dispose: () => {
      gtaoPass.dispose();
      bloomPass.dispose();
      sunShaftsPass.dispose();
      gradePass.dispose();
      meterPass.dispose();
      dofPass.dispose();
      smaaPass.dispose();
      composer.dispose();
    },
  };
}
