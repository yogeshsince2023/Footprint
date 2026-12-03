"use client";

import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { Canvas } from "@react-three/fiber";
import { Environment, Grid, OrbitControls } from "@react-three/drei";
import { buildScene } from "@sketchforge/geometry";
import { useModelStore } from "@/store/modelStore";

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      // Materials are cached in materialsCache.ts; only dispose non-cached if needed
    }
  });
}

function HouseMesh() {
  const { model, selectElement } = useModelStore();

  const sceneGroup = useMemo(() => {
    if (!model) return null;
    return buildScene(model);
  }, [model]);

  useEffect(() => {
    return () => {
      if (sceneGroup) {
        disposeObject3D(sceneGroup);
      }
    };
  }, [sceneGroup]);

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

  return (
    <div className="relative h-full w-full bg-zinc-900">
      {!model ? (
        <div className="flex h-full items-center justify-center text-sm text-zinc-400">
          3D model preview will appear here.
        </div>
      ) : (
        <Canvas shadows camera={{ position: [12, 10, 12], fov: 45 }}>
          <color attach="background" args={["#181b22"]} />
          <ambientLight intensity={0.45} />
          <directionalLight
            position={[15, 22, 12]}
            intensity={1.6}
            castShadow
            shadow-mapSize-width={2048}
            shadow-mapSize-height={2048}
          />
          <Environment preset="city" />
          <Grid
            args={[40, 40]}
            cellSize={1}
            cellThickness={0.5}
            cellColor="#2e3440"
            sectionSize={5}
            sectionThickness={1}
            sectionColor="#434c5e"
            fadeDistance={45}
          />
          <HouseMesh />
          <OrbitControls makeDefault target={[4, 1.5, -3.5]} />
        </Canvas>
      )}
    </div>
  );
}
