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

export interface PostProcessingRig {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  gtaoPass: GTAOPass;
  gradePass: ShaderPass;
  setSize: (width: number, height: number) => void;
  update: (elapsed: number, bloomStrength: number) => void;
  render: () => void;
  dispose: () => void;
}

export function createPostProcessingRig(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number,
): PostProcessingRig {
  const composer = new EffectComposer(renderer);
  // Cap DPR at 1.5 to cut Retina fragment load by ~44% while keeping crisp visuals
  composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // Ground-Truth Ambient Occlusion at 65% resolution & 8 samples (~70% faster on GPU)
  const gtaoScale = 0.65;
  const gtaoW = Math.max(1, Math.floor(width * gtaoScale));
  const gtaoH = Math.max(1, Math.floor(height * gtaoScale));
  const gtaoPass = new GTAOPass(scene, camera, gtaoW, gtaoH);
  gtaoPass.output = GTAOPass.OUTPUT.Default;
  gtaoPass.blendIntensity = 0.62;
  gtaoPass.updateGtaoMaterial({
    radius: 0.72,
    distanceExponent: 1.55,
    thickness: 1.2,
    scale: 1.05,
    samples: 8,
    distanceFallOff: 1.0,
    screenSpaceRadius: false,
  });
  composer.addPass(gtaoPass);

  // Restrained bloom for torch flames & sunlit horizon glow
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.14, 0.55, 0.92);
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
    setSize: (w: number, h: number) => {
      composer.setSize(w, h);
      gtaoPass.setSize(Math.max(1, Math.floor(w * gtaoScale)), Math.max(1, Math.floor(h * gtaoScale)));
      bloomPass.setSize(w, h);
    },
    update: (elapsed: number, bloomStrength: number) => {
      gradePass.uniforms.uTime.value = elapsed;
      bloomPass.strength = bloomStrength;
    },
    render: () => {
      composer.render();
    },
    dispose: () => {
      gtaoPass.dispose();
      bloomPass.dispose();
      composer.dispose();
    },
  };
}
