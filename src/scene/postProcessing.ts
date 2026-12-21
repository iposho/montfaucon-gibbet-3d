import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.24 },
    uGrain: { value: 0.018 },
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
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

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
 * Screen-space volumetric light scattering ("god rays") radiating from the active
 * sun/moon direction. Marches radially toward the light through bright sky pixels,
 * producing soft shafts in fog, dawn and dusk presets. Runs on linear HDR buffers.
 */
const SunShaftsShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uSunScreen: { value: new THREE.Vector2(0.5, 0.75) },
    uIntensity: { value: 0 },
    uThreshold: { value: 0.45 },
    uDensity: { value: 0.88 },
    uDecay: { value: 0.935 },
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
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

      if (uIntensity > 0.001) {
        const int SHAFT_SAMPLES = 32;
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

        col += (accum / float(SHAFT_SAMPLES)) * (uIntensity * 1.5);
      }

      gl_FragColor = vec4(max(col, 0.0), texel.a);
    }
  `,
};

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

export interface PostProcessingRig {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  gtaoPass: GTAOPass;
  gradePass: ShaderPass;
  sunShaftsPass: ShaderPass;
  setSize: (width: number, height: number) => void;
  update: (elapsed: number, bloomStrength: number, sunShafts?: SunShaftsState) => void;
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
  const msaaSamples = Math.min(options.msaaSamples ?? 4, renderer.capabilities.maxSamples ?? 0);
  const gtaoScale = options.gtaoScale ?? 0.65;
  const gtaoSamples = options.gtaoSamples ?? 8;
  // Cap DPR at 1.5 to cut Retina fragment load by ~44% while keeping crisp visuals
  const pixelRatio = Math.min(renderer.getPixelRatio(), 1.5);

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

  // Additive sun shafts before bloom so bright cores pick up a gentle glow
  const sunShaftsPass = new ShaderPass(SunShaftsShader);
  composer.addPass(sunShaftsPass);

  // Restrained bloom at half resolution (4x faster & softer natural halo)
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5))),
    0.14,
    0.55,
    0.92,
  );
  composer.addPass(bloomPass);

  // Subtle photographic vignette + micro film grain
  const gradePass = new ShaderPass(CinematicGradeShader);
  composer.addPass(gradePass);

  // Final ACES Filmic tone-mapping & sRGB output
  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  return {
    composer,
    bloomPass,
    gtaoPass,
    gradePass,
    sunShaftsPass,
    setSize: (w: number, h: number) => {
      composer.setSize(w, h);
      const [gw, gh] = gtaoDimensions(w, h);
      gtaoPass.setSize(gw, gh);
      bloomPass.setSize(
        Math.max(1, Math.floor(w * pixelRatio * 0.5)),
        Math.max(1, Math.floor(h * pixelRatio * 0.5)),
      );
    },
    update: (elapsed: number, bloomStrength: number, sunShafts?: SunShaftsState) => {
      gradePass.uniforms.uTime.value = elapsed;
      bloomPass.strength = bloomStrength;
      bloomPass.enabled = bloomStrength > 0.005;

      sunShaftsPass.uniforms.uTime.value = elapsed;
      if (sunShafts && sunShafts.intensity > 0.005) {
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
      composer.dispose();
    },
  };
}
