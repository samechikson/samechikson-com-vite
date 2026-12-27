// Ball flight, bounce and roll. No three.js in here, so it can be run and
// tuned on its own. Units are yards and seconds.

import { heightAt, slopeAt, surfaceAt, trees, WATER_LEVEL } from "./course";
import type { Surface } from "./course";

export type Vec = { x: number; y: number; z: number };

export type Ball = {
  pos: Vec;
  vel: Vec;
  mode: "air" | "roll" | "rest" | "water" | "holed";
  /** Lift coefficient: how much the backspin holds the ball up. */
  lift: number;
  /** Tilt of the lift in radians. Positive curves right. */
  curve: number;
  time: number;
  bounces: number;
  /** Trees already hit. Each one only slows a shot once. */
  treesHit: number[];
};

export const STEP = 1 / 240;
const GRAVITY = 10.73;
const AIR = 0.0171; // half * density * area / mass, per yard
const DRAG = 0.24;
export const CUP_RADIUS = 0.11; // kinder than the real 0.059

const GROUND: Record<
  Surface,
  { bounce: number; grip: number; friction: number }
> = {
  tee: { bounce: 0.34, grip: 0.3, friction: 2.4 },
  fairway: { bounce: 0.34, grip: 0.3, friction: 2.4 },
  fringe: { bounce: 0.28, grip: 0.36, friction: 1.6 },
  green: { bounce: 0.27, grip: 0.36, friction: 0.62 },
  rough: { bounce: 0.2, grip: 0.52, friction: 6 },
  out: { bounce: 0.2, grip: 0.52, friction: 6 },
  sand: { bounce: 0.02, grip: 0.85, friction: 16 },
  water: { bounce: 0, grip: 1, friction: 30 },
};

export function makeBall(x: number, z: number): Ball {
  return {
    pos: { x, y: heightAt(x, z), z },
    vel: { x: 0, y: 0, z: 0 },
    mode: "rest",
    lift: 0,
    curve: 0,
    time: 0,
    bounces: 0,
    treesHit: [],
  };
}

/** Speeds the ball up or down for gravity, drag, lift and wind. */
function accelerate(ball: Ball, wind: Vec, altitude: number, dt: number) {
  const { vel } = ball;
  const gust = Math.min(1, 0.35 + altitude / 25); // calmer near the ground
  const rx = vel.x - wind.x * gust;
  const ry = vel.y;
  const rz = vel.z - wind.z * gust;
  const speed = Math.hypot(rx, ry, rz) || 1e-6;
  const flat = Math.hypot(rx, rz) || 1e-6;
  // Unit vectors: right of travel, and up perpendicular to travel.
  const sx = -rz / flat;
  const sz = rx / flat;
  const ux = (-rx * ry) / (flat * speed);
  const uy = flat / speed;
  const uz = (-rz * ry) / (flat * speed);

  const drag = AIR * DRAG * speed;
  const lift = AIR * ball.lift * Math.exp(-ball.time / 14) * speed * speed;
  const up = Math.cos(ball.curve) * lift;
  const side = Math.sin(ball.curve) * lift;
  vel.x += (-drag * rx + up * ux + side * sx) * dt;
  vel.y += (-drag * ry + up * uy - GRAVITY) * dt;
  vel.z += (-drag * rz + up * uz + side * sz) * dt;
}

function hitTrees(ball: Ball) {
  const { pos, vel } = ball;
  for (let i = 0; i < trees.length; i++) {
    const tree = trees[i];
    const h = (pos.y - tree.y) / tree.height;
    if (h < 0 || h > 1 || ball.treesHit.includes(i)) continue;
    const reach =
      h < 0.2
        ? 0.35 // trunk
        : tree.radius * (tree.kind === 0 ? 1.1 - h : 0.85);
    const dx = pos.x - tree.x;
    const dz = pos.z - tree.z;
    const dist = Math.hypot(dx, dz);
    if (dist > reach) continue;
    ball.treesHit.push(i);
    ball.lift = 0;
    const flat = Math.hypot(vel.x, vel.z);
    vel.x = vel.x * 0.22 + (dx / (dist || 1)) * flat * 0.12;
    vel.z = vel.z * 0.22 + (dz / (dist || 1)) * flat * 0.12;
    vel.y *= 0.3;
    return;
  }
}

