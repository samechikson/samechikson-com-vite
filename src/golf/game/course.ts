// The hole being played: its land, surfaces and trees, worked out from a layout
// in courses/. The exports marked `let` change when loadHole() runs, and nothing
// here works until it has.

import { smoothstep } from "./layout";
import type { Ellipse, Layout, Point } from "./layout";
import { SHAPES } from "./treeShape";

export type Surface =
  | "tee"
  | "fairway"
  | "rough"
  | "fringe"
  | "green"
  | "sand"
  | "water"
  | "out";

export const CELL = 1; // fine enough to show the lip of a bunker
export const WATER_LEVEL = -2.2;
const OUT_OF_BOUNDS = 75; // yards from the line of play

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

type Shape = {
  points: Point[];
  minX: number;
  maxX: number;
  minD: number;
  maxD: number;
};

/** Rounds the corners of an outline and notes its extent. */
function outline(corners: Point[], rounds = 2): Shape {
  let points = corners;
  for (let i = 0; i < rounds; i++) {
    points = points.flatMap(([ax, ad], j) => {
      const [bx, bd] = points[(j + 1) % points.length];
      return [
        [ax * 0.75 + bx * 0.25, ad * 0.75 + bd * 0.25],
        [ax * 0.25 + bx * 0.75, ad * 0.25 + bd * 0.75],
      ] as Point[];
    });
  }
  const xs = points.map((p) => p[0]);
  const ds = points.map((p) => p[1]);
  return {
    points,
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minD: Math.min(...ds),
    maxD: Math.max(...ds),
  };
}

function inside({ points, minX, maxX, minD, maxD }: Shape, x: number, d: number) {
  if (x < minX || x > maxX || d < minD || d > maxD) return false;
  let result = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ad] = points[i];
    const [bx, bd] = points[j];
    if (ad > d !== bd > d && x < ((bx - ax) * (d - ad)) / (bd - ad) + ax) {
      result = !result;
    }
  }
  return result;
}

function segmentDistance(a: Point, b: Point, x: number, d: number) {
  const vx = b[0] - a[0];
  const vd = b[1] - a[1];
  const along = ((x - a[0]) * vx + (d - a[1]) * vd) / (vx * vx + vd * vd);
  const t = Math.min(1, Math.max(0, along));
  return Math.hypot(x - a[0] - vx * t, d - a[1] - vd * t);
}

/** Yards from the edge of a shape: negative inside, capped at `far` outside. */
function edgeDistance(shape: Shape, x: number, d: number, far: number) {
  if (
    x < shape.minX - far ||
    x > shape.maxX + far ||
    d < shape.minD - far ||
    d > shape.maxD + far
  ) {
    return far;
  }
  let best = Infinity;
  const { points } = shape;
  for (let i = 0; i < points.length; i++) {
    const next = points[(i + 1) % points.length];
    best = Math.min(best, segmentDistance(points[i], next, x, d));
  }
  return inside(shape, x, d) ? -best : Math.min(best, far);
}

type Bunker = Shape & {
  /** Yards from the grass down to the floor. */
  depth: number;
  /** How far in from the edge the floor starts. */
  bank: number;
};

const DEEPEST_BUNKER = 1.3;

/** Sinks a bunker into the ground: the wider it is, the deeper. */
function dig(corners: Point[]): Bunker {
  const shape = outline(corners);
  let reach = 0; // from the edge to the spot furthest inside it
  for (let x = shape.minX; x <= shape.maxX; x += 0.5) {
    for (let d = shape.minD; d <= shape.maxD; d += 0.5) {
      reach = Math.max(reach, -edgeDistance(shape, x, d, 0));
    }
  }
  return {
    ...shape,
    depth: Math.min(DEEPEST_BUNKER, reach * 0.4),
    bank: Math.min(2.4, reach * 0.7),
  };
}

/** 0 at the middle of the ellipse, 1 on its edge. */
function ellipseDistance(e: Ellipse, x: number, d: number) {
  const dx = x - e.x;
  const dd = d - e.d;
  const c = Math.cos(e.rot);
  const s = Math.sin(e.rot);
  return Math.hypot((dx * c + dd * s) / e.rx, (dd * c - dx * s) / e.rd);
}

function lineDistance(x: number, d: number) {
  let best = Infinity;
  const { line } = HOLE;
  for (let i = 1; i < line.length; i++) {
    best = Math.min(best, segmentDistance(line[i - 1], line[i], x, d));
  }
  return best;
}

