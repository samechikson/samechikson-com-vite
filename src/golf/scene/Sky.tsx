import { useFrame } from "@react-three/fiber";
import React, { useMemo, useRef } from "react";
import * as THREE from "three";
import { canvasTexture, makeNoise } from "./textures";

export const HAZE = "#c6d6df";

const WIDTH = 2048;
const HEIGHT = 512;

// A painted backdrop: gradient, drifting clouds and wooded hills in the haze.
// The horizon is the bottom edge.
const backdrop = () =>
  canvasTexture(WIDTH, HEIGHT, (context) => {
    const noise = makeNoise(5, 32);
    // Clouds are soft, so paint the sky small and scale it up.
    const width = WIDTH / 2;
    const height = HEIGHT / 2;
    const small = document.createElement("canvas").getContext("2d")!;
    small.canvas.width = width;
    small.canvas.height = height;
    const image = small.createImageData(width, height);
    const top = [88, 138, 194];
    const low = [198, 214, 223];
    for (let y = 0; y < height; y++) {
      const up = 1 - y / height; // 0 at the horizon
      const mix = Math.pow(up, 0.62);
      for (let x = 0; x < width; x++) {
        // Clouds flatten out toward the horizon.
        const n = noise((x / width) * 32, (y / height) * 9 + up * up * 3, 5);
        const cloud =
          Math.min(1, Math.max(0, (n - 0.5) * 4.2)) *
          Math.min(1, up * 3.2) *
          0.85;
        const lit = 236 + (n - 0.55) * 70;
        const i = (y * width + x) * 4;
        for (let c = 0; c < 3; c++) {
          const sky = low[c] + (top[c] - low[c]) * mix;
          image.data[i + c] = sky + (lit + c * 3 - sky) * cloud;
        }
        image.data[i + 3] = 255;
      }
    }
    small.putImageData(image, 0, 0);
    context.imageSmoothingQuality = "high";
    context.drawImage(small.canvas, 0, 0, WIDTH, HEIGHT);

    const ridge = (
      base: number,
      size: number,
      waves: number,
      light: string,
      dark: string,
      seed: number
    ) => {
      const shape = makeNoise(seed, waves);
      for (let x = 0; x < WIDTH; x++) {
        const t = (x / WIDTH) * waves;
        const height = base + shape(t, 3, 5) * size;
        const slope = shape(t + 0.05, 3, 5) - shape(t, 3, 5);
        context.fillStyle = slope > 0 ? light : dark;
        context.globalAlpha = 1;
        context.fillRect(x, HEIGHT - height, 1, height);
      }
      // Haze settles in the low ground.
      const mist = context.createLinearGradient(
        0,
        HEIGHT - base - size,
        0,
        HEIGHT
      );
      mist.addColorStop(0, "rgba(198, 214, 223, 0)");
      mist.addColorStop(1, "rgba(198, 214, 223, 0.75)");
      context.fillStyle = mist;
      context.fillRect(0, HEIGHT - base - size, WIDTH, base + size);
    };
    ridge(18, 74, 16, "#a3b7c1", "#9db2be", 8);
    ridge(10, 46, 32, "#879f98", "#7f9890", 12);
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
      new THREE.MeshBasicMaterial({ color: "#588ac2", ...shared }),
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
