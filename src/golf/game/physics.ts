// Ball flight, bounce and roll. No three.js in here, so it can be run and
// tuned on its own. Units are yards and seconds.

import { floorAt, heightAt, slopeAt, surfaceAt, trees } from "./course";
import type { Surface } from "./course";
import { insideTree } from "./treeShape";

export type Vec = { x: number; y: number; z: number };

export type Ball = {
  pos: Vec;
  vel: Vec;
  mode: "air" | "roll" | "rest" | "water" | "holed";
  /** Backspin in rpm. It holds the ball up, then bites when it lands. */
  spin: number;
  /** Tilt of the spin in radians. Positive curves right. */
  curve: number;
  /** The way the ball set off. Backspin pulls it back along this. */
  heading: { x: number; z: number };
  time: number;
  bounces: number;
  /** Trees already hit. Each one only slows a shot once. */
  treesHit: number[];
};

export const STEP = 1 / 240;
const GRAVITY = 10.73;
const AIR = 0.0171; // half * density * area / mass, per yard
const DRAG = 0.24;
const SURFACE_SPEED = 0.00245; // yards a second at the ball's edge, per rpm
const SPIN_FADE = 25; // seconds in the air for spin to fall to about a third
const CATCH = .42; // the most of its slide a ball can lose in one bounce
const SPIN_USED = .5; // spin lost in a bounce, against speed lost
const SKID = 5; // how hard a spinning ball pulls on the ground, yards/s²
const FASTEST_BACK = 2.2; // spinning back, yards/s
const SPIN_DOWN = 4; // how much faster than that the pull uses the spin up
const SAND_HOLDS = 0.35; // on a steeper bank than this, sand lets the ball go
const SAND_BANK = 2; // friction there, so it trickles down to the floor
export const CUP_RADIUS = 0.11; // kinder than the real 0.059

const GROUND: Record<
  Surface,
  {
    bounce: number;
    /** How well the ground catches a spinning ball. */
    grip: number;
    /** Speed and spin that long grass or sand soaks up. */
    soft: number;
    friction: number;
  }
> = {
  tee: { bounce: .34, grip: .45, soft: .22, friction: 2.4 },
  fairway: { bounce: .34, grip: .45, soft: .22, friction: 2.4 },
  fringe: { bounce: .32, grip: .6, soft: .2, friction: 1.6 },
  green: { bounce: .32, grip: .6, soft: .2, friction: 0.62 },
  rough: { bounce: 0.2, grip: 0.4, soft: 0.3, friction: 6 },
  out: { bounce: 0.2, grip: 0.4, soft: 0.3, friction: 6 },
  sand: { bounce: 0.02, grip: 0.5, soft: 0.8, friction: 16 },
  water: { bounce: 0, grip: 1, soft: 1, friction: 30 },
};

export function makeBall(x: number, z: number): Ball {
  return {
    pos: { x, y: heightAt(x, z), z },
    vel: { x: 0, y: 0, z: 0 },
    mode: "rest",
    spin: 0,
    curve: 0,
    heading: { x: 0, z: -1 },
    time: 0,
    bounces: 0,
    treesHit: [],
  };
}

/** Lift coefficient: the faster it spins for its speed, the more it climbs. */
function liftFor(spin: number, speed: number) {
  return Math.min(0.36, 0.42 * ((spin * SURFACE_SPEED) / speed) ** 0.36);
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
  const lift = AIR * liftFor(ball.spin, speed) * speed * speed;
  const up = Math.cos(ball.curve) * lift;
  const side = Math.sin(ball.curve) * lift;
  vel.x += (-drag * rx + up * ux + side * sx) * dt;
  vel.y += (-drag * ry + up * uy - GRAVITY) * dt;
  vel.z += (-drag * rz + up * uz + side * sz) * dt;
  ball.spin -= (ball.spin / SPIN_FADE) * dt;
}

function hitTrees(ball: Ball) {
  const { pos, vel } = ball;
  for (let i = 0; i < trees.length; i++) {
    const tree = trees[i];
    const dx = pos.x - tree.x;
    const dz = pos.z - tree.z;
    const dist = Math.hypot(dx, dz);
    if (dist > tree.radius * 1.2 || ball.treesHit.includes(i)) continue;
    // The ball's place in the tree as it was before being turned and stretched.
    const cos = Math.cos(tree.turn);
    const sin = Math.sin(tree.turn);
    // Looking halfway back too stops a fast ball from skipping over a trunk.
    const touches = [0, STEP / 2].some((ago) => {
      const ax = dx - vel.x * ago;
      const ay = pos.y - vel.y * ago - tree.y;
      const az = dz - vel.z * ago;
      return insideTree(
        tree.kind,
        tree.shape,
        (ax * cos - az * sin) / tree.radius,
        ay / tree.height,
        (ax * sin + az * cos) / tree.radius
      );
    });
    if (!touches) continue;
    ball.treesHit.push(i);
    ball.spin = 0;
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
    pos.y = floorAt(pos.x, pos.z);
    return;
  }
  const ground = GROUND[surface];
  const slope = slopeAt(pos.x, pos.z);
  const len = Math.hypot(slope.x, 1, slope.z);
  const n = { x: -slope.x / len, y: 1 / len, z: -slope.z / len };
  const into = vel.x * n.x + vel.y * n.y + vel.z * n.z;

  // Backspin makes the bottom of the ball rush forward over the ground, and
  // the ground pushes back: hard on a steep landing, less on a shallow one.
  const { heading } = ball;
  const edge = ball.spin * SURFACE_SPEED;
  const slip = {
    x: vel.x - n.x * into + heading.x * edge,
    y: vel.y - n.y * into,
    z: vel.z - n.z * into + heading.z * edge,
  };
  const sliding = Math.hypot(slip.x, slip.y, slip.z) || 1e-6;
  const bite = ground.grip * (0.5 + ball.spin / 5000);
  const hardest = bite * (1 + ground.bounce) * Math.max(0, -into);
  const push = Math.min(hardest, sliding * CATCH) / sliding;
  const keep = 1 - ground.soft;
  vel.x = (vel.x - n.x * into - slip.x * push) * keep;
  vel.y = (vel.y - n.y * into - slip.y * push) * keep;
  vel.z = (vel.z - n.z * into - slip.z * push) * keep;
  // A real ball loses more spin than this in one bounce. Keeping some back is
  // what lets a wedge hop, hop and then spin back.
  const used = (slip.x * heading.x + slip.z * heading.z) * push;
  ball.spin = Math.max(0, edge - used * SPIN_USED) * (keep / SURFACE_SPEED);
  // The bite can check the ball in the air but only starts to send it back.
  const along = vel.x * heading.x + vel.z * heading.z;
  if (used > 0 && along < -1) {
    vel.x -= heading.x * (along + 1);
    vel.z -= heading.z * (along + 1);
  }

  const rebound = Math.max(0, -into) * ground.bounce;
  ball.bounces++;
  if (rebound > 0.9) {
    vel.x += n.x * rebound;
    vel.y += n.y * rebound;
    vel.z += n.z * rebound;
  } else {
    ball.mode = "roll";
    vel.y = 0;
  }
}

