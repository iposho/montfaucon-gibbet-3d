import * as THREE from 'three';
import type { AtmospherePreset } from '../data/montfauconData';

/**
 * Generates an outdoor PMREM environment map directly from the active atmosphere preset
 * (sky zenith/horizon gradient, directional sun disc glow, and earth bounce hemisphere).
 * Replaces the indoor RoomEnvironment so wrought iron, wet limestone, and oak reflect
 * authentic outdoor sky light instead of studio softboxes.
 */
export function buildSkyEnvironmentMap(
  renderer: THREE.WebGLRenderer,
  preset: AtmospherePreset,
): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();

  const sunDir = new THREE.Vector3(...preset.sunPosition).normalize();

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(preset.skyZenith) },
      uHorizon: { value: new THREE.Color(preset.skyHorizon) },
      uGround: { value: new THREE.Color(preset.hemiGround) },
      uSunDir: { value: sunDir },
      uSunColor: { value: new THREE.Color(preset.sunGlowColor) },
      uSunStrength: { value: 0.35 + preset.sunGlowStrength * 1.4 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunStrength;
      varying vec3 vDir;

      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;

        // Upper hemisphere: smooth horizon-to-zenith sky gradient with realistic overcast cloud breaks
        float skyT = pow(clamp(y, 0.0, 1.0), 0.55);
        vec3 skyCol = mix(uHorizon, uZenith, skyT);
        if (y > 0.02) {
          vec2 cuv = d.xz / (y + 0.25);
          float cloudBand = sin(cuv.x * 2.4 + cuv.y * 1.7) * cos(cuv.x * 1.3 - cuv.y * 2.8);
          float brightBreak = smoothstep(0.15, 0.85, cloudBand * 0.5 + 0.5);
          skyCol = mix(skyCol * 0.82, skyCol * 1.24, brightBreak);
        }

        // Lower hemisphere: muted earth/stone bounce
        float groundT = pow(clamp(-y, 0.0, 1.0), 0.6);
        vec3 groundCol = mix(uHorizon * 0.65, uGround * 0.55, groundT);

        vec3 col = mix(groundCol, skyCol, smoothstep(-0.08, 0.06, y));

        // Broad atmospheric sun halo + tight solar disc for specular highlights on iron
        float sunDot = max(dot(d, uSunDir), 0.0);
        float halo = pow(sunDot, 10.0) * 0.35 * uSunStrength;
        float disc = pow(sunDot, 160.0) * 1.8 * uSunStrength;
        col += uSunColor * (halo + disc) * smoothstep(-0.05, 0.12, y);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const domeGeo = new THREE.SphereGeometry(20, 32, 16);
  const dome = new THREE.Mesh(domeGeo, skyMat);
  envScene.add(dome);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromScene(envScene, 0.02);

  pmrem.dispose();
  domeGeo.dispose();
  skyMat.dispose();

  return envRT;
}