function land(ball: Ball) {
  const { pos, vel } = ball;
  const surface = surfaceAt(pos.x, pos.z);
  if (surface === "water") {
    ball.mode = "water";
    pos.y = WATER_LEVEL;
    return;
  }
  const ground = GROUND[surface];
  const slope = slopeAt(pos.x, pos.z);
  const len = Math.hypot(slope.x, 1, slope.z);
  const n = { x: -slope.x / len, y: 1 / len, z: -slope.z / len };
  const into = vel.x * n.x + vel.y * n.y + vel.z * n.z;

  // Backspin bites on the first bounce, more so when the ball drops steeply.
  const speed = Math.hypot(vel.x, vel.y, vel.z) || 1e-6;
  const steep = Math.min(1, Math.abs(into) / speed);
  const bite = ball.bounces === 0 ? ball.lift * 1.9 * steep : 0;
  const keep = Math.max(0.06, 1 - ground.grip - bite);
  vel.x = (vel.x - n.x * into) * keep;
  vel.y = (vel.y - n.y * into) * keep;
  vel.z = (vel.z - n.z * into) * keep;

  const rebound = Math.max(0, -into) * ground.bounce;
  ball.bounces++;
  ball.lift = 0;
  if (rebound > 0.9) {
    vel.x += n.x * rebound;
    vel.y += n.y * rebound;
    vel.z += n.z * rebound;
  } else {
    ball.mode = "roll";
    vel.y = 0;
  }
}

function roll(ball: Ball, cup: { x: number; z: number }, dt: number) {
  const { pos, vel } = ball;
  const surface = surfaceAt(pos.x, pos.z);
  if (surface === "water") {
    ball.mode = "water";
    return;
  }
  const slope = slopeAt(pos.x, pos.z);
  const friction = GROUND[surface].friction;
  const pull = (GRAVITY * 5) / 7;
  const ax = -slope.x * pull;
  const az = -slope.z * pull;
  const speed = Math.hypot(vel.x, vel.z);

  if (speed <= friction * dt * 1.5 && Math.hypot(ax, az) <= friction) {
    ball.mode = "rest";
    vel.x = vel.y = vel.z = 0;
    return;
  }
  const f = speed > 0 ? Math.min(friction, speed / dt) / speed : 0;
  vel.x += (ax - vel.x * f) * dt;
  vel.z += (az - vel.z * f) * dt;
  pos.x += vel.x * dt;
  pos.z += vel.z * dt;
  pos.y = heightAt(pos.x, pos.z);

  // The faster the ball, the closer to the middle of the cup it has to be.
  const miss = Math.hypot(pos.x - cup.x, pos.z - cup.z);
  if (miss < CUP_RADIUS && speed < 2.6 * (1 - 0.6 * (miss / CUP_RADIUS))) {
    ball.mode = "holed";
    pos.x = cup.x;
    pos.z = cup.z;
    pos.y = heightAt(cup.x, cup.z) - 0.1;
  }
}

/** Moves the ball on by one fixed step. */
export function stepBall(ball: Ball, wind: Vec, cup: { x: number; z: number }) {
  const dt = STEP;
  ball.time += dt;
  if (ball.mode === "roll") {
    roll(ball, cup, dt);
  } else if (ball.mode === "air") {
    const { pos, vel } = ball;
    accelerate(ball, wind, pos.y - heightAt(pos.x, pos.z), dt);
    pos.x += vel.x * dt;
    pos.y += vel.y * dt;
    pos.z += vel.z * dt;
    hitTrees(ball);
    const ground = heightAt(pos.x, pos.z);
    const floor =
      ground < WATER_LEVEL && surfaceAt(pos.x, pos.z) === "water"
        ? WATER_LEVEL
        : ground;
    if (pos.y <= floor && vel.y <= 0) {
      pos.y = floor;
      land(ball);
    } else if (pos.y < floor) {
      pos.y = floor;
    }
  }
}

const CALM: Vec = { x: 0, y: 0, z: 0 };

/** Carry on flat ground with no wind. */
export function carryFor(speed: number, loft: number, lift: number) {
  const ball = makeBall(0, 0);
  ball.mode = "air";
  ball.lift = lift;
  ball.pos = { x: 0, y: 0, z: 0 };
  ball.vel = {
    x: 0,
    y: speed * Math.sin(loft),
    z: -speed * Math.cos(loft),
  };
  while (ball.pos.y >= 0 && ball.time < 15) {
    ball.time += STEP;
    accelerate(ball, CALM, 0, STEP);
    ball.pos.y += ball.vel.y * STEP;
    ball.pos.z += ball.vel.z * STEP;
  }
  return -ball.pos.z;
}

/** Finds the ball speed that carries a given distance. */
export function speedForCarry(carry: number, loft: number, lift: number) {
  let low = 0;
  let high = 110;
  for (let i = 0; i < 18; i++) {
    const mid = (low + high) / 2;
    if (carryFor(mid, loft, lift) < carry) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/** Finds the speed that rolls a putt a given distance on a flat green. */
export function speedForPutt(yards: number) {
  return Math.sqrt(2 * GROUND.green.friction * yards);
}