/** The spot on the line of play that is `reach` yards on from here. */
export function lineTarget(x: number, z: number, reach: number) {
  const { line } = HOLE;
  // Start from the nearest stretch of the line and walk toward the green.
  let start = 1;
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const away = segmentDistance(line[i - 1], line[i], x, -z);
    if (away < best) {
      best = away;
      start = i;
    }
  }
  for (let i = start; i < line.length; i++) {
    const [ax, ad] = line[i - 1];
    const [bx, bd] = line[i];
    if (Math.hypot(bx - x, bd + z) < reach) continue;
    for (let t = 0; t <= 1; t += 0.05) {
      const px = mix(ax, bx, t);
      const pd = mix(ad, bd, t);
      const ahead = i > start || (px - x) * (bx - ax) + (pd + z) * (bd - ad) > 0;
      if (ahead && Math.hypot(px - x, pd + z) >= reach) return { x: px, z: -pd };
    }
    return { x: bx, z: -bd };
  }
  return { x: HOLE.green.x, z: -HOLE.green.d };
}

const LIP = 0.3; // yards of grass that roll over into a bunker

/** The smooth shape of the land. */
function landHeight(x: number, z: number) {
  const d = -z;
  const { green, bounds } = HOLE;
  let h = HOLE.land(x, d);
  h = mix(HOLE.teeHeight, h, smoothstep(6, 30, Math.hypot(x, d)));

  const off = edgeDistance(greenEdge, x, d, 16);
  if (off < 16) {
    const surface = green.height + green.slope * (HOLE.land(x, d) - green.height);
    h = mix(surface, h, smoothstep(1, 16, off));
  }

  // Traced bunkers can touch the green or a lake, which have to stay whole.
  let dry = smoothstep(0, 2, off);

  for (const pond of HOLE.ponds) {
    const shore = smoothstep(0.75, 1.3, ellipseDistance(pond, x, d));
    h = mix(-5, h, shore);
    dry *= shore;
  }

  // Steep banks, so the water's edge is the shoreline as traced.
  for (const { shape, level } of lakes) {
    const edge = edgeDistance(shape, x, d, 4);
    if (edge < 0) h = level - 0.4 - 1.6 * smoothstep(0, 4, -edge);
    else if (edge < 4) h = mix(Math.max(h, level + 0.15), h, edge / 4);
    dry *= smoothstep(0, 2, edge);
  }

  // Settle to level at the edge of the map, where the backdrop takes over.
  const border = Math.min(
    x - bounds.minX,
    bounds.maxX - x,
    d - bounds.minD,
    bounds.maxD - d
  );
  h = mix(-0.3, h, smoothstep(0, 28, border));

  let sunk = 0;
  for (const bunker of bunkers) {
    const edge = edgeDistance(bunker, x, d, LIP);
    const down = 1 - smoothstep(-bunker.bank, LIP, edge);
    sunk = Math.max(sunk, bunker.depth * down);
  }
  return h - sunk * dry * smoothstep(0, 3, border);
}

export let HOLE: Layout;
export let COLS = 0;
export let ROWS = 0;
/** Terrain vertex heights, row by row starting behind the tee. */
export let heights = new Float32Array(0);
/** Lowest and highest points of the green. */
export let greenRange = { low: 0, high: 1 };
export let trees: Tree[] = [];

let fairways: Shape[] = [];
let neighbors: Shape[] = [];
let greenEdge: Shape;
let otherGreens: Shape[] = [];
let outside: Shape | null = null;
let bunkers: Bunker[] = [];
let lakes: { shape: Shape; level: number }[] = [];

/** Height of the low-poly mesh, so the ball sits on what is drawn. */
export function heightAt(x: number, z: number) {
  const u = Math.min(COLS - 1e-4, Math.max(0, (x - HOLE.bounds.minX) / CELL));
  const v = Math.min(ROWS - 1e-4, Math.max(0, (-z - HOLE.bounds.minD) / CELL));
  const c = Math.floor(u);
  const r = Math.floor(v);
  const fu = u - c;
  const fv = v - r;
  const i = r * (COLS + 1) + c;
  const a = heights[i];
  const b = heights[i + 1];
  const e = heights[i + COLS + 1];
  const f = heights[i + COLS + 2];
  // Same diagonal as the index buffer in Terrain.tsx.
  return fu + fv <= 1
    ? a + (b - a) * fu + (e - a) * fv
    : f + (e - f) * (1 - fu) + (b - f) * (1 - fv);
}

/** What you'd see looking down: the land, or the water where there's a pond. */
export function floorAt(x: number, z: number) {
  const lake = lakes.find(({ shape }) => inside(shape, x, -z));
  if (lake) return lake.level;
  const land = heightAt(x, z);
  return land < WATER_LEVEL && surfaceAt(x, z) === "water" ? WATER_LEVEL : land;
}

/** Slope of the smooth land, so putts don't kink at triangle edges. */
export function slopeAt(x: number, z: number) {
  const e = 0.4;
  return {
    x: (landHeight(x + e, z) - landHeight(x - e, z)) / (2 * e),
    z: (landHeight(x, z + e) - landHeight(x, z - e)) / (2 * e),
  };
}

