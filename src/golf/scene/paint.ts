// Paints the hole from above. The terrain uses it as a texture and the HUD
// uses the same canvas as its course map.

import {
  HOLE,
  isMown,
  isOtherGreen,
  seededRandom,
  surfaceAt,
  trees,
} from "../game/course";
import type { Surface } from "../game/course";
import { makeNoise } from "./textures";

type RGB = [number, number, number];

const COLORS: Record<Surface, RGB> = {
  tee: [98, 150, 58],
  fairway: [92, 146, 54],
  rough: [66, 112, 42],
  fringe: [84, 138, 52],
  green: [112, 168, 72],
  sand: [226, 212, 172],
  water: [44, 84, 92],
  out: [60, 102, 40],
};

const patches = makeNoise(4, 64);
const BLOCK = 4; // pixels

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

  // Working out the surface is slow, so do it on a coarse grid first and only
  // look closer in blocks that an edge runs through.
  const lookup = (px: number, py: number): Surface => {
    const x = minX + (px + 0.5) / perYard;
    const d = minD + depth - (py + 0.5) / perYard;
    if (isOtherGreen(x, d)) return "green";
    const surface = surfaceAt(x, -d);
    return surface === "out" && isMown(x, d) ? "fairway" : surface;
  };
  const columns = Math.ceil(canvas.width / BLOCK) + 1;
  const coarse: Surface[] = [];
  for (let row = 0; row <= Math.ceil(canvas.height / BLOCK); row++) {
    for (let column = 0; column < columns; column++) {
      coarse.push(lookup(column * BLOCK, row * BLOCK));
    }
  }

  for (let py = 0; py < canvas.height; py++) {
    // The top row of the canvas is the far end of the hole.
    const d = minD + depth - (py + 0.5) / perYard;
    for (let px = 0; px < canvas.width; px++) {
      const x = minX + (px + 0.5) / perYard;
      const cell =
        Math.floor(py / BLOCK) * columns + Math.floor(px / BLOCK);
      let surface = coarse[cell];
      if (
        surface !== coarse[cell + 1] ||
        surface !== coarse[cell + columns] ||
        surface !== coarse[cell + columns + 1]
      ) {
        surface = lookup(px, py);
      }
      const color = COLORS[surface];
      // Uneven growth: broad patches, plus a finer mottle in the rough.
      const long = surface === "rough" || surface === "out";
      let shade = 0.88 + patches(x / 17 + 32, d / 17 + 8, 2) * 0.24;
      if (long) shade *= 0.8 + patches(x / 2.4 + 60, d / 2.4 + 20, 2) * 0.4;
      // Mowing patterns: bands on the fairway, checks on the green.
      if (surface === "fairway" || surface === "tee") {
        shade *= Math.floor((d + x * 0.35) / 9) % 2 ? 1.045 : 0.955;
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
  // Soften the stair steps where one surface meets another.
  context.globalAlpha = 0.5;
  for (const [ox, oy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    context.drawImage(canvas, ox, oy);
  }
  context.globalAlpha = 1;
  return { canvas, context };
}

/** The green again at a finer scale, for when the camera is down on it. */
function paintGreen() {
  const xs = HOLE.greenEdge.map(([x]) => x);
  const ds = HOLE.greenEdge.map(([, d]) => d);
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [front, back] = [Math.min(...ds), Math.max(...ds)];
  const size = Math.max(64, right - left + 16, back - front + 16);
  const minX = (left + right - size) / 2;
  const minD = (front + back - size) / 2;
  return { minX, minD, size, map: paint(minX, minD, size, size, 16).canvas };
}

const MAP_SCALE = 4;
const SHADE = "14, 30, 16";

/** A soft round spot of color. */
function blob(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  strength: number
) {
  const fade = context.createRadialGradient(x, y, radius * 0.2, x, y, radius);
  fade.addColorStop(0, `rgba(${color}, ${strength})`);
  fade.addColorStop(1, `rgba(${color}, 0)`);
  context.fillStyle = fade;
  context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function paintCourse() {
  const { bounds, dryPatches, paths } = HOLE;
  const { canvas, context } = paint(
    bounds.minX,
    bounds.minD,
    bounds.maxX - bounds.minX,
    bounds.maxD - bounds.minD,
    MAP_SCALE
  );
  const at = (x: number, d: number): [number, number] => [
    (x - bounds.minX) * MAP_SCALE,
    (bounds.maxD - d) * MAP_SCALE,
  ];

  let random = seededRandom(17);
  for (const { x, d, rx, rd, rot } of dryPatches) {
    for (let i = 0; i < 46; i++) {
      const angle = random() * Math.PI * 2;
      const reach = Math.sqrt(random()) * 0.85;
      const u = Math.cos(angle) * reach * rx;
      const v = Math.sin(angle) * reach * rd;
      const [px, py] = at(
        x + u * Math.cos(rot) - v * Math.sin(rot),
        d + u * Math.sin(rot) + v * Math.cos(rot)
      );
      const radius = (1.5 + random() * 3) * MAP_SCALE;
      blob(context, px, py, radius, "160, 140, 86", 0.2);
    }
  }

  context.strokeStyle = "#cfc6ad";
  context.lineWidth = 2.5 * MAP_SCALE;
  context.lineJoin = context.lineCap = "round";
  for (const path of paths) {
    context.beginPath();
    path.forEach(([x, d]) => context.lineTo(...at(x, d)));
    context.stroke();
  }

  // Tree shadows, falling away from the sun: a soft pool with a dappled edge,
  // built from overlapping blobs.
  random = seededRandom(13);
  for (const tree of trees) {
    const radius = tree.radius * MAP_SCALE;
    const [left, top] = at(tree.x, -tree.z);
    const px = left + radius * 0.7;
    const py = top - radius * 0.35;
    blob(context, px, py, radius * 1.15, SHADE, 0.5);
    for (let i = 0; i < 12; i++) {
      const angle = random() * Math.PI * 2;
      const reach = radius * (0.5 + random() * 0.65);
      blob(
        context,
        px + Math.cos(angle) * reach,
        py + Math.sin(angle) * reach,
        radius * (0.16 + random() * 0.2),
        SHADE,
        0.32
      );
    }
  }
  return canvas;
}

let painted: {
  hole: number;
  course: HTMLCanvasElement;
  green: ReturnType<typeof paintGreen>;
} | null = null;

/** The pictures of the hole being played, painted the first time they're used. */
export function paintings() {
  if (painted?.hole !== HOLE.number) {
    painted = { hole: HOLE.number, course: paintCourse(), green: paintGreen() };
  }
  return painted;
}
