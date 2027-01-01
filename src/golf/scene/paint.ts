// Paints the hole from above in flat color. The terrain uses it as a texture
// and the HUD uses the same canvas as its course map.

import { HOLE, WATER_LEVEL, heightAt, outlines, trees } from "../game/course";
import type { Point } from "../game/layout";
import * as color from "./palette";

type Brush = CanvasRenderingContext2D;

function trace(brush: Brush, points: Point[]) {
  brush.moveTo(...points[0]);
  for (const point of points) brush.lineTo(...point);
  brush.closePath();
}

function fill(brush: Brush, shapes: { points: Point[] }[], style: string) {
  brush.beginPath();
  for (const { points } of shapes) trace(brush, points);
  brush.fillStyle = style;
  brush.fill();
}

/** Mowing stripes, `width` yards wide, over whatever the shapes cover. */
function stripes(
  brush: Brush,
  shapes: { points: Point[] }[],
  style: string,
  width: number,
  lean: number
) {
  const { bounds } = HOLE;
  brush.save();
  brush.beginPath();
  for (const { points } of shapes) trace(brush, points);
  brush.clip();
  brush.fillStyle = style;
  const slant = (x: number) => x * lean;
  for (let d = bounds.minD - 100; d < bounds.maxD + 100; d += width * 2) {
    brush.beginPath();
    trace(brush, [
      [bounds.minX, d - slant(bounds.minX)],
      [bounds.maxX, d - slant(bounds.maxX)],
      [bounds.maxX, d + width - slant(bounds.maxX)],
      [bounds.minX, d + width - slant(bounds.minX)],
    ]);
    brush.fill();
  }
  brush.restore();
}

/** Long, hard-edged shadows, all filled at once so they never double up. */
function treeShadows(brush: Brush) {
  brush.beginPath();
  for (const { x, z, height, radius, kind } of trees) {
    const d = -z;
    // the way the light in Scene.tsx falls, per yard of height
    const at = (up: number): Point => [
      x + up * height * 0.62,
      d + up * height * 0.42,
    ];
    if (kind === 0) {
      const [tipX, tipD] = at(0.95);
      trace(brush, [
        [x + radius * 0.6, d - radius * 0.85],
        [tipX, tipD],
        [x - radius * 0.6, d + radius * 0.85],
      ]);
    } else {
      const [topX, topD] = at(0.6);
      trace(brush, [
        [x + 0.3, d - 0.4],
        [topX + 0.3, topD - 0.4],
        [topX - 0.3, topD + 0.4],
        [x - 0.3, d + 0.4],
      ]);
      brush.moveTo(topX + radius, topD);
      brush.arc(topX, topD, radius, 0, Math.PI * 2);
    }
  }
  brush.fillStyle = color.SHADE;
  brush.fill("nonzero");
}

/** The shade each bunker's lip throws onto the sand below it. */
function lipShadows(brush: Brush) {
  for (const { points, depth } of outlines().bunkers) {
    brush.save();
    brush.beginPath();
    trace(brush, points);
    brush.clip();
    // Everything but the sand the sun still reaches over the lip.
    brush.beginPath();
    trace(brush, points);
    trace(
      brush,
      points.map(([x, d]) => [x + depth * 0.62, d + depth * 0.42] as Point)
    );
    brush.fillStyle = color.SHADE;
    brush.fill("evenodd");
    brush.restore();
  }
}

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
  const brush = canvas.getContext("2d")!;
  // Draw in yards, with the far end of the hole at the top.
  brush.setTransform(
    perYard,
    0,
    0,
    -perYard,
    -minX * perYard,
    (minD + depth) * perYard
  );
  const { fairways, neighbors, otherGreens, greenEdge, bunkers, lakes, outside } =
    outlines();

  brush.fillStyle = color.LAND;
  brush.fillRect(minX, minD, width, depth);
  if (outside) fill(brush, [outside], color.OUT);

  brush.lineJoin = brush.lineCap = "round";
  brush.strokeStyle = color.PATH;
  brush.lineWidth = 2.5;
  for (const path of HOLE.paths) {
    brush.beginPath();
    for (const point of path) brush.lineTo(...point);
    brush.stroke();
  }

  const mown = [...neighbors, ...fairways];
  fill(brush, mown, color.FAIRWAY);
  stripes(brush, mown, color.FAIRWAY_STRIPE, 9, 0.35);
  brush.fillStyle = color.FAIRWAY;
  brush.fillRect(-4.5, -5.5, 9, 11);

  const greens = [...otherGreens, greenEdge];
  brush.beginPath();
  for (const { points } of greens) trace(brush, points);
  brush.strokeStyle = color.FRINGE;
  brush.lineWidth = 4;
  brush.stroke();
  fill(brush, bunkers, color.SAND);
  lipShadows(brush);
  fill(brush, greens, color.GREEN);
  stripes(brush, greens, color.GREEN_STRIPE, 2.5, -0.5);

  // The land dips under each pond, so follow the shoreline that makes.
  for (const pond of HOLE.ponds) {
    const cos = Math.cos(pond.rot);
    const sin = Math.sin(pond.rot);
    const shore: Point[] = [];
    for (let i = 0; i < 48; i++) {
      const angle = (i / 48) * Math.PI * 2;
      const u = Math.cos(angle) * pond.rx;
      const v = Math.sin(angle) * pond.rd;
      const at = (out: number): Point => [
        pond.x + (u * cos - v * sin) * out,
        pond.d + (u * sin + v * cos) * out,
      ];
      let out = 0.75;
      while (out < 1.3) {
        const [x, d] = at(out);
        if (heightAt(x, -d) > WATER_LEVEL) break;
        out += 0.02;
      }
      shore.push(at(out));
    }
    fill(brush, [{ points: shore }], color.WATER);
  }

  fill(brush, lakes.map(({ shape }) => shape), color.WATER);

  treeShadows(brush);
  return canvas;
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
  return { minX, minD, size, map: paint(minX, minD, size, size, 24) };
}

const LONGEST = 4096; // pixels, as much as a phone will take

function paintCourse() {
  const { bounds } = HOLE;
  const width = bounds.maxX - bounds.minX;
  const depth = bounds.maxD - bounds.minD;
  const perYard = Math.min(8, LONGEST / Math.max(width, depth));
  return paint(bounds.minX, bounds.minD, width, depth, perYard);
}

let painted: {
  hole: typeof HOLE;
  course: HTMLCanvasElement;
  green: ReturnType<typeof paintGreen>;
} | null = null;

/** The pictures of the hole being played, painted the first time they're used. */
export function paintings() {
  if (painted?.hole !== HOLE) {
    painted = { hole: HOLE, course: paintCourse(), green: paintGreen() };
  }
  return painted;
}