export function surfaceAt(x: number, z: number): Surface {
  const d = -z;
  if (
    HOLE.ponds.some((pond) => ellipseDistance(pond, x, d) < 1.35) &&
    heightAt(x, z) < WATER_LEVEL
  ) {
    return "water";
  }
  if (lakes.some(({ shape }) => inside(shape, x, d))) return "water";
  const green = edgeDistance(greenEdge, x, d, 3);
  if (green < 0) return "green";
  if (outside && inside(outside, x, d)) return "out";
  if (bunkers.some((bunker) => inside(bunker, x, d))) return "sand";
  if (green < 2) return "fringe";
  if (Math.abs(x) < 4.5 && Math.abs(d) < 5.5) return "tee";
  if (fairways.some((fairway) => inside(fairway, x, d))) return "fairway";
  if (isOtherGreen(x, d)) return "fairway";
  if (lineDistance(x, d) > OUT_OF_BOUNDS) return "out";
  return neighbors.some((other) => inside(other, x, d)) ? "fairway" : "rough";
}

/** The rounded shapes on the ground, for painting. */
export const outlines = () => ({
  fairways,
  neighbors,
  otherGreens,
  greenEdge,
  bunkers,
  lakes,
  outside,
});

/** Another hole's green looks like one, but plays as fairway. */
function isOtherGreen(x: number, d: number) {
  return otherGreens.some((other) => inside(other, x, d));
}

export type Tree = {
  x: number;
  z: number;
  y: number;
  height: number;
  radius: number;
  kind: 0 | 1; // 0 pine, 1 broadleaf
  /** Which of the crowns in treeShape.ts it has. */
  shape: number;
  /** How far it's turned, in radians, so copies don't look alike. */
  turn: number;
};

export function seededRandom(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function plantTrees() {
  const { loneTrees, woods, treeHeight, clearance, number } = HOLE;
  const planted: Omit<Tree, "shape" | "turn">[] = loneTrees.map(
    ([x, d, height, radius]) => ({
      x,
      z: -d,
      y: heightAt(x, -d) - 0.2,
      height,
      radius,
      kind: 1,
    })
  );
  const random = seededRandom(17 + number);
  const [shortest, tallest] = treeHeight;
  for (const corners of woods) {
    const wood = outline(corners, 1);
    const area = (wood.maxX - wood.minX) * (wood.maxD - wood.minD);
    for (let tries = 0; tries < area / 5; tries++) {
      const x = mix(wood.minX, wood.maxX, random());
      const d = mix(wood.minD, wood.maxD, random());
      // Outlines trace the leaves, so trunks stand back from the edge.
      if (edgeDistance(wood, x, d, 1) > -4) continue;
      if (planted.some((t) => Math.hypot(t.x - x, -t.z - d) < 7.5)) continue;
      const kind = random() < 0.12 ? 0 : 1;
      const height = mix(shortest, tallest, random());
      const radius = kind === 0 ? height * 0.2 : 6 + random() * 1.5;
      if (clearance && lineDistance(x, d) < clearance + radius) continue;
      planted.push({ x, z: -d, y: heightAt(x, -d) - 0.2, height, radius, kind });
    }
  }
  const count = [0, 0];
  return planted.map((tree): Tree => {
    const i = count[tree.kind]++;
    return { ...tree, shape: i % SHAPES, turn: Math.floor(i / SHAPES) * 2.4 };
  });
}

/** Makes a layout the hole being played. */
export function loadHole(layout: Layout) {
  HOLE = layout;
  const { bounds } = HOLE;
  fairways = HOLE.fairways.map((corners) => outline(corners));
  neighbors = HOLE.neighbors.map((corners) => outline(corners));
  bunkers = HOLE.bunkers.map(dig);
  lakes = (HOLE.lakes ?? []).map(({ edge, level }) => ({
    shape: outline(edge),
    level,
  }));
  greenEdge = outline(HOLE.greenEdge);
  otherGreens = (HOLE.otherGreens ?? []).map((corners) => outline(corners));
  const { boundary } = HOLE;
  outside = boundary
    ? outline(
        [
          ...boundary,
          [bounds.maxX, boundary[boundary.length - 1][1]],
          [bounds.maxX, boundary[0][1]],
        ],
        0
      )
    : null;

  COLS = (bounds.maxX - bounds.minX) / CELL;
  ROWS = (bounds.maxD - bounds.minD) / CELL;
  heights = new Float32Array((COLS + 1) * (ROWS + 1));
  for (let r = 0; r <= ROWS; r++) {
    for (let c = 0; c <= COLS; c++) {
      heights[r * (COLS + 1) + c] = landHeight(
        bounds.minX + c * CELL,
        -(bounds.minD + r * CELL)
      );
    }
  }
  const onGreen = greenEdge.points.map(([x, d]) => landHeight(x, -d));
  greenRange = { low: Math.min(...onGreen), high: Math.max(...onGreen) };
  trees = plantTrees();
}
