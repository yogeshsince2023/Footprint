import * as THREE from "three";
import { getMaterialSpec } from "@sketchforge/materials";

const cache = new Map<string, THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>();

export function getThreeMaterial(
  materialId?: string,
  tintHex?: string,
): THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial {
  const key = `${materialId ?? "plaster_white"}::${tintHex ?? ""}`;
  const existing = cache.get(key);
  if (existing) return existing;

  const spec = getMaterialSpec(materialId);
  const color = new THREE.Color(tintHex ?? spec.color);

  let mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
  if (spec.physical.transmission && spec.physical.transmission > 0) {
    mat = new THREE.MeshPhysicalMaterial({
      color,
      roughness: spec.physical.roughness,
      metalness: spec.physical.metalness,
      transmission: spec.physical.transmission,
      transparent: true,
      opacity: spec.physical.opacity ?? 0.45,
      ior: 1.5,
    });
  } else {
    mat = new THREE.MeshStandardMaterial({
      color,
      roughness: spec.physical.roughness,
      metalness: spec.physical.metalness,
    });
  }

  cache.set(key, mat);
  return mat;
}
