import * as THREE from "three";
import { SHOTS } from "../game/clubs";
import { game } from "../game/Game";

/**
 * The full swing, traced from two 60 fps videos of Sam's own: one from behind
 * for x and y, one face-on for z. Rows are keyed by frame number in the video
 * from behind, so the rhythm between them is real too.
 *
 * Positions are in the golfer's space: +x toward the ball, -z to the target.
 */
const KEYS: number[][] = [
  // frame, hands,              shaft direction,     clubhead toe
  [91, 0.33, 0.78, -0.01, 0.6, -0.8, 0.01, 0.78, 0.6, 0],
  [95, 0.34, 0.785, 0.06, 0.55, -0.79, 0.27, 0.78, 0.6, 0],
  [99, 0.35, 0.83, 0.21, 0.42, -0.5, 0.76, 0.78, 0.6, 0],
  [103, 0.35, 0.96, 0.44, -0.05, 0.15, 0.98, 0.78, 0.6, 0],
  [107, 0.31, 1.22, 0.6, -0.28, 0.82, 0.5, 0.78, 0.6, 0],
  [111, 0.24, 1.48, 0.62, -0.28, 0.95, 0.05, 0.78, 0.6, 0],
  [115, 0.17, 1.7, 0.55, -0.22, 0.88, -0.42, 0.78, 0.6, 0],
  [120, 0.13, 1.79, 0.46, -0.15, 0.66, -0.74, 0.78, 0.6, 0],
  [124, 0.15, 1.7, 0.46, -0.2, 0.7, -0.69, 0.78, 0.6, 0],
  [127, 0.19, 1.5, 0.5, -0.36, 0.85, -0.38, 0.78, 0.6, 0],
  [129, 0.28, 1.26, 0.48, -0.45, 0.88, -0.12, 0.78, 0.6, 0],
  [131, 0.37, 1.0, 0.32, -0.42, 0.74, 0.52, 0.78, 0.6, 0],
  [133, 0.39, 0.84, 0, 0.22, -0.1, 0.97, 0.78, 0.6, 0],
  [135.3, 0.34, 0.785, -0.18, 0.59, -0.78, 0.18, 0.78, 0.6, 0],
  [137, 0.27, 0.9, -0.44, 0.42, -0.45, -0.79, 0.8, 0.55, 0],
  [139, 0.2, 1.12, -0.62, 0.1, 0, -0.99, 0.85, 0.5, 0],
  [141, 0.1, 1.4, -0.64, -0.1, 0.35, -0.93, 0.9, 0.4, 0],
  [143.5, 0, 1.6, -0.53, -0.2, 0.75, -0.6, 0.95, 0.3, 0],
  [146, -0.03, 1.72, -0.4, -0.22, 0.95, 0.1, 0.97, 0.2, 0],
  [149, -0.09, 1.82, -0.28, -0.06, 0.97, 0.2, 0.97, 0.05, 0],
  [154, -0.14, 1.9, -0.2, 0.31, 0.93, 0.18, 0.93, -0.3, 0.05],
  [160, -0.18, 1.92, -0.16, 0.54, 0.82, 0.17, 0.85, -0.5, 0.1],
  [172, -0.18, 1.92, -0.16, 0.54, 0.82, 0.17, 0.85, -0.5, 0.1],
];

const BODY: number[][] = [
  // frame, pelvis,        tilt, lean, hips, chest, head, trail heel,
  //        lead knee x, z,  trail knee x, z
  [91, -0.07, 0.97, 0, 0.03, 0.63, 0, 0, 0, 0, 0.12, -0.235, 0.12, 0.235],
  [99, -0.07, 0.97, 0.01, 0.03, 0.63, -0.1, -0.4, 0, 0, 0.13, -0.23, 0.12, 0.235],
  [107, -0.07, 0.97, 0.01, 0.02, 0.63, -0.38, -0.95, 0, 0, 0.15, -0.2, 0.11, 0.23],
  [120, -0.07, 0.965, 0, 0.03, 0.64, -0.6, -1.4, 0, 0, 0.18, -0.17, 0.09, 0.23],
  [125, -0.07, 0.95, -0.05, 0.05, 0.66, -0.4, -1.28, 0, 0, 0.18, -0.2, 0.1, 0.21],
  [129, -0.06, 0.94, -0.09, 0.09, 0.68, -0.05, -0.9, 0, 0, 0.15, -0.24, 0.12, 0.17],
  [131, -0.05, 0.945, -0.11, 0.11, 0.68, 0.18, -0.55, 0, 0.02, 0.12, -0.25, 0.14, 0.13],
  [135.3, -0.02, 0.96, -0.14, 0.16, 0.66, 0.65, 0.2, 0, 0.12, 0.07, -0.27, 0.17, 0.04],
  [141, 0, 0.98, -0.18, 0.18, 0.58, 1.15, 1.05, 0, 0.42, 0.03, -0.27, 0.19, -0.03],
  [149, 0.03, 0.99, -0.21, 0.09, 0.5, 1.55, 1.75, 0.35, 0.9, 0.02, -0.26, 0.2, -0.11],
  [160, 0.04, 1, -0.22, 0.02, 0.42, 1.75, 2.05, 1, 1, 0.02, -0.25, 0.21, -0.14],
  [172, 0.04, 1, -0.22, 0.02, 0.42, 1.75, 2.05, 1, 1, 0.02, -0.25, 0.21, -0.14],
];

