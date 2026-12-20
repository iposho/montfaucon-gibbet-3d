import * as THREE from 'three';

export interface SharedRealismUniforms {
  uHeightFogDensity: { value: number };
  uHeightFogBase: { value: number };
  uHeightFogFalloff: { value: number };
}

export function createSharedRealismUniforms(): SharedRealismUniforms {
  return {
    uHeightFogDensity: { value: 0.022 },
    uHeightFogBase: { value: -0.5 },
    uHeightFogFalloff: { value: 0.16 },
  };
}

const WORLD_NOISE_GLSL = /* glsl */ `
float mfHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float mfNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);

  float n000 = mfHash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = mfHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = mfHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = mfHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = mfHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = mfHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = mfHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = mfHash31(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);
  return mix(nxy0, nxy1, f.z);
}
`;

export interface WeatheringOptions {
  /** World-space macro-noise strength on albedo (breaks visible tiling). */
  macroScale?: number;
  macroStrength?: number;
  /** Rising ground dampness & moss near y = 0..2.2. */
  groundDampness?: number;
  /** Subtle vertical rain streaks on stone walls. */
  rainStreaks?: number;
  /** Wet rut sheen for dirt road. */
  wetRuts?: number;
  /** Shared valley height-fog uniforms. */
  heightFog?: SharedRealismUniforms;
}

/**
 * Injects world-space photorealism enhancements into a MeshStandardMaterial:
 * - Macro-noise albedo & roughness breakup (eliminates texture tiling)
 * - Rising dampness & subtle lichen/moss at ground contact
 * - Vertical rain-streak weathering on masonry
 * - Valley height-fog pooling below the hilltop
 */
export function applyRealismShaderPatch(
  material: THREE.MeshStandardMaterial,
  opts: WeatheringOptions,
): void {
  const macroScale = opts.macroScale ?? 0.16;
  const macroStrength = opts.macroStrength ?? 0.11;
  const groundDampness = opts.groundDampness ?? 0.0;
  const rainStreaks = opts.rainStreaks ?? 0.0;
  const wetRuts = opts.wetRuts ?? 0.0;
  const heightFog = opts.heightFog;

  const prevOnBeforeCompile = material.onBeforeCompile;

  material.onBeforeCompile = (shader, renderer) => {
    prevOnBeforeCompile?.call(material, shader, renderer);

    shader.uniforms.uMfMacroScale = { value: macroScale };
    shader.uniforms.uMfMacroStrength = { value: macroStrength };
    shader.uniforms.uMfGroundDamp = { value: groundDampness };
    shader.uniforms.uMfRainStreaks = { value: rainStreaks };
    shader.uniforms.uMfWetRuts = { value: wetRuts };

    if (heightFog) {
      shader.uniforms.uHeightFogDensity = heightFog.uHeightFogDensity;
      shader.uniforms.uHeightFogBase = heightFog.uHeightFogBase;
      shader.uniforms.uHeightFogFalloff = heightFog.uHeightFogFalloff;
    }

    // Vertex: export world position & world normal
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMfWorldPos;
        varying vec3 vMfWorldNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 mfWp = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          mfWp = instanceMatrix * mfWp;
        #endif
        mfWp = modelMatrix * mfWp;
        vMfWorldPos = mfWp.xyz;
        mat3 mfNormMat = mat3( modelMatrix );
        #ifdef USE_INSTANCING
          mfNormMat = mfNormMat * mat3( instanceMatrix );
        #endif
        vMfWorldNormal = normalize( mfNormMat * objectNormal );`,
      );

    // Fragment: uniforms & noise helpers
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      varying vec3 vMfWorldPos;
      varying vec3 vMfWorldNormal;
      uniform float uMfMacroScale;
      uniform float uMfMacroStrength;
      uniform float uMfGroundDamp;
      uniform float uMfRainStreaks;
      uniform float uMfWetRuts;
      ${
        heightFog
          ? `uniform float uHeightFogDensity;
             uniform float uHeightFogBase;
             uniform float uHeightFogFalloff;`
          : ''
      }
      ${WORLD_NOISE_GLSL}`,
    );

    // Fragment: albedo weathering & macro-noise right after map_fragment
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      float mfMacro = mfNoise3(vMfWorldPos * uMfMacroScale);
      float mfDetail = mfNoise3(vMfWorldPos * (uMfMacroScale * 3.1));
      float mfBlend = (mfMacro * 0.68 + mfDetail * 0.32) - 0.5;
      diffuseColor.rgb *= (1.0 + mfBlend * uMfMacroStrength * 2.0);

      if (uMfGroundDamp > 0.001) {
        float dampMask = (1.0 - smoothstep(-0.2, 2.3, vMfWorldPos.y)) * uMfGroundDamp;
        float dampNoise = smoothstep(0.25, 0.78, mfNoise3(vMfWorldPos * 0.55));
        float damp = dampMask * (0.55 + 0.45 * dampNoise);
        // Darken damp limestone & add subtle olive-moss tint near base
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.68, 0.72, 0.62), damp * 0.75);
      }

      if (uMfRainStreaks > 0.001) {
        float verticalFace = 1.0 - smoothstep(0.2, 0.65, abs(vMfWorldNormal.y));
        float streak = mfNoise3(vec3(vMfWorldPos.x * 1.45, vMfWorldPos.y * 0.18, vMfWorldPos.z * 1.45));
        float streakMask = smoothstep(0.54, 0.85, streak) * verticalFace * uMfRainStreaks;
        diffuseColor.rgb *= (1.0 - streakMask * 0.24);
      }`,
    );

    // Fragment: roughness modulation for damp stone & wet road ruts
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      float mfRoughNoise = mfNoise3(vMfWorldPos * (uMfMacroScale * 1.4)) - 0.5;
      roughnessFactor = clamp(roughnessFactor + mfRoughNoise * uMfMacroStrength * 0.9, 0.18, 1.0);
      if (uMfGroundDamp > 0.001) {
        float dampR = (1.0 - smoothstep(-0.2, 1.8, vMfWorldPos.y)) * uMfGroundDamp;
        roughnessFactor = clamp(roughnessFactor - dampR * 0.18, 0.22, 1.0);
      }
      if (uMfWetRuts > 0.001) {
        float puddle = smoothstep(0.56, 0.82, mfNoise3(vMfWorldPos * 0.32));
        roughnessFactor = clamp(roughnessFactor - puddle * uMfWetRuts * 0.42, 0.16, 1.0);
      }`,
    );

    // Fragment: valley height-fog pooling below the Butte de Montfaucon
    if (heightFog) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
          #ifdef FOG_EXP2
            float mfHeightTerm = exp(-max(0.0, vMfWorldPos.y - uHeightFogBase) * uHeightFogFalloff);
            float mfEffectiveDensity = fogDensity + uHeightFogDensity * mfHeightTerm;
            float fogFactor = 1.0 - exp( - mfEffectiveDensity * mfEffectiveDensity * vFogDepth * vFogDepth );
          #else
            float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
          #endif
          gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
        #endif`,
      );
    }
  };

  material.customProgramCacheKey = () =>
    `mf-realism-${macroScale}-${macroStrength}-${groundDampness}-${rainStreaks}-${wetRuts}-${heightFog ? 1 : 0}`;
  material.userData.mfHeightFogPatched = true;
  material.needsUpdate = true;
}

