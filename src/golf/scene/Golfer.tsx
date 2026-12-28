import { useFrame } from "@react-three/fiber";
import React, { useMemo, useRef } from "react";
import * as THREE from "three";
import { game } from "../game/Game";
import { CLUBS } from "../game/clubs";
import { heightAt } from "../game/course";
import { Tube, dome, elbow, profile, wrapLimb } from "./body";

// Local space: the golfer stands at the origin facing +x with the ball at
// STANCE. The target is toward -z.
const STANCE = 0.92;
const PIVOT = new THREE.Vector3(0.23, 1.42, 0); // the arms swing around this
const HANDS = new THREE.Vector3(0.33, 0.78, 0); // hanging just under the chin
const ARMS = HANDS.distanceTo(PIVOT);
const CLUB = Math.hypot(STANCE - HANDS.x, HANDS.y);
// The arms hang almost straight down at address while the club reaches out to
// the ball. Both settle onto one plane as the swing gets going.
const ARM_TILT = Math.atan2(HANDS.x - PIVOT.x, PIVOT.y - HANDS.y);
const CLUB_TILT = Math.atan2(STANCE - HANDS.x, HANDS.y);
const SWING_TILT = 0.56;
const UPPER_ARM = 0.36;
const FOREARM = 0.36;

const smooth = (from: number, to: number, value: number) =>
  THREE.MathUtils.smoothstep(value, from, to);
const mix = THREE.MathUtils.lerp;

/** How far back the club goes for a point on the meter, from 0 to 1. */
function backswing(meter: number) {
  if (game.putting) return 0.42 * Math.sin((meter / 110) * (Math.PI / 2));
  return Math.sin(Math.min(1, meter / 90) * (Math.PI / 2));
}

/**
 * Where the swing is: 0 at address, -1 at the top, +1 at the finish. The
 * backswing follows the meter. The downswing is timed to meet the ball at the
 * moment it leaves, speeding up into it, and the follow-through carries that
 * speed on and slows into the finish.
 */
function swingPosition() {
  const { phase, meter, power, putting, sinceHit } = game;
  if (phase === "power") return -backswing(meter);
  if (phase === "accuracy") {
    const { impactAt, meterSpeed } = game;
    const duration = Math.min(
      putting ? 0.5 : 0.42,
      (power - impactAt) / meterSpeed
    );
    const left = (meter - impactAt) / meterSpeed;
    const t = Math.min(1, Math.max(0, 1 - left / duration));
    return -backswing(power) * (1 - t * t);
  }
  if (phase === "flight" || phase === "result" || phase === "done") {
    const end = putting
      ? backswing(power) * 1.15
      : 0.35 + 0.65 * Math.min(1, power / 100);
    const t = Math.min(1, sinceHit / (putting ? 0.8 : 1.1));
    return end * (1 - (1 - t) ** (putting ? 3 : 4));
  }
  return 0;
}

const FORWARD = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);

const cloth = (color: string) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85 });

function makeMaterials() {
  return {
    skin: new THREE.MeshStandardMaterial({ color: "#c98f68", roughness: 0.6 }),
    shirt: cloth("#dda52c"),
    trousers: cloth("#33415c"),
    belt: new THREE.MeshStandardMaterial({ color: "#1c1a19", roughness: 0.45 }),
    white: cloth("#eeebe0"),
    sole: cloth("#40413f"),
    hair: cloth("#3b2a1e"),
    dark: cloth("#1d1a18"),
    steel: new THREE.MeshStandardMaterial({
      color: "#d4d9dd",
      roughness: 0.3,
      metalness: 0.35,
    }),
    graphite: new THREE.MeshStandardMaterial({
      color: "#23262b",
      roughness: 0.3,
    }),
  };
}

