import * as THREE from 'three';

export interface SharedRealismUniforms {
  uHeightFogDensity: { value: number };
  uHeightFogBase: { value: number };
  uHeightFogFalloff: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uWetness: { value: number };
  uTime: { value: number };
  /** Colour of sun in-scattering added to distant fog (Mie-like forward lobe). */
  uSunFogColor: { value: THREE.Color };
  uSunFogStrength: { value: number };
  /** 0..1 darkening of terrain under drifting cloud shadows. */
  uCloudShadow: { value: number };
  /** 1 = full weathering detail, 0.5 = no fine layers / parallax, 0 = macro variation only. */
  uDetail: { value: number };
}

export function createSharedRealismUniforms(): SharedRealismUniforms {
  return {
    uHeightFogDensity: { value: 0.022 },
    uHeightFogBase: { value: -0.5 },
    uHeightFogFalloff: { value: 0.16 },
    uSunDir: { value: new THREE.Vector3(0.55, 0.72, -0.42).normalize() },
    uWetness: { value: 0.65 },
    uTime: { value: 0 },
    uSunFogColor: { value: new THREE.Color(0xffe2b0) },
    uSunFogStrength: { value: 0.2 },
    uCloudShadow: { value: 0 },
    uDetail: { value: 1 },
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
  /** High-frequency limestone micro-grain normal perturbation up close. */
  detailGrain?: number;
  /** Subtle worn-edge brightening & cavity contrast on dressed masonry. */
  edgeWear?: number;
  /** Under-cornice & pillar-base contact grime/dampness for the Montfaucon podium & pillars. */
  architecturalGrime?: number;
  /** Sun-bleached silver-grey patina vs dark damp underside on aged outdoor oak beams. */
  weatheredWood?: number;
  /** Subtle distance-culled Parallax Occlusion Mapping using the AO map R channel as height proxy. */
  parallaxDepth?: number;
  /** Layered wrought-iron rust/scale weathering (matte oxide vs metallic edge highlights). */
  layeredRust?: number;
  /** Wet rut sheen for dirt road. */
  wetRuts?: number;
  /** Drifting cloud shadows over the terrain (ground & road only). */
  cloudShadows?: boolean;
  /** Shared valley height-fog & atmosphere uniforms. */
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
  const detailGrain = opts.detailGrain ?? 0.0;
  const edgeWear = opts.edgeWear ?? 0.0;
  const architecturalGrime = opts.architecturalGrime ?? 0.0;
  const weatheredWood = opts.weatheredWood ?? 0.0;
  const parallaxDepth = opts.parallaxDepth ?? 0.0;
  const layeredRust = opts.layeredRust ?? 0.0;
  const wetRuts = opts.wetRuts ?? 0.0;
  const heightFog = opts.heightFog;
  const cloudShadows = opts.cloudShadows ?? false;

  const prevOnBeforeCompile = material.onBeforeCompile;

  material.onBeforeCompile = (shader, renderer) => {
    prevOnBeforeCompile?.call(material, shader, renderer);

    shader.uniforms.uMfMacroScale = { value: macroScale };
    shader.uniforms.uMfMacroStrength = { value: macroStrength };
    shader.uniforms.uMfGroundDamp = { value: groundDampness };
    shader.uniforms.uMfRainStreaks = { value: rainStreaks };
    shader.uniforms.uMfDetailGrain = { value: detailGrain };
    shader.uniforms.uMfEdgeWear = { value: edgeWear };
    shader.uniforms.uMfArchGrime = { value: architecturalGrime };
    shader.uniforms.uMfWeatheredWood = { value: weatheredWood };
    shader.uniforms.uMfParallaxDepth = { value: parallaxDepth };
    shader.uniforms.uMfLayeredRust = { value: layeredRust };
    shader.uniforms.uMfWetRuts = { value: wetRuts };

    if (heightFog) {
      shader.uniforms.uHeightFogDensity = heightFog.uHeightFogDensity;
      shader.uniforms.uHeightFogBase = heightFog.uHeightFogBase;
      shader.uniforms.uHeightFogFalloff = heightFog.uHeightFogFalloff;
      shader.uniforms.uMfSunDir = heightFog.uSunDir;
      shader.uniforms.uMfWetness = heightFog.uWetness;
      shader.uniforms.uMfSunFogColor = heightFog.uSunFogColor;
      shader.uniforms.uMfSunFogStrength = heightFog.uSunFogStrength;
      shader.uniforms.uMfTime = heightFog.uTime;
      shader.uniforms.uMfCloudShadow = heightFog.uCloudShadow;
    }
    shader.uniforms.uMfDetail = heightFog ? heightFog.uDetail : { value: 1 };

    // Vertex: export world position, world normal & local position (for edge-wear arris abrasion)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMfWorldPos;
        varying vec3 vMfWorldNormal;
        varying vec3 vMfLocalPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vMfLocalPos = transformed;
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
      varying vec3 vMfLocalPos;
      uniform float uMfMacroScale;
      uniform float uMfMacroStrength;
      uniform float uMfGroundDamp;
      uniform float uMfRainStreaks;
      uniform float uMfDetailGrain;
      uniform float uMfEdgeWear;
      uniform float uMfArchGrime;
      uniform float uMfWeatheredWood;
      uniform float uMfParallaxDepth;
      uniform float uMfLayeredRust;
      uniform float uMfWetRuts;
      uniform float uMfDetail;
      ${
        heightFog
          ? `uniform float uHeightFogDensity;
             uniform float uHeightFogBase;
             uniform float uHeightFogFalloff;
             uniform vec3 uMfSunDir;
             uniform float uMfWetness;
             uniform vec3 uMfSunFogColor;
             uniform float uMfSunFogStrength;
             uniform float uMfTime;
             uniform float uMfCloudShadow;`
          : ''
      }
      ${WORLD_NOISE_GLSL}`,
    );

    // Fragment: albedo weathering & macro-noise right after map_fragment
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      #ifdef USE_MAP
        #ifdef USE_AOMAP
          if (uMfParallaxDepth > 0.001 && uMfDetail > 0.75) {
            float mfPomDist = length(cameraPosition - vMfWorldPos);
            if (mfPomDist < 22.0) {
              float mfPomFade = 1.0 - smoothstep(12.0, 22.0, mfPomDist);
              vec3 mfViewDir = normalize(cameraPosition - vMfWorldPos);
              float mfDotN = max(abs(dot(mfViewDir, vMfWorldNormal)), 0.28);
              vec3 mfTangent = normalize(vec3(vMfWorldNormal.z, 0.0, -vMfWorldNormal.x + 1e-4));
              vec2 mfDir = vec2(dot(mfViewDir, mfTangent), mfViewDir.y) * (uMfParallaxDepth * mfPomFade / mfDotN);
              vec2 mfP = mfDir / 8.0;
              vec2 mfCurUv = vMapUv;
              float mfLayer = 0.0;
              float mfH = 1.0 - texture2D(aoMap, mfCurUv).r;
              for (int i = 0; i < 8; i++) {
                if (mfLayer < mfH) {
                  mfCurUv -= mfP;
                  mfH = 1.0 - texture2D(aoMap, mfCurUv).r;
                  mfLayer += 0.125;
                }
              }
              vec4 mfPomTexel = texture2D(map, mfCurUv);
              diffuseColor.rgb = mix(diffuseColor.rgb, mfPomTexel.rgb, mfPomFade);
            }
          }
        #endif
      #endif
      // Distance LOD: high-frequency layers are sub-pixel (and alias) far away, so skip them there
      float mfDist = length(cameraPosition - vMfWorldPos);
      float mfMacro = mfNoise3(vMfWorldPos * uMfMacroScale);
      float mfDetail = uMfDetail > 0.25 ? mfNoise3(vMfWorldPos * (uMfMacroScale * 3.1)) : 0.5;
      float mfBlend = (mfMacro * 0.68 + mfDetail * 0.32) - 0.5;
      diffuseColor.rgb *= (1.0 + mfBlend * uMfMacroStrength * 2.0);

      if (uMfGroundDamp > 0.001) {
        float dampMask = (1.0 - smoothstep(-0.2, 2.3, vMfWorldPos.y)) * uMfGroundDamp;
        float dampNoise = smoothstep(0.25, 0.78, uMfDetail > 0.25 ? mfNoise3(vMfWorldPos * 0.55) : 0.5);
        float damp = dampMask * (0.55 + 0.45 * dampNoise);
        // Darken damp limestone & add subtle olive-moss tint near base
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.68, 0.72, 0.62), damp * 0.75);
      }

      if (uMfRainStreaks > 0.001 && uMfDetail > 0.25) {
        float verticalFace = 1.0 - smoothstep(0.2, 0.65, abs(vMfWorldNormal.y));
        float streak = mfNoise3(vec3(vMfWorldPos.x * 1.45, vMfWorldPos.y * 0.18, vMfWorldPos.z * 1.45));
        float streakMask = smoothstep(0.54, 0.85, streak) * verticalFace * uMfRainStreaks;
        diffuseColor.rgb *= (1.0 - streakMask * 0.24);

        // Rust & damp timber runoff streaks directly beneath the 3 beam tiers (y ~ 7.6, 10.7, 13.8)
        float tier1 = smoothstep(7.6, 7.2, vMfWorldPos.y) * smoothstep(5.6, 7.3, vMfWorldPos.y);
        float tier2 = smoothstep(10.7, 10.3, vMfWorldPos.y) * smoothstep(8.8, 10.4, vMfWorldPos.y);
        float tier3 = smoothstep(13.8, 13.4, vMfWorldPos.y) * smoothstep(11.9, 13.5, vMfWorldPos.y);
        float tierMask = clamp(tier1 + tier2 + tier3, 0.0, 1.0) * verticalFace * uMfRainStreaks;
        if (tierMask > 0.01 && mfDist < 55.0 && uMfDetail > 0.75) {
          float rustNoise = smoothstep(0.42, 0.82, mfNoise3(vec3(vMfWorldPos.x * 2.6, vMfWorldPos.y * 0.35, vMfWorldPos.z * 2.6)));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.76, 0.64, 0.52), tierMask * rustNoise * 0.45);
        }
      }

      ${
        heightFog
          ? `if (uMfWetRuts > 0.001) {
        // Standing water: darker, only on near-flat ground and growing with the weather's wetness
        float mfPudN = mfNoise3(vMfWorldPos * 0.32);
        float mfPud = smoothstep(0.6 - uMfWetness * 0.18, 0.84 - uMfWetness * 0.1, mfPudN) * smoothstep(0.82, 0.97, vMfWorldNormal.y) * uMfWetness;
        diffuseColor.rgb *= 1.0 - mfPud * 0.42 * uMfWetRuts;
      }`
          : ''
      }

      if (uMfEdgeWear > 0.001) {
        // Subtle weathered pale limestone edge highlight & porous micro-pitting contrast
        float pore = (mfDist < 24.0 && uMfDetail > 0.75) ? (mfNoise3(vMfWorldPos * 14.0) - 0.5) * (1.0 - smoothstep(14.0, 24.0, mfDist)) : 0.0;
        float topWeather = smoothstep(0.35, 0.9, vMfWorldNormal.y) * uMfEdgeWear;
        diffuseColor.rgb *= (1.0 + pore * 0.09 * uMfEdgeWear + topWeather * 0.08);

        // Local-space arris abrasion (pale worn edges on instanced unit 1x1x1 blocks, zero extra geometry)
        vec3 mfAbsL = abs(vMfLocalPos);
        float mfEdge = smoothstep(0.41, 0.495, max(min(mfAbsL.x, mfAbsL.y), max(min(mfAbsL.y, mfAbsL.z), min(mfAbsL.x, mfAbsL.z))));
        diffuseColor.rgb *= (1.0 + mfEdge * 0.09 * uMfEdgeWear);

        // Richer Lutetian limestone ochre vs cool grey variation
        float mfOchre = smoothstep(0.38, 0.78, uMfDetail > 0.25 ? mfNoise3(vMfWorldPos * 0.36 + vec3(2.1, 0.5, 7.3)) : 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 1.01, 0.85), mfOchre * 0.58 * uMfEdgeWear);
        #ifdef USE_INSTANCING_COLOR
          // Accentuate contrast between older darkened blocks and lighter repaired limestone blocks
          float mfInstLum = dot(vColor.rgb, vec3(0.299, 0.587, 0.114));
          float mfContrast = mix(0.84, 1.16, smoothstep(0.58, 0.92, mfInstLum));
          diffuseColor.rgb *= mix(1.0, mfContrast, 0.65 * uMfEdgeWear);
        #endif

        // Ochre-grey European limestone lichen (Caloplaca) on sun/rain-exposed top faces & cornice
        if (topWeather > 0.01 && mfDist < 45.0 && uMfDetail > 0.75) {
          float lichenPatch = smoothstep(0.62, 0.84, mfNoise3(vMfWorldPos * 2.4 + vec3(4.2, 0.0, 1.7)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66, 0.62, 0.44), lichenPatch * topWeather * 0.38);
        }

        // Pale weathered mineral & bird-roost streaks near the top of the 16 pillars (y ~ 13.5..14.4)
        float capZone = smoothstep(13.3, 14.25, vMfWorldPos.y) * (1.0 - smoothstep(0.3, 0.75, abs(vMfWorldNormal.y)));
        if (capZone > 0.01 && mfDist < 60.0 && uMfDetail > 0.75) {
          float capStreak = smoothstep(0.55, 0.85, mfNoise3(vec3(vMfWorldPos.x * 3.2, vMfWorldPos.y * 0.45, vMfWorldPos.z * 3.2)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.77, 0.72), capZone * capStreak * 0.28 * uMfEdgeWear);
        }
      }

      ${
        heightFog
          ? `// Aspect-dependent weathering: sunlit/south side drier & warmer, north/shaded side darker & damper
            float mfSunAspect = dot(vMfWorldNormal, normalize(uMfSunDir));
            float mfNorthMask = smoothstep(0.25, -0.55, mfSunAspect);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.84, 0.87, 0.80), mfNorthMask * 0.32 * uMfGroundDamp);
            // Global rain-wetness darkening (stronger in Overcast / Fog)
            float mfRainDark = uMfWetness * smoothstep(0.15, 0.85, mfNoise3(vMfWorldPos * 0.28));
            diffuseColor.rgb *= (1.0 - mfRainDark * 0.14 * uMfGroundDamp);
            // Moss: soft cushions that gather in the dark joints and on damp, shaded, low stone. Three noise scales
            // (zone / clump / speckle) break it up so it never fills a whole block with one flat colour.
            float mfStoneLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            float mfMossZone = uMfDetail > 0.25 ? mfNoise3(vMfWorldPos * 0.7 + vec3(8.1, 1.3, 3.7)) : 0.0;
            float mfMossClump = uMfDetail > 0.25 ? mfNoise3(vMfWorldPos * 3.3 + vec3(2.7, 9.4, 5.1)) : 0.5;
            float mfMossFine = (mfDist < 32.0 && uMfDetail > 0.75) ? mfNoise3(vMfWorldPos * 11.0) : 0.5;
            float mfMossCrev = mix(0.45, 1.0, 1.0 - smoothstep(0.12, 0.42, mfStoneLum));
            float mfMossMask = smoothstep(0.4, 0.78, mfMossZone) * smoothstep(0.3, 0.62, mfMossClump * 0.65 + mfMossFine * 0.35) * mfMossCrev;
            float mfMossLow = mix(0.2, 1.0, 1.0 - smoothstep(0.4, 3.6, vMfWorldPos.y));
            float mfMossDamp = mix(0.3, 1.0, mfNorthMask) * (0.35 + uMfWetness * 0.9);
            float mfMoss = clamp(mfMossMask * mfMossLow * mfMossDamp * uMfGroundDamp * 1.0, 0.0, 0.62);
            // Dull olive that keeps the stone's own brightness variation instead of a flat paint
            vec3 mfMossCol = mix(vec3(0.15, 0.19, 0.09), vec3(0.30, 0.33, 0.15), mfMossFine) * (0.6 + 1.1 * mfStoneLum);
            diffuseColor.rgb = mix(diffuseColor.rgb, mfMossCol, mfMoss);`
          : ''
      }

      if (uMfArchGrime > 0.001) {
        float verticalFace = 1.0 - smoothstep(0.25, 0.7, abs(vMfWorldNormal.y));
        float grimeNoise = 0.6 + 0.4 * mfNoise3(vMfWorldPos * 1.2);
        // Deep contact grime & rainwater shadow band right under the overhanging podium cornice (y ~ 4.0..4.62)
        float underCornice = smoothstep(4.65, 4.35, vMfWorldPos.y) * smoothstep(3.65, 4.3, vMfWorldPos.y) * verticalFace;
        // Damp mossy foot where the 16 pillars meet the upper stone courtyard deck (y ~ 4.6..5.45)
        float pillarFoot = smoothstep(5.45, 4.7, vMfWorldPos.y) * smoothstep(4.52, 4.72, vMfWorldPos.y) * verticalFace;
        float grime = clamp(underCornice * 0.55 + pillarFoot * 0.48, 0.0, 0.65) * grimeNoise * uMfArchGrime;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.56, 0.58, 0.50), grime);

        // Characteristic black soot plumes rising above the two entrance portal torch sconces (+Z)
        if (vMfWorldPos.z > 8.6 && vMfWorldPos.y > 2.1 && vMfWorldPos.y < 4.1) {
          float dLeft = abs(vMfWorldPos.x + 1.85);
          float dRight = abs(vMfWorldPos.x - 1.85);
          float sootDist = min(dLeft, dRight);
          float sootH = smoothstep(2.15, 2.55, vMfWorldPos.y) * smoothstep(4.05, 2.8, vMfWorldPos.y);
          float sootPlume = smoothstep(0.55, 0.04, sootDist) * sootH * verticalFace * uMfArchGrime;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.34, sootPlume * 0.78);
        }

        // Worn bright center traffic path & mossy dark corners on the entrance staircase (+Z)
        if (vMfWorldPos.z > 5.2 && vMfWorldPos.z < 12.2 && abs(vMfWorldPos.x) < 1.75 && vMfWorldPos.y < 4.75) {
          float treadFace = smoothstep(0.55, 0.9, vMfWorldNormal.y);
          float centerWear = exp(-vMfWorldPos.x * vMfWorldPos.x * 1.35) * treadFace;
          float cornerDirt = smoothstep(0.95, 1.55, abs(vMfWorldPos.x)) * grimeNoise;
          diffuseColor.rgb *= (1.0 + centerWear * 0.14 * uMfArchGrime);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.58, 0.62, 0.52), cornerDirt * 0.45 * uMfArchGrime);
        }
      }

      if (uMfLayeredRust > 0.001) {
        // Layered wrought-iron rust patina: warm matte oxide in pits vs dark forged iron
        float rustN = smoothstep(0.38, 0.78, mfNoise3(vMfWorldPos * 3.8 + vec3(1.4, 2.7, 0.3)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.17, 0.09), rustN * 0.55 * uMfLayeredRust);
      }

      if (uMfWeatheredWood > 0.001) {
        // Sun-bleached silver-grey patina on top faces of outdoor medieval oak vs dark damp underside
        float topSun = smoothstep(0.25, 0.85, vMfWorldNormal.y) * uMfWeatheredWood;
        float bottomDamp = smoothstep(-0.2, -0.8, vMfWorldNormal.y) * uMfWeatheredWood;
        float grainVar = 0.65 + 0.35 * mfNoise3(vMfWorldPos * 3.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.44, 0.40), topSun * 0.42 * grainVar);
        diffuseColor.rgb *= (1.0 - bottomDamp * 0.32);
      }`,
    );

    // Fragment: roughness modulation for damp stone, wet road ruts & historical repair contrast
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      float mfRoughNoise = mfNoise3(vMfWorldPos * (uMfMacroScale * 1.4)) - 0.5;
      roughnessFactor = clamp(roughnessFactor + mfRoughNoise * uMfMacroStrength * 0.9, 0.18, 1.0);
      #ifdef USE_INSTANCING_COLOR
        // Lighter "repaired" blocks feel slightly crisper; darker older blocks rougher
        float mfBlockLum = dot(vColor.rgb, vec3(0.299, 0.587, 0.114));
        roughnessFactor = clamp(roughnessFactor + (0.78 - mfBlockLum) * 0.25, 0.24, 1.0);
      #endif
      if (uMfGroundDamp > 0.001) {
        float dampR = (1.0 - smoothstep(-0.2, 1.8, vMfWorldPos.y)) * uMfGroundDamp;
        roughnessFactor = clamp(roughnessFactor - dampR * 0.22, 0.18, 1.0);
        ${
          heightFog
            ? `float mfWetR = uMfWetness * smoothstep(0.15, 0.85, mfNoise3(vMfWorldPos * 0.28));
              roughnessFactor = clamp(roughnessFactor - mfWetR * 0.26 * uMfGroundDamp, 0.18, 1.0);`
            : ''
        }
      }
      if (uMfLayeredRust > 0.001) {
        float rustR = smoothstep(0.38, 0.78, mfNoise3(vMfWorldPos * 3.8 + vec3(1.4, 2.7, 0.3)));
        roughnessFactor = clamp(roughnessFactor + rustR * 0.34 * uMfLayeredRust, 0.28, 1.0);
      }
      if (uMfWetRuts > 0.001) {
${
          heightFog
            ? `float puddle = smoothstep(0.6 - uMfWetness * 0.18, 0.84 - uMfWetness * 0.1, mfNoise3(vMfWorldPos * 0.32)) * smoothstep(0.82, 0.97, vMfWorldNormal.y) * uMfWetness;
          // Water surface: almost mirror-smooth, so the sky-driven IBL reflects in it
          roughnessFactor = mix(roughnessFactor, 0.035, clamp(puddle * uMfWetRuts * 1.25, 0.0, 0.95));`
            : `float puddle = smoothstep(0.56, 0.82, mfNoise3(vMfWorldPos * 0.32));
          roughnessFactor = clamp(roughnessFactor - puddle * uMfWetRuts * 0.42, 0.16, 1.0);`
        }
      }`,
    );

    // Fragment: high-frequency limestone micro-grain normal perturbation up close (< 22m)
    if (detailGrain > 0.001) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          float mfCamDist = length(cameraPosition - vMfWorldPos);
          if (mfCamDist < 22.0) {
            float fade = 1.0 - smoothstep(14.0, 22.0, mfCamDist);
            float g0 = mfNoise3(vMfWorldPos * 22.0);
            float gx = mfNoise3(vMfWorldPos * 22.0 + vec3(0.08, 0.0, 0.0)) - g0;
            float gy = mfNoise3(vMfWorldPos * 22.0 + vec3(0.0, 0.08, 0.0)) - g0;
            float gz = mfNoise3(vMfWorldPos * 22.0 + vec3(0.0, 0.0, 0.08)) - g0;
            normal = normalize(normal + vec3(gx, gy, gz) * uMfDetailGrain * fade);
          }
        }`,
      );
    }

    // Fragment: valley height-fog pooling below the Butte de Montfaucon
    if (heightFog) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `#ifdef USE_FOG
          #ifdef FOG_EXP2
            float mfHeightTerm = exp(-max(0.0, vMfWorldPos.y - uHeightFogBase) * uHeightFogFalloff);
            float mfEffectiveDensity = fogDensity + uHeightFogDensity * mfHeightTerm;
            float fogFactor = 1.0 - exp( - mfEffectiveDensity * mfEffectiveDensity * vFogDepth * vFogDepth );
            // Aerial perspective: everything beyond ~95 m fades into the horizon, so a far city reads as far
            fogFactor = max(fogFactor, (1.0 - exp(-max(0.0, vFogDepth - 95.0) * 0.0052)) * 0.88);
          #else
            float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
          #endif
          ${
            cloudShadows
              ? `{
            vec2 mfCp = vMfWorldPos.xz * 0.035 + vec2(uMfTime * 0.9, uMfTime * 0.35);
            float mfCn = mfNoise3(vec3(mfCp, 0.0)) * 0.65 + mfNoise3(vec3(mfCp * 2.3, 3.0)) * 0.35;
            gl_FragColor.rgb *= 1.0 - smoothstep(0.52, 0.78, mfCn) * uMfCloudShadow;
          }`
              : ''
          }
          // Forward-scattered sun glow inside the fog: bright halo when looking toward the sun
          vec3 mfViewDir = normalize(vMfWorldPos - cameraPosition);
          float mfSunDot = max(dot(mfViewDir, uMfSunDir), 0.0);
          float mfPhase = pow(mfSunDot, 5.0) * 0.35 + pow(mfSunDot, 40.0) * 0.9;
          vec3 mfFogCol = fogColor + uMfSunFogColor * (mfPhase * uMfSunFogStrength);
          gl_FragColor.rgb = mix( gl_FragColor.rgb, mfFogCol, fogFactor );
        #endif`,
      );
    }
  };

  material.customProgramCacheKey = () =>
    `mf-realism-${macroScale}-${macroStrength}-${groundDampness}-${rainStreaks}-${detailGrain}-${edgeWear}-${architecturalGrime}-${weatheredWood}-${parallaxDepth}-${layeredRust}-${wetRuts}-${cloudShadows ? 1 : 0}-${heightFog ? 1 : 0}`;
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
        shader.uniforms.uMfSunDir = heightFog.uSunDir;
        shader.uniforms.uMfSunFogColor = heightFog.uSunFogColor;
        shader.uniforms.uMfSunFogStrength = heightFog.uSunFogStrength;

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
            uniform float uHeightFogFalloff;
            uniform vec3 uMfSunDir;
            uniform vec3 uMfSunFogColor;
            uniform float uMfSunFogStrength;`,
          )
          .replace(
            '#include <fog_fragment>',
            `#ifdef USE_FOG
              #ifdef FOG_EXP2
                float mfHeightTerm = exp(-max(0.0, vMfFogWorldPos.y - uHeightFogBase) * uHeightFogFalloff);
                float mfEffectiveDensity = fogDensity + uHeightFogDensity * mfHeightTerm;
                float fogFactor = 1.0 - exp( - mfEffectiveDensity * mfEffectiveDensity * vFogDepth * vFogDepth );
                fogFactor = max(fogFactor, (1.0 - exp(-max(0.0, vFogDepth - 95.0) * 0.0052)) * 0.88);
              #else
                float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
              #endif
              vec3 mfViewDir = normalize(vMfFogWorldPos - cameraPosition);
              float mfSunDot = max(dot(mfViewDir, uMfSunDir), 0.0);
              float mfPhase = pow(mfSunDot, 5.0) * 0.35 + pow(mfSunDot, 40.0) * 0.9;
              vec3 mfFogCol = fogColor + uMfSunFogColor * (mfPhase * uMfSunFogStrength);
              gl_FragColor.rgb = mix( gl_FragColor.rgb, mfFogCol, fogFactor );
            #endif`,
          );
      };
      mat.customProgramCacheKey = () => 'mf-height-fog-only-sun';
      mat.userData.mfHeightFogPatched = true;
      mat.needsUpdate = true;
    }
  });
}
