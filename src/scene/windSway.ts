import * as THREE from 'three';

/** Shared wind clock/amplitude driven by the scene controller every frame. */
export const windUniforms = {
  uWindTime: { value: 0 },
  uWindAmp: { value: 0.1 },
};

/**
 * Adds GPU wind sway to an existing standard material's vertex shader (chained after any other
 * onBeforeCompile patches). `bark` bends branches progressively with height above the tree base;
 * `leaf` additionally flutters foliage clusters. Call after other shader patches so the program
 * cache key stays unique.
 */
export function applyWindSway(material: THREE.Material, mode: 'bark' | 'leaf'): void {
  if (material.userData.windSway) return;
  material.userData.windSway = mode;

  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer);
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.uniforms.uWindAmp = windUniforms.uWindAmp;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindTime;\nuniform float uWindAmp;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          #ifdef USE_INSTANCING
            vec4 mfSwP = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
          #else
            vec4 mfSwP = modelMatrix * vec4(transformed, 1.0);
          #endif
          float mfPh = uWindTime * 1.35 + mfSwP.x * 0.27 + mfSwP.z * 0.21;
          float mfGust = sin(mfPh) + 0.5 * sin(mfPh * 2.3 + 1.7);
          ${
            mode === 'bark'
              ? `float mfWt = pow(clamp(position.y / 8.0, 0.0, 1.0), 2.0);
                 transformed.x += mfGust * uWindAmp * mfWt;
                 transformed.z += cos(mfPh * 0.9) * 0.6 * uWindAmp * mfWt;`
              : `float mfFl = sin(uWindTime * 6.5 + mfSwP.x * 2.1 + mfSwP.z * 1.7);
                 transformed.x += (mfGust * uWindAmp * 1.15 + mfFl * uWindAmp * 0.16);
                 transformed.z += cos(mfPh * 0.9) * 0.6 * uWindAmp + mfFl * uWindAmp * 0.1;
                 transformed.y += mfFl * uWindAmp * 0.08;`
          }
        }`,
      );
  };
  material.customProgramCacheKey = () => `${prevKey.call(material)}|wind-${mode}`;
  material.needsUpdate = true;
}
