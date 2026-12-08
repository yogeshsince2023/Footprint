"use client";

import React, { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { Canvas } from "@react-three/fiber";
import { Bounds, ContactShadows, Environment, Lightformer, OrbitControls } from "@react-three/drei";
import { buildScene } from "@sketchforge/geometry";
import { useModelStore } from "@/store/modelStore";

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) obj.geometry?.dispose(); // materials are shared via materialsCache
  });
}

const CUT_TYPES = new Set(["roof", "parapet", "slab"]);

function HouseMesh({ cutaway }: { cutaway: boolean }) {
  const { model, selectElement } = useModelStore();

  const sceneGroup = useMemo(() => {
    if (!model) return null;
    const g = buildScene(model);
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    return g;
  }, [model]);

  useEffect(() => () => void (sceneGroup && disposeObject3D(sceneGroup)), [sceneGroup]);

  useEffect(() => {
    sceneGroup?.traverse((o) => {
      if (CUT_TYPES.has(o.userData?.elementType)) o.visible = !cutaway;
    });
  }, [sceneGroup, cutaway]);

  if (!sceneGroup) return null;
  return (
    <primitive
      object={sceneGroup}
      onClick={(e: { stopPropagation: () => void; object: { userData?: { elementId?: string } } }) => {
        e.stopPropagation();
        const id = e.object?.userData?.elementId;
        if (id) selectElement(id);
      }}
    />
  );
}

export function Viewport3D() {
  const model = useModelStore((s) => s.model);
  const [cutaway, setCutaway] = useState(false);
  // Refit the camera only when the building's extent changes, not on every material tweak.
  const fitKey = model ? `${model.walls.length}:${model.levels.length}:${model.walls[0]?.start.join(",")}` : "none";

  return (
    <div className="relative h-full w-full bg-gradient-to-b from-[#e9eef1] to-[#f4f0e6]">
      <Canvas shadows dpr={[1, 2]} camera={{ position: [14, 11, 14], fov: 38 }}>
        <hemisphereLight args={["#f6f1e4", "#b9b2a1", 0.55]} />
        <directionalLight
          position={[18, 26, 12]}
          intensity={2.1}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-left={-25}
          shadow-camera-right={25}
          shadow-camera-top={25}
          shadow-camera-bottom={-25}
          shadow-bias={-0.0004}
        />
        {/* Studio reflections built locally: no HDRI download, so the scene never waits on the network. */}
        <Environment resolution={256}>
          <Lightformer form="rect" intensity={2} position={[0, 10, 0]} scale={[20, 20, 1]} rotation-x={Math.PI / 2} />
          <Lightformer form="rect" intensity={1} color="#ffe9c9" position={[-12, 4, -6]} scale={[12, 6, 1]} />
          <Lightformer form="rect" intensity={0.8} color="#d6e6f2" position={[12, 3, 8]} scale={[12, 6, 1]} />
        </Environment>
        <Bounds key={fitKey} fit clip observe margin={1.25}>
          <HouseMesh cutaway={cutaway} />
        </Bounds>
        <ContactShadows position={[0, 0.001, 0]} opacity={0.35} scale={80} blur={2.4} far={20} />
        <mesh rotation-x={-Math.PI / 2} position={[0, -0.002, 0]} receiveShadow>
          <planeGeometry args={[400, 400]} />
          <meshStandardMaterial color="#e7e1d2" roughness={1} />
        </mesh>
        <OrbitControls makeDefault maxPolarAngle={Math.PI / 2.05} />
      </Canvas>
      <button
        onClick={() => setCutaway((c) => !c)}
        aria-pressed={cutaway}
        className={`absolute top-3 right-3 rounded-md border px-2.5 py-1 text-xs transition ${
          cutaway ? "border-ink bg-ink text-sheet" : "border-rule bg-sheet/90 text-ink-2 hover:border-ink hover:text-ink"
        }`}
      >
        {cutaway ? "Show roof" : "Cutaway"}
      </button>
      <div className="pointer-events-none absolute bottom-3 left-3 font-mono text-[10px] tracking-wide text-ink-3 uppercase">
        drag to orbit · scroll to zoom · right-drag to pan
      </div>
    </div>
  );
}