const ADDRESS = 91;
const TOP = 120;
const IMPACT = 135.3;
const FPS = 60 / 1.15; // a touch slower than life, so it reads on screen

/** Where each value sits in a pose. */
export const AT = {
  hands: 0,
  shaft: 3,
  toe: 6,
  pelvis: 9,
  tilt: 12, // how far the neck sits behind the pelvis
  lean: 13,
  hips: 14,
  chest: 15,
  look: 16, // from the ball to the target
  heel: 17, // how far the trailing foot has rolled onto its toe
  leadKnee: 18,
  trailKnee: 20,
};
const POSE_SIZE = 22;

/** Reads every column at `frame` off a smooth curve through the rows. */
function sample(keys: number[][], frame: number, out: number[], offset: number) {
  let i = 0;
  while (i < keys.length - 2 && frame > keys[i + 1][0]) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const before = keys[i - 1] ?? a;
  const after = keys[i + 2] ?? b;
  const span = b[0] - a[0];
  const t = Math.min(1, Math.max(0, (frame - a[0]) / span));
  const t2 = t * t;
  const t3 = t2 * t;
  for (let c = 1; c < a.length; c++) {
    const inward = ((b[c] - before[c]) / (b[0] - before[0])) * span;
    const outward = ((after[c] - a[c]) / (after[0] - a[0])) * span;
    out[offset + c - 1] =
      (2 * t3 - 3 * t2 + 1) * a[c] +
      (t3 - 2 * t2 + t) * inward +
      (3 * t2 - 2 * t3) * b[c] +
      (t3 - t2) * outward;
  }
}

function poseAt(frame: number, out: number[]) {
  sample(KEYS, frame, out, 0);
  sample(BODY, frame, out, KEYS[0].length - 1);
}

/** How much of a full backswing a shot of this power takes. */
const turnFor = (power: number) =>
  Math.min(1, power / 90) ** 0.85 * (game.shotType === "punch" ? 0.8 : 1);

/** Short shots are swung slower as well as shorter. */
const paceFor = (power: number) =>
  FPS * THREE.MathUtils.lerp(0.5, 1, THREE.MathUtils.smoothstep(power, 15, 80));

const from = new Array<number>(POSE_SIZE).fill(0);
const impact = new Array<number>(POSE_SIZE).fill(0);

/**
 * From the top of a swing that turned this far (`t` 0) to the ball (`t` 1). A
 * short swing never gets to the top, so it goes straight from where it stopped
 * to the ball. A longer one takes on more of the real downswing.
 */
function downswing(out: number[], turn: number, t: number) {
  poseAt(TOP + (IMPACT - TOP) * t, out);
  if (turn >= 1) return;
  const real = turn ** 3 * THREE.MathUtils.smoothstep(t, 0, 0.25);
  poseAt(ADDRESS + (TOP - ADDRESS) * turn, from);
  poseAt(IMPACT, impact);
  for (let i = 0; i < POSE_SIZE; i++) {
    const short = from[i] + (impact[i] - from[i]) * t ** 1.8;
    out[i] = short + (out[i] - short) * real;
  }
}

/**
 * Fills in the golfer's pose for this moment of a full shot. The backswing
 * follows the meter up and keeps turning after the first click, so the golfer
 * never stands frozen at the top. The downswing starts in time for the club to
 * meet the ball at the moment it leaves.
 */
export function fullSwing(out: number[]) {
  const { phase, sinceHit } = game;
  // A chip at full power is still only a small swing.
  const { size } = SHOTS[game.shotType];
  const power = game.power * size;
  if (phase === "power" && game.drag) {
    // The club goes where the finger does, all the way to the top.
    poseAt(ADDRESS + (TOP - ADDRESS) * turnFor(game.meter * size), out);
  } else if (phase === "power") {
    poseAt(ADDRESS + (TOP - ADDRESS) * 0.85 * turnFor(game.meter * size), out);
  } else if (phase === "accuracy" && game.drag) {
    downswing(out, turnFor(power), 1 - game.meter / (game.power || 1));
  } else if (phase === "accuracy") {
    const total = (game.power - game.impactAt) / game.meterSpeed;
    const left = (game.meter - game.impactAt) / game.meterSpeed;
    const down = Math.min((IMPACT - TOP) / paceFor(power), total * 0.6);
    const turn = turnFor(power);
    if (left > down) {
      const more = THREE.MathUtils.smoothstep((total - left) / (total - down), 0, 1);
      poseAt(ADDRESS + (TOP - ADDRESS) * turn * (0.85 + 0.15 * more), out);
      return;
    }
    downswing(out, turn, 1 - Math.max(0, left) / down);
  } else if (phase === "flight" || phase === "result" || phase === "done") {
    // Picks up at the speed of the downswing, easing into a finish that suits the power.
    // A punch holds off low.
    const length =
      (1.2 + 33.8 * Math.min(1, power / 100) ** 2.4) * (game.shotType === "punch" ? 0.17 : 1);
    const t = Math.min(1, (sinceHit * paceFor(power)) / length / 1.5);
    poseAt(IMPACT + length * (1 - (1 - t) ** 1.5), out);
  } else {
    poseAt(ADDRESS, out);
  }
}

/** The pose a putt starts from. */
export const addressPose = (out: number[]) => poseAt(ADDRESS, out);
