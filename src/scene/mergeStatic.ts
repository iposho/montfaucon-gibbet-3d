import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Collapses many static meshes under `root` into one mesh per (material, shadow flags, attribute
 * layout), baking their transforms relative to `root`. This turns hundreds of tiny draw calls
 * (tree twigs, chain links, rooftops) into a handful without changing the picture.
 *
 * - Primitive geometry groups are ignored (single-material meshes only).
 * - Subtrees flagged `userData.noMerge` (animated pivots, toggled figure groups, torch flames) and
 *   anything invisible, instanced, skinned, multi-material or mirrored are left untouched.
 * - Returns the newly created geometries so the caller can register them for disposal.
 */
export function mergeStaticByMaterial(root: THREE.Object3D): THREE.BufferGeometry[] {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const rel = new THREE.Matrix4();

  const buckets = new Map<string, THREE.Mesh[]>();

  const visit = (node: THREE.Object3D): void => {
    for (const child of node.children) {
      if (child.userData.noMerge || !child.visible) continue;
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        const geo = mesh.geometry as THREE.BufferGeometry;
        const mat = mesh.material;
        let ok =
          !(mesh as THREE.InstancedMesh).isInstancedMesh &&
          !(mesh as THREE.SkinnedMesh).isSkinnedMesh &&
          !Array.isArray(mat) &&
          !!geo?.attributes.position &&
          !geo.morphAttributes.position;
        if (ok) {
          for (const name in geo.attributes) {
            if ((geo.attributes[name] as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) {
              ok = false;
              break;
            }
          }
        }
        if (ok) {
          rel.multiplyMatrices(rootInv, mesh.matrixWorld);
          if (rel.determinant() < 0) ok = false; // mirrored: would flip winding when baked
        }
        if (ok) {
          const m = mat as THREE.Material;
          const key = [
            m.uuid,
            mesh.castShadow ? 1 : 0,
            mesh.receiveShadow ? 1 : 0,
            mesh.renderOrder,
            geo.index ? 'i' : 'n',
            Object.keys(geo.attributes).sort().join(','),
          ].join('|');
          let list = buckets.get(key);
          if (!list) buckets.set(key, (list = []));
          list.push(mesh);
        }
      }
      visit(child);
    }
  };
  visit(root);

  const created: THREE.BufferGeometry[] = [];
  for (const meshes of buckets.values()) {
    if (meshes.length < 2) continue;
    const baked: THREE.BufferGeometry[] = [];
    for (const mesh of meshes) {
      const g = mesh.geometry.clone();
      toFloat32Attributes(g);
      g.applyMatrix4(rel.multiplyMatrices(rootInv, mesh.matrixWorld));
      baked.push(g);
    }
    const merged = mergeGeometries(baked, false);
    baked.forEach((g) => g.dispose());
    if (!merged) continue;

    const first = meshes[0];
    const out = new THREE.Mesh(merged, first.material);
    out.castShadow = first.castShadow;
    out.receiveShadow = first.receiveShadow;
    out.renderOrder = first.renderOrder;
    root.add(out);
    created.push(merged);
    for (const mesh of meshes) mesh.parent?.remove(mesh);
  }
  return created;
}

/**
 * Meshopt/quantized glTF files arrive with Int16/Int8 attributes. Those cannot be transformed in place (values
 * would clamp) nor merged with Float32 geometry, so expand them to Float32 first.
 */
function toFloat32Attributes(geo: THREE.BufferGeometry): void {
  for (const name of Object.keys(geo.attributes)) {
    const attr = geo.getAttribute(name);
    if (!(attr instanceof THREE.BufferAttribute) || attr.array instanceof Float32Array) continue;
    const out = new Float32Array(attr.count * attr.itemSize);
    for (let i = 0; i < attr.count; i++) {
      for (let c = 0; c < attr.itemSize; c++) out[i * attr.itemSize + c] = attr.getComponent(i, c);
    }
    geo.setAttribute(name, new THREE.BufferAttribute(out, attr.itemSize));
  }
}
