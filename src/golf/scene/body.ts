import * as THREE from "three";

/**
 * A closed skin around a line of rings. The golfer is made of these: the rings
 * are placed again every frame, so sleeves, trousers and the torso bend
 * smoothly instead of hinging.
 */
export class Tube {
  readonly geometry = new THREE.BufferGeometry();
  private readonly positions: THREE.BufferAttribute;

  constructor(readonly rings: number, private readonly sides = 18) {
    this.positions = new THREE.BufferAttribute(
      new Float32Array(rings * sides * 3),
      3
    );
    const index: number[] = [];
    for (let r = 0; r < rings - 1; r++) {
      for (let s = 0; s < sides; s++) {
        const a = r * sides + s;
        const b = r * sides + ((s + 1) % sides);
        index.push(a, b, b + sides, a, b + sides, a + sides);
      }
    }
    this.geometry.setAttribute("position", this.positions);
    this.geometry.setIndex(index);
  }

  /**
   * Places one ring. `side` and `front` are unit vectors across it, and
   * `ripple` pushes it in and out for folds in cloth.
   */
  ring(
    ring: number,
    center: THREE.Vector3,
    side: THREE.Vector3,
    front: THREE.Vector3,
    width: number,
    depth: number,
    ripple = 0
  ) {
    for (let s = 0; s < this.sides; s++) {
      const angle = (s / this.sides) * Math.PI * 2;
      const fold = 1 + ripple * Math.sin(angle * 3 + ring * 1.9);
      const w = Math.cos(angle) * width * fold;
      const d = Math.sin(angle) * depth * fold;
      this.positions.setXYZ(
        ring * this.sides + s,
        center.x + side.x * w + front.x * d,
        center.y + side.y * w + front.y * d,
        center.z + side.z * w + front.z * d
      );
    }
  }

  finish() {
    this.positions.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}

const p = new THREE.Vector3();
const ahead = new THREE.Vector3();
const tangent = new THREE.Vector3();
const side = new THREE.Vector3();
const front = new THREE.Vector3();
const q0 = new THREE.Vector3();
const q2 = new THREE.Vector3();
const ROUND = 0.13;

/** A point on the line a-b-c with the corner at b rounded off. */
function along(
  out: THREE.Vector3,
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  t: number
) {
  if (t <= 0.5 - ROUND) return out.lerpVectors(a, b, t * 2);
  if (t >= 0.5 + ROUND) return out.lerpVectors(b, c, t * 2 - 1);
  const u = (t - 0.5 + ROUND) / (2 * ROUND);
  q0.lerpVectors(a, b, 1 - 2 * ROUND);
  q2.lerpVectors(b, c, 2 * ROUND);
  return out
    .set(0, 0, 0)
    .addScaledVector(q0, (1 - u) * (1 - u))
    .addScaledVector(b, 2 * u * (1 - u))
    .addScaledVector(q2, u * u);
}

/**
 * Wraps a tube around a bent limb, from `from` to `to` along a-b-c (0 to 1).
 * `radius` gives the thickness at each point, and both ends are closed.
 */
export function wrapLimb(
  tube: Tube,
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  reference: THREE.Vector3,
  radius: (t: number) => number,
  from = 0,
  to = 1,
  ripple = 0
) {
  const last = tube.rings - 1;
  for (let i = 0; i <= last; i++) {
    const k = Math.min(1, Math.max(0, (i - 1) / (last - 2)));
    const t = from + (to - from) * k;
    along(p, a, b, c, t);
    along(ahead, a, b, c, Math.min(1, t + 0.02));
    along(tangent, a, b, c, t - 0.02);
    tangent.subVectors(ahead, tangent).normalize();
    side.crossVectors(reference, tangent).normalize();
    front.crossVectors(tangent, side);
    const r = i === 0 || i === last ? 0.0005 : radius(t);
    tube.ring(i, p, side, front, r, r, ripple);
  }
  tube.finish();
}

const reach = new THREE.Vector3();
const bend = new THREE.Vector3();

/** Finds the elbow for an arm from `shoulder` to `hand`, bending to `pole`. */
export function elbow(
  out: THREE.Vector3,
  shoulder: THREE.Vector3,
  hand: THREE.Vector3,
  upper: number,
  lower: number,
  pole: THREE.Vector3
) {
  reach.subVectors(hand, shoulder);
  const length = reach.length();
  reach.divideScalar(length || 1);
  if (length >= upper + lower) {
    return out.lerpVectors(shoulder, hand, upper / (upper + lower));
  }
  const x = (length * length + upper * upper - lower * lower) / (2 * length);
  const height = Math.sqrt(Math.max(0, upper * upper - x * x));
  bend.copy(pole).addScaledVector(reach, -pole.dot(reach)).normalize();
  return out
    .copy(shoulder)
    .addScaledVector(reach, x)
    .addScaledVector(bend, height);
}

/** Closes the start of a limb with a dome instead of a flat end. */
export function dome(t: number, start: number, end: number) {
  if (t >= end) return 1;
  const k = Math.min(1, (end - t) / (end - start));
  return Math.sqrt(1 - k * k);
}

/** Reads a value off a smooth curve through evenly spaced key points. */
export function profile(points: number[], t: number) {
  const x = Math.min(0.9999, Math.max(0, t)) * (points.length - 1);
  const i = Math.floor(x);
  const f = x - i;
  const p1 = points[i];
  const p2 = points[i + 1];
  const p0 = points[i - 1] ?? p1;
  const p3 = points[i + 2] ?? p2;
  return (
    p1 +
    0.5 *
      f *
      (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)))
  );
}
