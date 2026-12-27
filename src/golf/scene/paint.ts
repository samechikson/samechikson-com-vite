// Paints the hole from above. The terrain uses it as a texture and the HUD
// uses the same canvas as its course map.

import {
  BOUNDS,
  DRY_PATCHES,
  GREEN,
  PATHS,
  isMown,
  seededRandom,
  surfaceAt,
  trees,
} from "../game/course";
import type { Surface } from "../game/course";

type RGB = [number, number, number];

const COLORS: Record<Surface, RGB> = {
  tee: [104, 176, 72],
  fairway: [86, 158, 60],
  rough: [52, 112, 44],
  fringe: [74, 146, 58],
  green: [112, 192, 88],
  sand: [226, 208, 152],
  water: [44, 84, 92],
  out: [44, 96, 40],
};

function paint(
  minX: number,
  minD: number,
  width: number,
  depth: number,
  perYard: number
) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * perYard);
  canvas.height = Math.round(depth * perYard);
  const context = canvas.getContext("2d")!;
  const image = context.createImageData(canvas.width, canvas.height);
  const random = seededRandom(7);

  for (let py = 0; py < canvas.height; py++) {
    // The top row of the canvas is the far end of the hole.
    const d = minD + depth - (py + 0.5) / perYard;
    for (let px = 0; px < canvas.width; px++) {
      const x = minX + (px + 0.5) / perYard;
      let surface = surfaceAt(x, -d);
      if (surface === "out" && isMown(x, d)) surface = "fairway";
      const color = COLORS[surface];
      let shade = 1 + (random() - 0.5) * (surface === "rough" ? 0.16 : 0.07);
      // Mowing patterns: bands on the fairway, checks on the green.
      if (surface === "fairway" || surface === "tee") {
        shade *= Math.floor((d + x * 0.35) / 9) % 2 ? 1.05 : 0.95;
      } else if (surface === "green") {
        const check = Math.floor((x + d) / 3) + Math.floor((x - d) / 3);
        shade *= check % 2 ? 1.03 : 0.97;
      }
      const i = (py * canvas.width + px) * 4;
      image.data[i] = color[0] * shade;
      image.data[i + 1] = color[1] * shade;
      image.data[i + 2] = color[2] * shade;
      image.data[i + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return { canvas, context };
}

/** The green again at a finer scale, for when the camera is down on it. */
export const GREEN_PATCH = {
  minX: GREEN.x - 32,
  minD: GREEN.d - 32,
  size: 64,
};

export const greenMap = paint(
  GREEN_PATCH.minX,
  GREEN_PATCH.minD,
  GREEN_PATCH.size,
  GREEN_PATCH.size,
  8
).canvas;

const MAP_SCALE = 2;
const course = paint(
  BOUNDS.minX,
  BOUNDS.minD,
  BOUNDS.maxX - BOUNDS.minX,
  BOUNDS.maxD - BOUNDS.minD,
  MAP_SCALE
);
{
  const { context } = course;
  const at = (x: number, d: number): [number, number] => [
    (x - BOUNDS.minX) * MAP_SCALE,
    (BOUNDS.maxD - d) * MAP_SCALE,
  ];
  for (const { x, d, rx, rd, rot } of DRY_PATCHES) {
    for (const size of [1, 0.75, 0.5]) {
      context.fillStyle = "rgba(168, 150, 92, 0.2)";
      context.beginPath();
      const [px, py] = at(x, d);
      context.ellipse(
        px,
        py,
        rx * size * MAP_SCALE,
        rd * size * MAP_SCALE,
        rot,
        0,
        Math.PI * 2
      );
      context.fill();
    }
  }
  context.strokeStyle = "#cfc6ad";
  context.lineWidth = 2.5 * MAP_SCALE;
  context.lineJoin = context.lineCap = "round";
  for (const path of PATHS) {
    context.beginPath();
    path.forEach(([x, d]) => context.lineTo(...at(x, d)));
    context.stroke();
  }
}
// Baked tree shadows, falling away from the sun.
course.context.fillStyle = "rgba(10, 34, 20, 0.45)";
for (const tree of trees) {
  const px = (tree.x - BOUNDS.minX) * MAP_SCALE;
  const py = (BOUNDS.maxD + tree.z) * MAP_SCALE;
  course.context.beginPath();
  course.context.ellipse(
    px + tree.radius,
    py - tree.radius * 0.5,
    tree.radius * 1.2,
    tree.radius * 0.9,
    -0.45,
    0,
    Math.PI * 2
  );
  course.context.fill();
}
export const courseMap = course.canvas;