/** A head in profile: long skull, narrower jaw, tucked nape. */
function skullGeometry() {
  const geometry = new THREE.SphereGeometry(1, 32, 24);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    let x = position.getX(i);
    const y = position.getY(i);
    let z = position.getZ(i);
    if (y < 0) z *= 1 + y * 0.28;
    if (y < -0.1 && x < 0) x *= 1 + (y + 0.1) * 0.5;
    if (y < -0.35 && x > 0) x *= 1.08;
    position.setXYZ(i, x * 0.107, y * 0.13, z * 0.082);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** The face of an iron seen from the front, with the shaft joining the heel. */
function ironGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.008, 0.045);
  shape.lineTo(-0.01, 0.004);
  shape.quadraticCurveTo(0.03, -0.006, 0.072, 0.004);
  shape.quadraticCurveTo(0.092, 0.03, 0.082, 0.068);
  shape.quadraticCurveTo(0.075, 0.074, 0.066, 0.068);
  shape.lineTo(0.012, 0.034);
  shape.lineTo(0.008, 0.045);
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelSize: 0.003,
    bevelThickness: 0.004,
    bevelSegments: 2,
  });
}

/** A point `length` from `origin` at `angle`, in a plane leaning by `tilt`. */
function onPlane(
  out: THREE.Vector3,
  origin: THREE.Vector3,
  length: number,
  angle: number,
  tilt: number
) {
  return out.set(
    origin.x + Math.sin(tilt) * Math.cos(angle) * length,
    origin.y - Math.cos(tilt) * Math.cos(angle) * length,
    origin.z - Math.sin(angle) * length
  );
}

type Part = keyof ReturnType<typeof makeMaterials>;