/**
 * Lightweight height-fog-only shader patch for secondary scene materials
 * (foliage, travelers, distant buildings) so valley mist blends seamlessly everywhere.
 */
export function applyHeightFogToObjectTree(
  root: THREE.Object3D,
  heightFog: SharedRealismUniforms,
): void {
  const seen = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (seen.has(mat) || mat.userData?.mfHeightFogPatched) continue;
      seen.add(mat);
      if (
        !(mat instanceof THREE.MeshStandardMaterial) &&
        !(mat instanceof THREE.MeshLambertMaterial)
      ) {
        continue;
      }
      const prev = mat.onBeforeCompile;
      mat.onBeforeCompile = (shader, renderer) => {
        prev?.call(mat, shader, renderer);
        shader.uniforms.uHeightFogDensity = heightFog.uHeightFogDensity;
        shader.uniforms.uHeightFogBase = heightFog.uHeightFogBase;
        shader.uniforms.uHeightFogFalloff = heightFog.uHeightFogFalloff;

        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
            varying vec3 vMfFogWorldPos;`,
          )
          .replace(
            '#include <worldpos_vertex>',
            `#include <worldpos_vertex>
            vec4 mfFwp = vec4( transformed, 1.0 );
            #ifdef USE_INSTANCING
              mfFwp = instanceMatrix * mfFwp;
            #endif
            vMfFogWorldPos = (modelMatrix * mfFwp).xyz;`,
          );

        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            varying vec3 vMfFogWorldPos;
            uniform float uHeightFogDensity;
            uniform float uHeightFogBase;
            uniform float uHeightFogFalloff;`,
          )
          .replace(
            '#include <fog_fragment>',
            `#ifdef USE_FOG
              #ifdef FOG_EXP2
                float mfHeightTerm = exp(-max(0.0, vMfFogWorldPos.y - uHeightFogBase) * uHeightFogFalloff);
                float mfEffectiveDensity = fogDensity + uHeightFogDensity * mfHeightTerm;
                float fogFactor = 1.0 - exp( - mfEffectiveDensity * mfEffectiveDensity * vFogDepth * vFogDepth );
              #else
                float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
              #endif
              gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
            #endif`,
          );
      };
      mat.customProgramCacheKey = () => 'mf-height-fog-only';
      mat.userData.mfHeightFogPatched = true;
      mat.needsUpdate = true;
    }
  });
}
