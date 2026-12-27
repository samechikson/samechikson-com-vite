// The hole. One world unit is one yard, +x is right and -z runs from tee to
// green. Layout below is written as [x, d], where d is yards from the tee.
// Everything (terrain mesh, painted map, physics) reads from this file, so
// reshaping the hole only means editing the numbers here.

export type Surface =
  | "tee"
  | "fairway"
  | "rough"
  | "fringe"
  | "green"
  | "sand"
  | "water"
  | "out";

type Ellipse = { x: number; d: number; rx: number; rd: number; rot: number };

export const HOLE = { number: 1, par: 4, yards: 405 };

export const BOUNDS = { minX: -130, maxX: 190, minD: -44, maxD: 496 };
export const CELL = 4;
export const WATER_LEVEL = -2.2;

const CENTERLINE: [number, number][] = [
  [0, 0],
  [0, 120],
  [-4, 200],
  [6, 270],
  [34, 335],
  [62, 392],
];
const FAIRWAY = { start: 72, end: 368, halfWidth: 17 };
const OUT_OF_BOUNDS = 82; // yards from the centerline

export const GREEN = { x: 62, d: 392 };
export const LAKE: Ellipse = { x: 55, d: 274, rx: 25, rd: 47, rot: 0.25 };
const BUNKERS: Ellipse[] = [
  { x: -25, d: 243, rx: 7, rd: 13, rot: 0.15 },
  { x: 82, d: 377, rx: 6, rd: 9, rot: -0.7 },
  { x: 41, d: 394, rx: 5.5, rd: 10, rot: 0.1 },
];

// Offsets from the middle of the green. One is picked at random each round.
export const PINS: [number, number][] = [
  [5, -6],
  [-6, -3],
  [6, 5],
  [-4, 7],
];

const smoothstep = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** 0 at the middle of the ellipse, 1 on its edge. */
function ellipseDistance(e: Ellipse, x: number, d: number) {
  const dx = x - e.x;
  const dd = d - e.d;
  const c = Math.cos(e.rot);
  const s = Math.sin(e.rot);
  return Math.hypot((dx * c + dd * s) / e.rx, (dd * c - dx * s) / e.rd);
}

/** Yards outside the edge of the green (negative when on it). */
function greenDistance(x: number, d: number) {
  const dx = x - GREEN.x;
  const dd = d - GREEN.d;
  const a = Math.atan2(dd, dx);
  const radius = 15 + 2.4 * Math.sin(2 * a + 0.6) + 1.1 * Math.cos(3 * a);
  return Math.hypot(dx, dd) - radius;
}

function centerlineDistance(x: number, d: number) {
  let best = Infinity;
  for (let i = 1; i < CENTERLINE.length; i++) {
    const [ax, ad] = CENTERLINE[i - 1];
    const [bx, bd] = CENTERLINE[i];
    const vx = bx - ax;
    const vd = bd - ad;
    const t = Math.min(
      1,
      Math.max(0, ((x - ax) * vx + (d - ad) * vd) / (vx * vx + vd * vd))
    );
    best = Math.min(best, Math.hypot(x - ax - vx * t, d - ad - vd * t));
  }
  return best;
}

/** The point on the ideal line that is `d` yards up the hole. */
export function centerlineAt(d: number) {
  for (let i = 1; i < CENTERLINE.length; i++) {
    const [ax, ad] = CENTERLINE[i - 1];
    const [bx, bd] = CENTERLINE[i];
    if (d <= bd) return { x: mix(ax, bx, (d - ad) / (bd - ad)), z: -d };
  }
  return { x: GREEN.x, z: -GREEN.d };
}

/** The smooth shape of the land. */
function landHeight(x: number, z: number) {
  const d = -z;
  let h =
    1 +
    1.5 * Math.sin(x / 47 + 1) * Math.cos(d / 61) +
    0.8 * Math.sin(d / 29 + x / 40);

  h = mix(3.2, h, smoothstep(6, 34, Math.hypot(x, d))); // raised tee

  const dx = x - GREEN.x;
  const dd = d - GREEN.d;
  const green =
    2.4 +
    0.02 * dd + // back to front
    0.008 * dx +
    0.09 * Math.sin(dx / 4.5) * Math.cos(dd / 5.5);
  h = mix(green, h, smoothstep(1, 16, greenDistance(x, d)));

  for (const bunker of BUNKERS) {
    const e = ellipseDistance(bunker, x, d);
    if (e < 1.2) h -= 0.8 * (1 - smoothstep(0.3, 1.2, e));
  }

  return mix(-5, h, smoothstep(0.75, 1.3, ellipseDistance(LAKE, x, d)));
}

export const COLS = (BOUNDS.maxX - BOUNDS.minX) / CELL;
export const ROWS = (BOUNDS.maxD - BOUNDS.minD) / CELL;

/** Terrain vertex heights, row by row starting behind the tee. */
export const heights = new Float32Array((COLS + 1) * (ROWS + 1));
for (let r = 0; r <= ROWS; r++) {
  for (let c = 0; c <= COLS; c++) {
    heights[r * (COLS + 1) + c] = landHeight(
      BOUNDS.minX + c * CELL,
      -(BOUNDS.minD + r * CELL)
    );
  }
}

/** Height of the low-poly mesh, so the ball sits on what is drawn. */
export function heightAt(x: number, z: number) {
  const u = Math.min(COLS - 1e-4, Math.max(0, (x - BOUNDS.minX) / CELL));
  const v = Math.min(ROWS - 1e-4, Math.max(0, (-z - BOUNDS.minD) / CELL));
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
    ellipseDistance(LAKE, x, d) < 1.35 &&
    heightAt(x, z) < WATER_LEVEL
  ) {
    return "water";
  }
  const green = greenDistance(x, d);
  if (green < 0) return "green";
  for (const bunker of BUNKERS) {
    if (ellipseDistance(bunker, x, d) < 1) return "sand";
  }
  if (green < 2.2) return "fringe";
  if (Math.abs(x) < 4.5 && Math.abs(d) < 5.5) return "tee";
  const off = centerlineDistance(x, d);
  if (off > OUT_OF_BOUNDS) return "out";
  const width = FAIRWAY.halfWidth + 2.5 * Math.sin(d / 23);
  if (d > FAIRWAY.start && d < FAIRWAY.end && off < width) return "fairway";
  return "rough";
}

export type Tree = {
  x: number;
  z: number;
  y: number;
  height: number;
  radius: number;
  kind: 0 | 1; // 0 pine, 1 broadleaf
};

export function seededRandom(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export const trees: Tree[] = [];
{
  const random = seededRandom(18);
  for (let tries = 0; tries < 5000 && trees.length < 460; tries++) {
    const x = mix(BOUNDS.minX + 4, BOUNDS.maxX - 4, random());
    const d = mix(BOUNDS.minD + 4, BOUNDS.maxD - 4, random());
    const off = centerlineDistance(x, d);
    const density = smoothstep(30, 62, off);
    if (random() > density) continue;
    if (greenDistance(x, d) < 14 || ellipseDistance(LAKE, x, d) < 1.4) continue;
    if (d < 0 && Math.abs(x) < 22) continue; // keep the tee camera clear
    if (trees.some((t) => Math.hypot(t.x - x, -t.z - d) < 5)) continue;
    const kind = random() < 0.6 ? 0 : 1;
    const height = kind === 0 ? 12 + random() * 8 : 9 + random() * 5;
    trees.push({
      x,
      z: -d,
      y: heightAt(x, -d) - 0.2,
      height,
      radius: height * (kind === 0 ? 0.24 : 0.42),
      kind,
    });
  }
}