/** Whether a ball in a bunker is on a steep side, with more sand below it. */
function onBank(pos: Vec, slope: { x: number; z: number }) {
  const steep = Math.hypot(slope.x, slope.z);
  if (steep < SAND_HOLDS) return false;
  const x = pos.x - (slope.x / steep) * 2;
  const z = pos.z - (slope.z / steep) * 2;
  return surfaceAt(x, z) === "sand";
}

function roll(ball: Ball, cup: { x: number; z: number }, dt: number) {
  const { pos, vel } = ball;
  const surface = surfaceAt(pos.x, pos.z);
  if (surface === "water") {
    ball.mode = "water";
    return;
  }
  const slope = slopeAt(pos.x, pos.z);
  const friction =
    surface === "sand" && onBank(pos, slope)
      ? SAND_BANK
      : GROUND[surface].friction;
  const pull = (GRAVITY * 5) / 7;
  const ax = -slope.x * pull;
  const az = -slope.z * pull;

  // Any backspin left drags the ball back until it's rolling with its spin.
  if (ball.spin > 0) {
    const { heading } = ball;
    const edge = ball.spin * SURFACE_SPEED;
    if (vel.x * heading.x + vel.z * heading.z > -Math.min(edge, FASTEST_BACK)) {
      vel.x -= heading.x * SKID * dt;
      vel.z -= heading.z * SKID * dt;
      ball.spin = Math.max(0, edge - SKID * SPIN_DOWN * dt) / SURFACE_SPEED;
    } else {
      ball.spin = 0;
    }
  }
  const speed = Math.hypot(vel.x, vel.z);

  if (ball.spin === 0 && speed <= friction * dt * 1.5 && Math.hypot(ax, az) <= friction) {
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
    const floor = floorAt(pos.x, pos.z);
    if (pos.y <= floor && vel.y <= 0) {
      pos.y = floor;
      land(ball);
    } else if (pos.y < floor) {
      pos.y = floor;
    }
  }
}

const CALM: Vec = { x: 0, y: 0, z: 0 };

/** How a club sends the ball off, before any mistake. */
export type Strike = {
  launch: number; // radians
  /** Backspin for each yard a second of ball speed. */
  spinRate: number;
  curve: number;
};

/** Sets the ball flying. `direction` is 0 up the hole and positive right. */
export function strike(ball: Ball, shot: Strike, speed: number, direction: number) {
  const flat = Math.cos(shot.launch) * speed;
  ball.mode = "air";
  ball.time = 0;
  ball.bounces = 0;
  ball.treesHit = [];
  ball.spin = shot.spinRate * speed;
  ball.curve = shot.curve;
  ball.heading = { x: Math.sin(direction), z: -Math.cos(direction) };
  ball.vel = {
    x: ball.heading.x * flat,
    y: Math.sin(shot.launch) * speed,
    z: ball.heading.z * flat,
  };
}

/** The flight over flat ground with no wind, hit straight up the hole. */
export function flightPath(shot: Strike, speed: number) {
  const ball = makeBall(0, 0);
  const { pos } = ball;
  strike(ball, shot, speed, 0);
  pos.y = 0;
  const path: Vec[] = [{ ...pos }];
  while (pos.y >= 0 && ball.time < 15) {
    ball.time += STEP;
    accelerate(ball, CALM, 0, STEP);
    pos.x += ball.vel.x * STEP;
    pos.y += ball.vel.y * STEP;
    pos.z += ball.vel.z * STEP;
    if (Math.hypot(pos.x, pos.z) > path.length * 8) path.push({ ...pos });
  }
  path.push({ ...pos });
  return path;
}

/** Finds the ball speed that carries a given distance. */
export function speedForCarry(carry: number, shot: Strike) {
  let low = 0;
  let high = 110;
  for (let i = 0; i < 18; i++) {
    const mid = (low + high) / 2;
    const path = flightPath(shot, mid);
    const end = path[path.length - 1];
    if (Math.hypot(end.x, end.z) < carry) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/** Finds the speed that rolls a putt a given distance on a flat green. */
export function speedForPutt(yards: number) {
  return Math.sqrt(2 * GROUND.green.friction * yards);
}
