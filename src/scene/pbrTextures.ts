import * as THREE from 'three';

export interface ExternalPbrSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  armMap: THREE.Texture;
}

export interface ExternalTextureBundle {
  limestone: ExternalPbrSet;
  ground: ExternalPbrSet;
  road: ExternalPbrSet;
  wood: ExternalPbrSet;
  iron: ExternalPbrSet;
  parisWall: ExternalPbrSet;
  parisRoof: ExternalPbrSet;
  parisRampart: ExternalPbrSet;
  parisClay: ExternalPbrSet;
}

const TEXTURE_ROOT = '/textures';

function configureTexture(
  tex: THREE.Texture,
  colorSpace: THREE.ColorSpace,
  anisotropy: number,
): THREE.Texture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = colorSpace;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

async function loadMapSet(
  loader: THREE.TextureLoader,
  root: string,
  folder: string,
  prefix: string,
  anisotropy: number,
  repeat?: [number, number],
  onEachLoaded?: () => void,
): Promise<ExternalPbrSet> {
  const base = `${root}/${folder}/${prefix}`;
  const track = (url: string) =>
    loader.loadAsync(url).then((tex) => {
      onEachLoaded?.();
      return tex;
    });

  const [map, normalMap, armMap] = await Promise.all([
    track(`${base}_diff.webp`),
    track(`${base}_nor_gl.webp`),
    track(`${base}_arm.webp`),
  ]);

  configureTexture(map, THREE.SRGBColorSpace, anisotropy);
  configureTexture(normalMap, THREE.NoColorSpace, anisotropy);
  configureTexture(armMap, THREE.NoColorSpace, anisotropy);

  if (repeat) {
    for (const t of [map, normalMap, armMap]) t.repeat.set(repeat[0], repeat[1]);
  }

  return { map, normalMap, armMap };
}

/**
 * Loads CC0 scanned PBR sets from Poly Haven (stored locally in /public/textures).
 * Resolves to null when assets are unavailable so the scene keeps its procedural maps.
 */
export interface ExternalPbrLoadOptions {
  /** Use the 1K copies in /textures/1k (4x less VRAM & transfer) on mobile devices. */
  lowRes?: boolean;
}

export async function loadExternalPBRTextures(
  renderer: THREE.WebGLRenderer,
  options: ExternalPbrLoadOptions = {},
  onProgress?: (loaded: number, total: number) => void,
): Promise<ExternalTextureBundle | null> {
  const loader = new THREE.TextureLoader();
  const lowRes = options.lowRes === true;
  const root = lowRes ? `${TEXTURE_ROOT}/1k` : TEXTURE_ROOT;
  const anisotropy = Math.min(lowRes ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  const total = 27;
  let loaded = 0;
  const tick = () => {
    loaded += 1;
    onProgress?.(loaded, total);
  };

  try {
    // Distant Paris sets are native 1K (~0.8 MB each), so desktop and mobile share the same files
    const [limestone, ground, road, wood, iron, parisWall, parisRoof, parisRampart, parisClay] = await Promise.all([
      loadMapSet(loader, root, 'limestone', 'limestone', anisotropy, undefined, tick),
      loadMapSet(loader, `${TEXTURE_ROOT}/1k`, 'ground', 'ground', anisotropy, [56, 56], tick),
      loadMapSet(loader, `${TEXTURE_ROOT}/1k`, 'road', 'road', anisotropy, undefined, tick),
      loadMapSet(loader, root, 'wood', 'wood', anisotropy, undefined, tick),
      loadMapSet(loader, root, 'iron', 'iron', anisotropy, undefined, tick),
      loadMapSet(loader, TEXTURE_ROOT, 'paris_wall', 'paris_wall', Math.min(anisotropy, 4), [2, 2], tick),
      loadMapSet(loader, TEXTURE_ROOT, 'paris_roof', 'paris_roof', Math.min(anisotropy, 4), [3, 3], tick),
      loadMapSet(loader, TEXTURE_ROOT, 'paris_rampart', 'paris_rampart', Math.min(anisotropy, 4), [3, 1.4], tick),
      loadMapSet(loader, TEXTURE_ROOT, 'paris_clay', 'paris_clay', Math.min(anisotropy, 4), [3, 3], tick),
    ]);
    return { limestone, ground, road, wood, iron, parisWall, parisRoof, parisRampart, parisClay };
  } catch (error) {
    console.warn(
      '[Montfaucon] External PBR textures failed to load — keeping procedural maps.',
      error,
    );
    return null;
  }
}

export function disposeExternalPBRTextures(bundle: ExternalTextureBundle | null): void {
  if (!bundle) return;
  for (const set of [
    bundle.limestone,
    bundle.ground,
    bundle.road,
    bundle.wood,
    bundle.iron,
    bundle.parisWall,
    bundle.parisRoof,
    bundle.parisRampart,
    bundle.parisClay,
  ]) {
    set.map.dispose();
    set.normalMap.dispose();
    set.armMap.dispose();
  }
}

/**
 * Applies a scanned PBR set to a MeshStandardMaterial. Poly Haven ARM maps pack
 * AO (R), roughness (G) and metalness (B), matching Three.js channel expectations.
 */
export function applyExternalPbrToMaterial(
  material: THREE.MeshStandardMaterial,
  set: ExternalPbrSet,
  opts: { normalScale?: number; aoIntensity?: number; color?: number; metalness?: number } = {},
): void {
  material.map = set.map;
  material.normalMap = set.normalMap;
  material.normalScale.set(opts.normalScale ?? 0.9, opts.normalScale ?? 0.9);
  material.roughnessMap = set.armMap;
  material.aoMap = set.armMap;
  material.aoMapIntensity = opts.aoIntensity ?? 0.65;
  material.roughness = 1.0;
  if (opts.metalness !== undefined) {
    material.metalnessMap = set.armMap;
    material.metalness = opts.metalness;
  }
  if (opts.color !== undefined) {
    material.color.setHex(opts.color);
  }
  material.needsUpdate = true;
}
