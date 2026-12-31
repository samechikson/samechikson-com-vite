// The layouts. One world unit is one yard, +x is right and -z runs from tee to
// green. Everything in a layout is written as [x, d], where d is yards up the
// hole from the tee. course.ts turns a layout into land, surfaces and trees, so
// reshaping a hole only means editing its numbers.

import { ELEVATION, STEP } from "./elevation";
import { TREES } from "./trees";

export type Point = [number, number];
export type Ellipse = {
  x: number;
  d: number;
  rx: number;
  rd: number;
  rot: number;
};
type Extent = { minX: number; maxX: number; minD: number; maxD: number };

export type Layout = {
  number: number;
  par: number;
  yards: number;
  /** What the game sets up on the tee. */
  teeClub: string;
  bounds: Extent;
  /** The part the on-screen map shows. */
  map: Extent;
  /** The line of play, tee to green. */
  line: Point[];
  // Outlines run around the edge of each shape. Corners get rounded off.
  fairways: Point[][];
  /** Parts of the holes on either side. */
  neighbors: Point[][];
  /** The greens of other holes. They play as fairway. */
  otherGreens?: Point[][];
  /** The middle of the green. */
  green: {
    x: number;
    d: number;
    height: number;
    /**
     * How much of its surveyed slope to keep. Real greens are steeper than a
     * ball in this game can stop on.
     */
    slope: number;
  };
  greenEdge: Point[];
  /** Offsets from the middle of the green. One is picked each round. */
  pins: Point[];
  bunkers: Point[][];
  ponds: Ellipse[];
  /** Water with a traced shoreline, each at its own height. */
  lakes?: { level: number; edge: Point[] }[];
  /** Drawn on the ground only. They play as rough. */
  paths: Point[][];
  dryPatches: Ellipse[];
  /** A line of white stakes, running up the hole. Right of it is out. */
  boundary?: Point[];
  /** Filled with trees. */
  woods: Point[][];
  /** x, d, height, crown radius */
  loneTrees: [number, number, number, number][];
  /** Shortest and tallest tree in the woods. */
  treeHeight: [number, number];
  /** Yards kept free of leaves either side of the line of play. */
  clearance: number;
  teeHeight: number;
  /** Height of the open ground, in yards. */
  land: (x: number, d: number) => number;
};

export const smoothstep = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * A hole's real ground, from the surveyed heights in elevation.ts. A cubic
 * B-spline between them keeps the slopes smooth.
 */
export function surveyed(hole: number, bounds: Extent) {
  const grid = ELEVATION[hole]
    .trim()
    .split("\n")
    .map((row) => {
      let height = 0;
      return row.split(" ").map((change) => (height += Number(change)) / 20);
    });
  const lastRow = grid.length - 1;
  const lastCol = grid[0].length - 1;
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
  const weights = (t: number) => [
    (1 - t) ** 3 / 6,
    (3 * t ** 3 - 6 * t ** 2 + 4) / 6,
    (-3 * t ** 3 + 3 * t ** 2 + 3 * t + 1) / 6,
    t ** 3 / 6,
  ];
  return (x: number, d: number) => {
    const u = clamp((x - bounds.minX) / STEP, lastCol);
    const v = clamp((d - bounds.minD) / STEP, lastRow);
    const c = Math.floor(u);
    const r = Math.floor(v);
    const across = weights(u - c);
    const up = weights(v - r);
    let h = 0;
    for (let j = 0; j < 4; j++) {
      const row = grid[clamp(r + j - 1, lastRow)];
      for (let i = 0; i < 4; i++) {
        h += up[j] * across[i] * row[clamp(c + i - 1, lastCol)];
      }
    }
    return h;
  };
}

/** The trees standing on a hole in the same survey. */
export const surveyedTrees = (hole: number) =>
  TREES[hole]
    .trim()
    .split(/\s+/)
    .map((tree) => tree.split(",").map(Number) as Layout["loneTrees"][number]);