function Golfer() {
  const root = useRef<THREE.Group>(null!);
  const head = useRef<THREE.Group>(null!);
  const collar = useRef<THREE.Mesh>(null!);
  const club = useRef<THREE.Group>(null!);
  const hands = useRef<(THREE.Mesh | null)[]>([]);
  const feet = useRef<(THREE.Group | null)[]>([]);
  const iron = useRef<THREE.Mesh>(null!);
  const wood = useRef<THREE.Group>(null!);
  const putter = useRef<THREE.Mesh>(null!);

  const materials = useMemo(makeMaterials, []);
  const shapes = useMemo(
    () => ({
      skull: skullGeometry(),
      ball: new THREE.SphereGeometry(1, 20, 14),
      cap: new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      shoe: new THREE.CapsuleGeometry(0.055, 0.21, 8, 16)
        .rotateZ(Math.PI / 2)
        .scale(1, 0.85, 1),
      sole: new THREE.CapsuleGeometry(0.056, 0.21, 6, 16)
        .rotateZ(Math.PI / 2)
        .scale(1.02, 0.22, 1.02),
      iron: ironGeometry(),
    }),
    []
  );

  // Everything that bends. The second item is the material.
  const tubes = useMemo(
    () => ({
      hips: new Tube(14, 24),
      belt: new Tube(4, 24),
      shirt: new Tube(18, 28),
      yoke: new Tube(14),
      neck: new Tube(6),
      legs: [new Tube(20), new Tube(20)],
      arms: [new Tube(18, 14), new Tube(18, 14)],
      sleeves: [new Tube(20), new Tube(20)],
    }),
    []
  );
  const skins: [Tube, Part][] = [
    [tubes.hips, "trousers"],
    [tubes.belt, "belt"],
    [tubes.shirt, "shirt"],
    [tubes.yoke, "shirt"],
    [tubes.neck, "skin"],
    [tubes.legs[0], "trousers"],
    [tubes.legs[1], "trousers"],
    [tubes.arms[0], "skin"],
    [tubes.arms[1], "skin"],
    [tubes.sleeves[0], "shirt"],
    [tubes.sleeves[1], "shirt"],
  ];

  const v = useMemo(() => {
    const vector = () => new THREE.Vector3();
    return {
      pelvis: vector(),
      spine: vector(),
      neck: vector(),
      center: vector(),
      facing: vector(),
      side: vector(),
      front: vector(),
      grip: vector(),
      clubhead: vector(),
      shaft: vector(),
      face: vector(),
      toe: vector(),
      hip: vector(),
      knee: vector(),
      ankle: vector(),
      shoulders: [vector(), vector()],
      sleeve: vector(),
      hand: vector(),
      elbow: vector(),
      pole: vector(),
      reference: vector(),
      headAt: vector(),
      basis: new THREE.Matrix4(),
    };
  }, []);

  useFrame(() => {
    // Stand where the shot was hit from, not where the ball is now, with the
    // clubhead just behind the ball.
    const { shotFrom, aim, phase } = game;
    const cos = Math.cos(aim);
    const sin = Math.sin(aim);
    const behind = 0.055;
    const x = shotFrom.x - cos * (STANCE + 0.03) - sin * behind;
    const z = shotFrom.z - sin * (STANCE + 0.03) + cos * behind;
    root.current.position.set(x, heightAt(x, z), z);
    root.current.rotation.y = -aim;
    root.current.visible = phase !== "done" && phase !== "title";
    if (!root.current.visible) return;

    const s = swingPosition();
    const { putting } = game;
    const through = putting ? 0 : smooth(0.12, 1, s); // 0 to 1 past the ball
    const back = putting ? 0 : Math.max(0, -s);

    // Hands and club, turning in the swing plane.
    const arms = s * 2.4;
    const hinge = putting
      ? 0
      : Math.sign(s) * Math.max(0, Math.abs(s) - 0.1) * 2.05;
    const settled = putting ? 0 : smooth(0, 0.7, Math.abs(s));
    const clubTilt = mix(CLUB_TILT, SWING_TILT, settled);
    onPlane(v.grip, PIVOT, ARMS, arms, mix(ARM_TILT, SWING_TILT, settled));
    onPlane(v.clubhead, v.grip, CLUB, arms + hinge, clubTilt);
    v.shaft.subVectors(v.clubhead, v.grip).normalize();
    const turned = arms + hinge;
    v.face.set(
      -Math.sin(clubTilt) * Math.sin(turned),
      Math.cos(clubTilt) * Math.sin(turned),
      -Math.cos(turned)
    );
    club.current.position.copy(v.grip);
    v.front.copy(v.shaft).negate();
    v.side.copy(v.face).negate();
    v.toe.crossVectors(v.front, v.side);
    v.basis.makeBasis(v.toe, v.front, v.side);
    club.current.quaternion.setFromRotationMatrix(v.basis);

    // Hips slide and open toward the target, and the spine comes up.
    const lean = mix(0.58, 0.12, through);
    const hipTurn = back * -0.6 + through * 1.35;
    const chestTurn = putting ? s * 0.35 : back * -1.5 + through * 1.65;
    v.pelvis.set(mix(-0.08, 0.02, through), 0.97 + through * 0.03, back * 0.03 - through * 0.12);
    const spineAt = (out: THREE.Vector3, t: number) => {
      // Hinged at the hips with a flat back, rounding only a touch at the top.
      const angle = lean * (0.94 + t * 0.08);
      return out.set(
        v.pelvis.x + Math.sin(angle) * t * 0.62,
        v.pelvis.y + Math.cos(angle) * t * 0.62,
        v.pelvis.z + through * t * 0.02
      );
    };
    spineAt(v.neck, 1);
    v.spine.subVectors(v.neck, v.pelvis).normalize();
    const ringAxes = (turn: number) => {
      v.facing.set(Math.cos(turn), 0, -Math.sin(turn));
      v.side.crossVectors(v.facing, v.spine).normalize();
      v.front.crossVectors(v.spine, v.side);
    };
    const wrapTorso = (
      tube: Tube,
      from: number,
      to: number,
      extra: number,
      ripple: number
    ) => {
      const last = tube.rings - 1;
      for (let i = 0; i <= last; i++) {
        const k = Math.min(1, Math.max(0, (i - 1) / (last - 2)));
        const t = mix(from, to, k);
        spineAt(v.center, t);
        ringAxes(mix(hipTurn, chestTurn, smooth(0.1, 0.8, t)));
        const end = i === 0 || i === last ? 0.02 : dome(t, -0.2, 0);
        // Chest forward of the spine, seat behind it.
        v.center.addScaledVector(v.front, profile([-0.034, -0.01, 0.008, 0.02, 0.02, 0], t));
        tube.ring(
          i,
          v.center,
          v.side,
          v.front,
          (profile([0.165, 0.176, 0.15, 0.185, 0.222, 0.222, 0.08], t) + extra) * end,
          (profile([0.12, 0.134, 0.11, 0.13, 0.15, 0.122, 0.074], t) + extra) * end,
          ripple
        );
      }
      tube.finish();
    };
    wrapTorso(tubes.hips, -0.195, 0.2, 0.002, 0);
    wrapTorso(tubes.belt, 0.17, 0.225, 0.006, 0);
    wrapTorso(tubes.shirt, 0.21, 1, 0.004, 0.005);

    // Head: on the ball until well after it's gone, then up to watch it.
    const look = putting ? 0 : smooth(0.35, 1, s);
    v.headAt
      .copy(v.neck)
      .add(v.hip.set(mix(0.12, 0.03, look), mix(0.13, 0.19, look), 0));
    head.current.position.copy(v.headAt);
    head.current.rotation.set(0, look * 1.45, mix(-0.85, 0.02, look));
    collar.current.position.copy(v.neck).addScaledVector(v.spine, -0.005);
    collar.current.quaternion.setFromUnitVectors(UP, v.spine);
    v.hip.lerpVectors(v.neck, v.headAt, 0.5);
    v.center.copy(v.neck).addScaledVector(v.spine, -0.05);
    wrapLimb(tubes.neck, v.center, v.hip, v.headAt, FORWARD, () => 0.062);

    for (const i of [0, 1]) {
      const way = i === 0 ? -1 : 1; // 0 is the lead side, toward the target
      const trailing = i === 1 ? through : 0;
      const shoulder = v.shoulders[i];

      // Legs. At the finish the trailing foot rolls up onto its toe.
      ringAxes(hipTurn);
      v.hip.copy(v.pelvis).addScaledVector(v.side, way * 0.085);
      v.ankle.set(mix(0, 0.03, trailing), mix(0.1, 0.25, trailing), way * 0.28 - trailing * 0.03);
      v.knee.set(
        mix(0.13, 0.17, trailing) - (i === 0 ? through * 0.09 : 0),
        0.53,
        way * 0.235 - trailing * 0.2 + (i === 0 ? back * 0.07 : 0)
      );
      wrapLimb(
        tubes.legs[i],
        v.hip,
        v.knee,
        v.ankle,
        FORWARD,
        (t) =>
          profile([0.116, 0.114, 0.102, 0.09, 0.086, 0.08, 0.082], t) *
          dome(t, -0.1, 0.02),
        -0.098,
        1,
        0.022
      );
      const foot = feet.current[i]!;
      foot.position.set(v.ankle.x, v.ankle.y - 0.1, v.ankle.z);
      foot.rotation.set(0, (i === 0 ? 0.3 : -0.08) + trailing * 0.7, -trailing * 0.95);

      // Arms, from the turned shoulders to the grip.
      spineAt(shoulder, 0.86);
      ringAxes(chestTurn);
      shoulder.addScaledVector(v.side, way * 0.186);
      v.hand.copy(v.grip).addScaledVector(v.shaft, way * 0.045);
      v.pole.set(-0.35, -1, way * 0.35);
      elbow(v.elbow, shoulder, v.hand, UPPER_ARM, FOREARM, v.pole);
      v.reference.subVectors(v.elbow, shoulder).cross(v.sleeve.subVectors(v.hand, v.elbow));
      if (v.reference.lengthSq() < 1e-6) v.reference.set(0.3, 0.2, 1);
      v.reference.normalize();
      wrapLimb(tubes.arms[i], shoulder, v.elbow, v.hand, v.reference, (t) =>
        profile([0.06, 0.062, 0.056, 0.05, 0.055, 0.045, 0.033], t),
        0.14
      );
      wrapLimb(
        tubes.sleeves[i],
        shoulder,
        v.elbow,
        v.hand,
        v.reference,
        (t) =>
          profile([0.094, 0.092, 0.084, 0.08], t / 0.36) * dome(t, -0.12, 0.02),
        -0.118,
        0.36,
        0.02
      );
      const hand = hands.current[i]!;
      hand.position.copy(v.hand);
      hand.quaternion.copy(club.current.quaternion);
    }

    // Muscle across the top of the back, joining the shoulders to the neck.
    spineAt(v.center, 0.9);
    wrapLimb(tubes.yoke, v.shoulders[0], v.center, v.shoulders[1], v.spine, (t) =>
      profile([0.066, 0.096, 0.106, 0.096, 0.066], t)
    );

    const name = CLUBS[game.club].name;
    putter.current.visible = putting;
    wood.current.visible = name === "Driver" || name === "3 Wood";
    iron.current.visible = !putting && !wood.current.visible;
    wood.current.scale.setScalar(name === "Driver" ? 1 : 0.78);
  });

  const part = (
    material: Part,
    geometry: THREE.BufferGeometry,
    position: [number, number, number],
    scale: [number, number, number] | number = 1,
    rotation: [number, number, number] = [0, 0, 0]
  ) => (
    <mesh
      geometry={geometry}
      material={materials[material]}
      position={position}
      scale={scale}
      rotation={rotation}
      castShadow
      receiveShadow
    />
  );

  const length = CLUB;
  return (
    <group ref={root}>
      {skins.map(([tube, material], i) => (
        <mesh
          key={i}
          geometry={tube.geometry}
          material={materials[material]}
          frustumCulled={false}
          castShadow
          receiveShadow
        />
      ))}

      <mesh
        ref={collar}
        material={materials.white}
        rotation={[Math.PI / 2, 0, 0]}
        castShadow
      >
        <cylinderGeometry args={[0.063, 0.072, 0.035, 20, 1, true]} />
      </mesh>

      <group ref={head} rotation-order="YZX">
        {part("skin", shapes.skull, [0, 0, 0])}
        {part("skin", shapes.ball, [0.108, -0.012, 0], [0.02, 0.026, 0.014])}
        {part("skin", shapes.ball, [0.09, -0.066, 0], [0.018, 0.009, 0.026])}
        {part("dark", shapes.ball, [0.092, 0.018, 0.031], [0.011, 0.007, 0.013])}
        {part("dark", shapes.ball, [0.092, 0.018, -0.031], [0.011, 0.007, 0.013])}
        {part("skin", shapes.ball, [-0.004, -0.008, 0.082], [0.02, 0.031, 0.01], [0, 0.3, 0])}
        {part("skin", shapes.ball, [-0.004, -0.008, -0.082], [0.02, 0.031, 0.01], [0, -0.3, 0])}
        {part("hair", shapes.ball, [-0.022, 0.016, 0], [0.094, 0.1, 0.0845])}
        {part("white", shapes.cap, [-0.004, 0.034, 0], [0.117, 0.108, 0.093])}
        {part("white", shapes.ball, [0.115, 0.04, 0], [0.085, 0.008, 0.074], [0, 0, -0.16])}
        {part("trousers", shapes.ball, [-0.004, 0.142, 0], 0.008)}
      </group>

      {[0, 1].map((i) => (
        <group key={i} ref={(group) => (feet.current[i] = group)}>
          {part("white", shapes.shoe, [0.075, 0.052, 0])}
          {part("sole", shapes.sole, [0.075, 0.014, 0])}
        </group>
      ))}
      {[0, 1].map((i) => (
        <mesh
          key={i}
          ref={(mesh) => (hands.current[i] = mesh)}
          geometry={shapes.ball}
          material={i === 0 ? materials.white : materials.skin}
          scale={[0.042, 0.056, 0.04]}
          castShadow
        />
      ))}

      {/* the club hangs down from the hands */}
      <group ref={club}>
        <mesh material={materials.dark} position={[0, -0.02, 0]} castShadow>
          <cylinderGeometry args={[0.015, 0.011, 0.3, 10]} />
        </mesh>
        <mesh material={materials.steel} position={[0, -length / 2 - 0.05, 0]} castShadow>
          <cylinderGeometry args={[0.0075, 0.0055, length - 0.1, 8]} />
        </mesh>
        <group position={[0, -length, 0]} rotation={[0, 0, -CLUB_TILT]}>
          <mesh
            ref={iron}
            geometry={shapes.iron}
            material={materials.steel}
            position={[0, 0.006, -0.006]}
            rotation={[0.35, 0, 0]}
            castShadow
          />
          <group ref={wood}>
            {part("graphite", shapes.ball, [0.05, 0.04, 0.03], [0.068, 0.036, 0.062])}
            {part("steel", shapes.ball, [0.05, 0.036, -0.018], [0.052, 0.028, 0.018])}
          </group>
          <mesh
            ref={putter}
            material={materials.steel}
            position={[0.035, 0.018, 0]}
            castShadow
          >
            <boxGeometry args={[0.12, 0.028, 0.026]} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

export default Golfer;
