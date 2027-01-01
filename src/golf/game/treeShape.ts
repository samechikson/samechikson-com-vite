// What a tree looks like, at unit size: one yard tall, crown one yard in
// radius. Trees.tsx draws these shapes and physics.ts hits them, so a ball only
// strikes leaves that are there. No three.js in here.

/** How many different crowns there are of each kind. */
export const SHAPES = 3;

/** One faceted ball of leaves. */
export type Lump = {
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  seed: number;
};

/** One tier of a pine: a cone with flat sides. */
export type Tier = {
  base: number;
  radius: number;
  height: number;
  turn: number;
};

export const TIER_SIDES = 7;
export const TRUNK = { bottom: 0.045, top: 0.03, height: 0.5 };

const broadleaf = (shape: number): Lump[] => {
  const lumps = [{ x: 0, y: 0.64, z: 0, radius: 0.92, height: 0.33, seed: shape }];
  if (shape > 0) {
    lumps.push({
      x: 0.42,
      y: 0.46 + shape * 0.04,
      z: 0.3,
      radius: 0.56,
      height: 0.2,
      seed: shape + 5,
    });
  }
  return lumps;
};

const pine = (shape: number): Tier[] => {
  const tiers = 2 + (shape % 2);
  return Array.from({ length: tiers }, (_, i) => {
    const t = i / tiers;
    return {
      base: 0.1 + t * 0.78,
      radius: 1 - t * 0.72,
      height: 0.86 / tiers + 0.16,
      turn: i * 0.5,
    };
  });
};

const shapes = Array.from({ length: SHAPES }, (_, i) => i);
export const LUMPS = shapes.map(broadleaf);
export const TIERS = shapes.map(pine);

type Corner = [number, number, number];
/** One flat side of a lump, before it's stretched: corners anticlockwise. */
export type Facet = [Corner, Corner, Corner];

const dot = (a: Corner, b: Corner) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Corner, b: Corner): Corner => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Corner) => a.map((n) => n / Math.hypot(...a)) as Corner;
const halfway = (a: Corner, b: Corner) =>
  unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);

/** The 80 sides of a ball: a 20-sided die with each side cut in four. */
const BALL = (() => {
  const g = (1 + Math.sqrt(5)) / 2;
  const corners = (
    [
      [-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0],
      [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g],
      [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1],
    ] as Corner[]
  ).map(unit);
  const sides = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  return sides.flatMap((side): Facet[] => {
    const [a, b, c] = side.map((i) => corners[i]);
    const ab = halfway(a, b);
    const bc = halfway(b, c);
    const ca = halfway(c, a);
    return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
  });
})();

/** The ball with its corners nudged about, the same way wherever they meet. */
export const facets = ({ seed }: Lump) => {
  const nudge = (corner: Corner) => {
    const [x, y, z] = corner;
    const by = 1 + 0.1 * Math.sin(x * 7.1 + y * 4.3 + z * 5.7 + seed * 2.3);
    return corner.map((n) => n * by) as Corner;
  };
  return BALL.map((facet) => facet.map(nudge) as Facet);
};

// Each facet as the four planes that close it off from the lump's middle.
const WALLS = LUMPS.map((lumps) =>
  lumps.map((lump) =>
    facets(lump).map(([a, b, c]) => {
      const ab = cross(a, b);
      const bc = cross(b, c);
      const ca = cross(c, a);
      const face: Corner = [
        ab[0] + bc[0] + ca[0],
        ab[1] + bc[1] + ca[1],
        ab[2] + bc[2] + ca[2],
      ];
      return { sides: [ab, bc, ca], face, depth: dot(a, face) };
    })
  )
);

// No part of a tree reaches beyond these.
const WIDEST = 1.15;
const TALLEST = 1.1;

function inLump(shape: number, i: number, x: number, y: number, z: number) {
  const lump = LUMPS[shape][i];
  const at: Corner = [
    (x - lump.x) / lump.radius,
    (y - lump.y) / lump.height,
    (z - lump.z) / lump.radius,
  ];
  if (dot(at, at) > 1.21) return false; // past the farthest corner
  return WALLS[shape][i].some(
    ({ sides, face, depth }) =>
      dot(at, face) <= depth && sides.every((side) => dot(at, side) >= 0)
  );
}

function inTier(tier: Tier, x: number, y: number, z: number) {
  const up = (y - tier.base) / tier.height;
  if (up < 0 || up > 1) return false;
  const side = (Math.PI * 2) / TIER_SIDES;
  const angle = Math.atan2(x, z) - tier.turn;
  const fromMiddle = angle - (Math.floor(angle / side) + 0.5) * side;
  const edge = tier.radius * (1 - up) * Math.cos(side / 2);
  return Math.hypot(x, z) * Math.cos(fromMiddle) < edge;
}

/** Whether a point, measured from the foot of a unit tree, is inside it. */
export function insideTree(
  kind: 0 | 1,
  shape: number,
  x: number,
  y: number,
  z: number
) {
  const out = Math.hypot(x, z);
  if (y < 0 || y > TALLEST || out > WIDEST) return false;
  const { bottom, top, height } = TRUNK;
  if (y < height && out < bottom + (top - bottom) * (y / height)) return true;
  return kind === 0
    ? TIERS[shape].some((tier) => inTier(tier, x, y, z))
    : LUMPS[shape].some((_, i) => inLump(shape, i, x, y, z));
}
