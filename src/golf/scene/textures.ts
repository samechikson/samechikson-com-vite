import * as THREE from "three";
import { seededRandom } from "../game/course";

/** Paints a canvas and wraps it as a smooth, mipmapped texture. */
export function canvasTexture(
  width: number,
  height: number,
  paint: (context: CanvasRenderingContext2D) => void
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d")!);
  return smoothTexture(canvas);
}

export function smoothTexture(canvas: HTMLCanvasElement) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Soft random noise from 0 to 1 that repeats every `period` units. */
export function makeNoise(seed: number, period: number) {
  const random = seededRandom(seed);
  const values = Float32Array.from({ length: period * period }, random);
  const at = (x: number, y: number) =>
    values[(y % period) * period + (x % period)];
  const smooth = (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const px = ((x0 % period) + period) % period;
    const py = ((y0 % period) + period) % period;
    const top = at(px, py) + (at(px + 1, py) - at(px, py)) * u;
    const low = at(px, py + 1) + (at(px + 1, py + 1) - at(px, py + 1)) * u;
    return top + (low - top) * v;
  };
  /** Several layers of noise, each half the size and strength of the last. */
  return (x: number, y: number, layers = 4) => {
    let sum = 0;
    let weight = 0.5;
    let total = 0;
    for (let i = 0; i < layers; i++) {
      sum += smooth(x, y) * weight;
      total += weight;
      weight /= 2;
      x *= 2;
      y *= 2;
    }
    return sum / total;
  };
}

/** A tile of grass blades, neutral in brightness so it can tint any color. */
export function grassTexture() {
  const size = 512;
  const texture = canvasTexture(size, size, (context) => {
    const random = seededRandom(21);
    context.fillStyle = "rgb(122, 122, 122)";
    context.fillRect(0, 0, size, size);
    context.lineCap = "round";
    for (let i = 0; i < 12000; i++) {
      const x = random() * size;
      const y = random() * size;
      const length = 7 + random() * 14;
      const lean = (random() - 0.5) * 9;
      const shade = Math.round(74 + random() * 112);
      context.strokeStyle = `rgba(${shade}, ${shade}, ${Math.round(shade * 0.88)}, 0.55)`;
      context.lineWidth = 1 + random() * 1.3;
      // Draw again past the edges so the tile has no seams.
      for (const ox of x < 12 ? [0, size] : x > size - 12 ? [0, -size] : [0]) {
        for (const oy of y < 22 ? [0, size] : [0]) {
          context.beginPath();
          context.moveTo(x + ox, y + oy);
          context.quadraticCurveTo(
            x + ox,
            y + oy - length * 0.6,
            x + ox + lean,
            y + oy - length
          );
          context.stroke();
        }
      }
    }
  });
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/**
 * A spray of leaves on a clear background. Clear pixels keep a leaf color, so
 * edges don't pick up a dark outline when the texture is scaled down.
 */
export function leafTexture(needles: boolean) {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  const random = seededRandom(needles ? 5 : 9);
  for (let i = 0; i < (needles ? 520 : 330); i++) {
    const angle = random() * Math.PI * 2;
    const reach = Math.pow(random(), 0.62) * size * 0.46;
    const depth = i / (needles ? 520 : 330); // later leaves sit on top and catch more light
    const shade = 0.42 + depth * 0.4 + random() * 0.28;
    context.fillStyle = `rgb(${Math.round(150 * shade)}, ${Math.round(
      196 * shade
    )}, ${Math.round(92 * shade)})`;
    context.save();
    context.translate(
      size / 2 + Math.cos(angle) * reach,
      size / 2 + Math.sin(angle) * reach
    );
    context.rotate(needles ? angle + (random() - 0.5) : random() * Math.PI);
    context.beginPath();
    if (needles) context.ellipse(0, 0, 15, 1.7, 0, 0, Math.PI * 2);
    else context.ellipse(0, 0, 8 + random() * 5, 4 + random() * 3, 0, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }
  const { data } = context.getImageData(0, 0, size, size);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 8) {
      data[i] = 112;
      data[i + 1] = 148;
      data[i + 2] = 68;
    }
  }
  const texture = new THREE.DataTexture(
    new Uint8Array(data.buffer),
    size,
    size
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
