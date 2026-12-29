import { useFrame } from "@react-three/fiber";
import React, { useMemo, useRef } from "react";
import * as THREE from "three";
import { seededRandom } from "../game/course";
import { HAZE, HILLS, SKY, WHITE } from "./palette";
import { canvasTexture } from "./textures";

const WIDTH = 4096;
const HEIGHT = 1024;

// A backdrop of flat shapes: sky, a few clouds and two rows of hills. The
// horizon is the bottom edge.
const backdrop = () =>
  canvasTexture(WIDTH, HEIGHT, (context) => {
    const random = seededRandom(4);
    const sky = context.createLinearGradient(0, HEIGHT, 0, HEIGHT * 0.45);
    sky.addColorStop(0, HAZE);
    sky.addColorStop(1, SKY);
    context.fillStyle = sky;
    context.fillRect(0, 0, WIDTH, HEIGHT);

    // Clouds are stacks of rounded bars.
    context.fillStyle = WHITE;
    for (let i = 0; i < 13; i++) {
      const x = 160 + ((i + random() * 0.6) / 13) * (WIDTH - 500);
      const y = HEIGHT * (0.42 + random() * 0.3);
      const width = 110 + random() * 130;
      const bars: [number, number, number][] = [
        [0, 0, width],
        [width * 0.18, -17, width * 0.5],
        [-width * 0.22, 17, width * 0.7],
      ];
      for (const [dx, dy, length] of bars) {
        context.beginPath();
        context.roundRect(x + dx, y + dy, length, 18, 9);
        context.fill();
      }
    }

    HILLS.forEach((color, row) => {
      const peaks = 22 + row * 9;
      const base = 46 - row * 20;
      const tall = 120 - row * 50;
      const heights = Array.from({ length: peaks }, () => base + random() * tall);
      context.beginPath();
      context.moveTo(0, HEIGHT);
      for (let i = 0; i <= peaks; i++) {
        const x = (i / peaks) * WIDTH;
        context.lineTo(x, HEIGHT - heights[i % peaks]);
        if (i < peaks) {
          const low = Math.min(heights[i], heights[(i + 1) % peaks]);
          context.lineTo(x + WIDTH / peaks / 2, HEIGHT - low * 0.55);
        }
      }
      context.lineTo(WIDTH, HEIGHT);
      context.fillStyle = color;
      context.fill();
    });
  });

function Sky() {
  const ref = useRef<THREE.Mesh>(null!);
  const [dome, cap] = useMemo(() => {
    const shared = {
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    } as const;
    return [
      new THREE.MeshBasicMaterial({ map: backdrop(), ...shared }),
      new THREE.MeshBasicMaterial({ color: SKY, ...shared }),
    ];
  }, []);
  useFrame(({ camera }) => {
    ref.current.position.copy(camera.position);
    ref.current.position.y += 306; // bottom edge just under the horizon
  });

  return (
    <mesh ref={ref} material={dome} renderOrder={-1} frustumCulled={false}>
      <cylinderGeometry args={[900, 900, 640, 64, 1, true]} />
      <mesh material={cap} position={[0, 319, 0]} renderOrder={-1}>
        <cylinderGeometry args={[900, 900, 1, 32]} />
      </mesh>
    </mesh>
  );
}

export default Sky;
