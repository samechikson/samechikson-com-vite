// The hole. One world unit is one yard, +x is right and -z runs from tee to
// green. Layout below is written as [x, d], where d is yards up the hole.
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

type Point = [number, number];
type Ellipse = { x: number; d: number; rx: number; rd: number; rot: number };

// The 1st at Golf 7 Fontaines in Belgium, traced from a satellite image. It's
// scaled so the line of play is 358 yards, the length on the club's card.
export const HOLE = {
  number: 1,
  par: 4,
  yards: 358,
  place: "Golf 7 Fontaines, Belgium",
};

export const BOUNDS = { minX: -130, maxX: 110, minD: -44, maxD: 436 };
export const CELL = 2;
export const WATER_LEVEL = -2.2;

const CENTERLINE: Point[] = [
  [0, 0],
  [-10, 64],
  [-17, 114],
  [-24, 170],
  [-24, 205],
  [-12, 258],
  [-6, 300],
  [8, 358],
];
const OUT_OF_BOUNDS = 75; // yards from the centerline

/** What the game sets up on the tee: a lay-up to the corner. */
export const TEE_CLUB = "4 Iron";

// Outlines run around the edge of each shape. Corners get rounded off.
const FAIRWAY = outline([
  [-12, 85], [-3, 88], [-2, 100], [-3, 112], [-6, 130], [-9, 145], [-11, 160],
  [-12, 180], [-11, 200], [-11, 215], [-10, 235], [-5, 250], [0, 265],
  [4, 285], [6, 300], [7, 315], [6, 330], [4, 341], [-9, 342], [-17, 328],
  [-19, 305], [-19, 290], [-20, 275], [-23, 262], [-28, 250], [-33, 238],
  [-35, 222], [-36, 205], [-38, 185], [-38, 170], [-37, 150], [-35, 132],
  [-29, 118], [-25, 104], [-22, 90],
]);
/** Parts of the holes on either side. */
const NEIGHBORS = [
  outline([
    [-66, 137], [-61, 145], [-63, 170], [-66, 200], [-68, 240], [-70, 280],
    [-76, 330], [-84, 330], [-90, 280], [-86, 240], [-84, 200], [-84, 170],
    [-78, 145],
  ]),
  outline([
    [58, 100], [46, 150], [40, 190], [42, 230], [48, 270], [64, 320],
    [74, 400], [106, 400], [106, 100],
  ]),
];

export const GREEN = { x: 9, d: 358 };
const GREEN_EDGE = outline([
  [8, 376], [18, 375], [24, 367], [25, 358], [20, 349], [12, 342], [3, 340],
  [-4, 344], [-6, 352], [-2, 360], [1, 369],
]);
const BUNKERS = [
  // left of the green
  outline([
    [-5, 373], [-2, 369], [-4, 364], [-8, 359], [-12, 352], [-16, 349],
    [-20, 352], [-17, 359], [-12, 365], [-9, 372],
  ]),
  // short right, in two parts
  outline([
    [9, 338], [17, 340], [21, 334], [19, 330], [15, 329], [14, 324], [10, 323],
    [7, 328], [8, 333],
  ]),
  outline([[21, 345], [25, 350], [31, 350], [35, 344], [30, 342], [22, 341]]),
];
export const PONDS: Ellipse[] = [];

/** Drawn on the ground only. They play as rough. */
export const PATHS: Point[][] = [
  [[-55, 90], [-51, 70], [-49, 62], [-44, 45], [-45, 31], [-38, 15]],
  [[12, 11], [14, 2], [14, -8], [11, -18], [18, -30]],
];
export const DRY_PATCHES: Ellipse[] = [
  { x: -3, d: 187, rx: 6, rd: 14, rot: 0 },
  { x: -57, d: 215, rx: 7, rd: 34, rot: 0 },
  { x: 14, d: 34, rx: 9, rd: 16, rot: 0.2 },
  { x: -32, d: 350, rx: 4, rd: 24, rot: -0.15 },
];

// Woods are filled with trees, and the ones that stand alone are listed.
const WOODS: Point[][] = [
  // right side, tee to corner
  [[22, 40], [34, 20], [48, 20], [56, 60], [60, 95], [46, 105], [38, 150],
    [28, 178], [16, 178], [14, 166], [-9, 162], [-7, 150], [-1, 128],
    [2, 112], [0, 92], [-1, 78], [14, 66]],
  // right side, corner to green
  [[8, 206], [16, 212], [28, 216], [28, 236], [44, 244], [54, 262], [58, 300],
    [62, 330], [66, 385], [72, 420], [30, 420], [26, 392], [34, 372],
    [36, 352], [24, 338], [20, 318], [8, 306], [9, 284], [4, 268], [2, 250],
    [-7, 236], [-8, 218]],
  // left side, past the corner
  [[-50, 240], [-24, 240], [-17, 262], [-17, 276], [-22, 292], [-29, 302],
    [-26, 312], [-40, 322], [-50, 316], [-62, 304], [-72, 290], [-52, 268]],
  // beside the tee
  [[-52, -28], [-10, -28], [-9, 12], [-16, 18], [-30, 17], [-46, 4]],
  // far left, along the next hole
  [[-128, -40], [-70, -40], [-52, 8], [-64, 14], [-64, 48], [-62, 76],
    [-66, 100], [-76, 130], [-81, 155], [-90, 172], [-92, 205], [-82, 222],
    [-98, 236], [-104, 300], [-104, 340], [-128, 340]],
  // behind the green
  [[-128, 345], [-96, 345], [-62, 362], [-42, 372], [-42, 386], [-20, 398],
    [30, 402], [70, 408], [108, 408], [108, 432], [-128, 432]],
];
/** x, d, height, crown radius */
const LONE_TREES: [number, number, number, number][] = [
  [-26, 32, 11, 5],
  [-25, 59, 14, 5.5],
  [-34, 65, 13, 6],
  [-45, 68, 12, 6],
  [-30, 85, 15, 6],
  [-41, 82, 14, 6],
  [-33, 98, 16, 6.5],
  [-47, 98, 15, 7],
  [-41, 121, 17, 7],
  [-53, 115, 13, 6],
  [-52, 167, 17, 7],
  [-43, 156, 15, 6],
  [-53, 155, 13, 5.5],
  [14, 194, 12, 4.5],
  [-10, 389, 18, 8],
  [-18, 374, 8, 3.5],
];

