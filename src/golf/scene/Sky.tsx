import { useFrame } from "@react-three/fiber";
import React, { useMemo, useRef } from "react";
import * as THREE from "three";
import { seededRandom } from "../game/course";
import { pixelTexture, retro } from "./retro";

export const HAZE = "#b9d3e2";

// A painted backdrop: gradient, clouds and two ridges of hills. The horizon
// is the bottom edge.
const backdrop = () =>
  pixelTexture(1024, 128, (context) => {
    const sky = context.createLinearGradient(0, 0, 0, 128);
    sky.addColorStop(0, "#2f6fb5");
    sky.addColorStop(0.6, "#7fb2dc");
    sky.addColorStop(1, HAZE);
    context.fillStyle = sky;
    context.fillRect(0, 0, 1024, 128);

    const random = seededRandom(5);
    for (let i = 0; i < 26; i++) {
      const cx = random() * 1024;
      const cy = 20 + random() * 62;
      const width = 24 + random() * 60;
      for (let j = 0; j < 26; j++) {
        const x = cx + (random() - 0.5) * width;
        const w = 6 + random() * 16;
        const y = cy - random() * 7;
        for (const wrap of [-1024, 0, 1024]) {
          context.fillStyle = "#c3d8e6";
          context.fillRect(Math.round(x + wrap), Math.round(y + 3), w, 3);
          context.fillStyle = "#eef5f8";
          context.fillRect(Math.round(x + wrap), Math.round(y), w, 3);
        }
      }
    }

    const ridge = (base: number, size: number, color: string, k: number) => {
      context.fillStyle = color;
      for (let x = 0; x < 1024; x++) {
        const t = (x / 1024) * Math.PI * 2;
        const h =
          base +
          size * Math.sin(t * k) +
          size * 0.6 * Math.sin(t * (k * 2 + 1) + 2) +
          size * 0.25 * Math.sin(t * 41);
        context.fillRect(x, Math.round(128 - h), 1, 128);
      }
    };
    ridge(12, 4, "#8fb0c0", 5);
    ridge(7, 2.4, "#6f9791", 8);
  });

function Sky() {
  const ref = useRef<THREE.Mesh>(null!);
  const material = useMemo(
    () =>
      retro(
        new THREE.MeshBasicMaterial({
          map: backdrop(),
          side: THREE.BackSide,
          fog: false,
          depthWrite: false,
        })
      ),
    []
  );
  const cap = useMemo(
    () =>
      retro(
        new THREE.MeshBasicMaterial({
          color: "#2f6fb5",
          side: THREE.BackSide,
          fog: false,
          depthWrite: false,
        })
      ),
    []
  );
  useFrame(({ camera }) => {
    ref.current.position.copy(camera.position);
    ref.current.position.y += 306; // bottom edge just under the horizon
  });

  return (
    <mesh ref={ref} material={material} renderOrder={-1} frustumCulled={false}>
      <cylinderGeometry args={[900, 900, 640, 32, 1, true]} />
      <mesh material={cap} position={[0, 319, 0]} renderOrder={-1}>
        <cylinderGeometry args={[900, 900, 1, 32]} />
      </mesh>
    </mesh>
  );
}

export default Sky;