// Offsets from the middle of the green. One is picked at random each round.
export const PINS: Point[] = [
  [0, -10],
  [9, 3],
  [2, 11],
  [-5, -5],
];

const smoothstep = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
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

/** 0 at the middle of the ellipse, 1 on its edge. */
function ellipseDistance(e: Ellipse, x: number, d: number) {
  const dx = x - e.x;
  const dd = d - e.d;
  const c = Math.cos(e.rot);
  const s = Math.sin(e.rot);
  return Math.hypot((dx * c + dd * s) / e.rx, (dd * c - dx * s) / e.rd);
}

function centerlineDistance(x: number, d: number) {
  let best = Infinity;
  for (let i = 1; i < CENTERLINE.length; i++) {
    best = Math.min(
      best,
      segmentDistance(CENTERLINE[i - 1], CENTERLINE[i], x, d)
    );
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

/** The smooth shape of the land. A satellite image has no heights in it, so
 *  everything here is a gentle guess. */
function landHeight(x: number, z: number) {
  const d = -z;
  let h =
    2 +
    0.7 * Math.sin(x / 43 + 1) * Math.cos(d / 58) +
    0.4 * Math.sin(d / 31 + x / 40);

  h = mix(3, h, smoothstep(6, 30, Math.hypot(x, d))); // raised tee

  const off = edgeDistance(GREEN_EDGE, x, d, 16);
  if (off < 16) {
    const dx = x - GREEN.x;
    const dd = d - GREEN.d;
    const green =
      2.4 +
      0.02 * dd + // back to front
      0.008 * dx +
      0.09 * Math.sin(dx / 4.5) * Math.cos(dd / 5.5);
    h = mix(green, h, smoothstep(1, 16, off));
  }

  for (const bunker of BUNKERS) {
    const edge = edgeDistance(bunker, x, d, 1.5);
    if (edge < 1.5) h -= 0.7 * (1 - smoothstep(-3, 1.5, edge));
  }
  for (const pond of PONDS) {
    h = mix(-5, h, smoothstep(0.75, 1.3, ellipseDistance(pond, x, d)));
  }

  // Settle to level at the edge of the map, where the backdrop takes over.
  const border = Math.min(
    x - BOUNDS.minX,
    BOUNDS.maxX - x,
    d - BOUNDS.minD,
    BOUNDS.maxD - d
  );
  return mix(-0.3, h, smoothstep(0, 28, border));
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
    PONDS.some((pond) => ellipseDistance(pond, x, d) < 1.35) &&
    heightAt(x, z) < WATER_LEVEL
  ) {
    return "water";
  }
  const green = edgeDistance(GREEN_EDGE, x, d, 3);
  if (green < 0) return "green";
  if (BUNKERS.some((bunker) => inside(bunker, x, d))) return "sand";
  if (green < 2) return "fringe";
  if (Math.abs(x) < 4.5 && Math.abs(d) < 5.5) return "tee";
  if (inside(FAIRWAY, x, d)) return "fairway";
  if (centerlineDistance(x, d) > OUT_OF_BOUNDS) return "out";
  return NEIGHBORS.some((other) => inside(other, x, d)) ? "fairway" : "rough";
}

/** For painting: the holes next door stay mown even where they're out. */
export function isMown(x: number, d: number) {
  return NEIGHBORS.some((other) => inside(other, x, d));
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

export const trees: Tree[] = LONE_TREES.map(([x, d, height, radius]) => ({
  x,
  z: -d,
  y: heightAt(x, -d) - 0.2,
  height,
  radius,
  kind: 1,
}));
{
  const random = seededRandom(18);
  for (const corners of WOODS) {
    const wood = outline(corners, 1);
    const area = (wood.maxX - wood.minX) * (wood.maxD - wood.minD);
    for (let tries = 0; tries < area / 5; tries++) {
      const x = mix(wood.minX, wood.maxX, random());
      const d = mix(wood.minD, wood.maxD, random());
      // Outlines trace the leaves, so trunks stand back from the edge.
      if (edgeDistance(wood, x, d, 1) > -4) continue;
      if (trees.some((t) => Math.hypot(t.x - x, -t.z - d) < 7.5)) continue;
      const kind = random() < 0.12 ? 0 : 1;
      const height = 19 + random() * 9;
      trees.push({
        x,
        z: -d,
        y: heightAt(x, -d) - 0.2,
        height,
        radius: kind === 0 ? height * 0.2 : 6 + random() * 1.5,
        kind,
      });
    }
  }
}
