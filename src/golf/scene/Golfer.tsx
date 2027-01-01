import { useFrame } from "@react-three/fiber";
import React, { useMemo, useRef } from "react";
import * as THREE from "three";
import { game } from "../game/Game";
import { CLUBS, isWood } from "../game/clubs";
import { heightAt } from "../game/course";
import { INK } from "./palette";
import { Tube, dome, elbow, profile, wrapLimb } from "./body";
import { AT, addressPose, fullSwing } from "./swing";

// Local space: the golfer stands at the origin facing +x with the ball at
// STANCE. The target is toward -z.
const STANCE = 0.92;
const PIVOT = new THREE.Vector3(0.23, 1.42, 0); // the arms swing around this
const HANDS = new THREE.Vector3(0.33, 0.78, 0); // hanging just under the chin
const ARMS = HANDS.distanceTo(PIVOT);
const CLUB = Math.hypot(STANCE - HANDS.x, HANDS.y);
// A putt swings on these planes. The full swing is in swing.ts.
const ARM_TILT = Math.atan2(HANDS.x - PIVOT.x, PIVOT.y - HANDS.y);
const CLUB_TILT = Math.atan2(STANCE - HANDS.x, HANDS.y);
const UPPER_ARM = 0.345;
const FOREARM = 0.35;

const smooth = (from: number, to: number, value: number) =>
  THREE.MathUtils.smoothstep(value, from, to);
const mix = THREE.MathUtils.lerp;

/**
 * Where a putting stroke is, in radians of arm swing. The backstroke follows
 * the meter, and the stroke through is timed to meet the ball at the moment it
 * leaves, speeding up into it.
 */
function puttingStroke() {
  const { phase, meter, power, sinceHit } = game;
  const back = (value: number) => Math.sin((value / 110) * (Math.PI / 2));
  if (phase === "power") return -back(meter);
  if (phase === "tap") {
    // Settle, then a short stroke back and through.
    const t = game.tapProgress;
    if (t < 0.7) return -back(power) * smooth(0.25, 0.7, t);
    return -back(power) * (1 - ((t - 0.7) / 0.3) ** 2);
  }
  if (phase === "accuracy" && game.drag) return -back(meter);
  if (phase === "accuracy") {
    const { impactAt, meterSpeed } = game;
    const duration = Math.min(0.5, (power - impactAt) / meterSpeed);
    const left = (meter - impactAt) / meterSpeed;
    const t = Math.min(1, Math.max(0, 1 - left / duration));
    return -back(power) * (1 - t * t);
  }
  if (phase === "flight" || phase === "result" || phase === "done") {
    const t = Math.min(1, sinceHit / 0.8);
    return back(power) * 1.15 * (1 - (1 - t) ** 3);
  }
  return 0;
}

const FORWARD = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);

/** Flat color, lit but never shiny. */
const cloth = (color: string) =>
  new THREE.MeshLambertMaterial({ color });

/** Dressed like Sam: yellow cap, navy T-shirt, grey trousers, gum soles. */
function makeMaterials() {
  return {
    skin: cloth(SKIN),
    head: new THREE.MeshLambertMaterial({ vertexColors: true }),
    brow: cloth("#5d4030"),
    shirt: cloth("#2c3a63"),
    trousers: cloth("#8d92a0"),
    cap: cloth("#ffd92e"),
    white: cloth("#ffffff"),
    sole: cloth("#d9a765"),
    dark: cloth("#23282c"),
    steel: cloth("#8b979e"),
    graphite: cloth(INK),
  };
}

const SKIN = "#eab28e";
const STUBBLE = "#c99478";

/**
 * A head in profile: long skull, narrower jaw, tucked nape. The scalp and jaw
 * are shaded for a shaved head and a day or two of beard.
 */
function skullGeometry() {
  // Turned so the seam is behind an ear, not down the back of the head.
  const geometry = new THREE.SphereGeometry(1, 48, 36).rotateY(Math.PI / 2);
  const position = geometry.attributes.position;
  const skin = new THREE.Color(SKIN);
  const stubble = new THREE.Color(STUBBLE);
  const shade = new THREE.Color();
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    let x = position.getX(i);
    const y = position.getY(i);
    let z = position.getZ(i);
    const scalp = smooth(-0.35, -0.05, y) * smooth(0.3, 0, x);
    const beard = smooth(-0.3, -0.55, y) * smooth(-0.1, 0.25, x);
    shade
      .lerpColors(skin, stubble, Math.max(scalp * 0.6, beard * 0.8))
      .toArray(colors, i * 3);
    if (y < 0) z *= 1 + y * 0.28;
    if (y < -0.1 && x < 0) x *= 1 + (y + 0.1) * 0.5;
    if (y < -0.35 && x > 0) x *= 1.08;
    position.setXYZ(i, x * 0.107, y * 0.13, z * 0.082);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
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
      flat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.08, 0)),
      // Up on the toe, with the sole facing away from the target.
      onToe: new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(
          new THREE.Vector3(0.15, -0.94, -0.3).normalize(),
          new THREE.Vector3(0.05, 0.31, -0.95).normalize(),
          new THREE.Vector3(0.98, 0.13, 0.09).normalize()
        )
      ),
      pose: [] as number[],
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
    const underfoot = heightAt(x, z);
    root.current.position.set(x, underfoot, z);
    // On a side slope the golfer leans with it, so the club still meets the ball.
    const lean = Math.atan2(heightAt(shotFrom.x, shotFrom.z) - underfoot, STANCE);
    root.current.rotation.set(0, -aim, lean, "YXZ");
    root.current.visible = !["holed", "done", "title", "loading"].includes(phase);
    if (!root.current.visible) return;

    const { pose } = v;
    if (game.putting) {
      const stroke = puttingStroke();
      addressPose(pose);
      onPlane(v.grip, PIVOT, ARMS, stroke, ARM_TILT);
      onPlane(v.clubhead, v.grip, 1, stroke, CLUB_TILT);
      v.shaft.subVectors(v.clubhead, v.grip);
      pose[AT.chest] = stroke * 0.15;
    } else {
      fullSwing(pose);
      v.grip.fromArray(pose, AT.hands);
      v.shaft.fromArray(pose, AT.shaft).normalize();
    }

    // Hands and club, with the face square to the shaft and the toe.
    v.toe.fromArray(pose, AT.toe);
    v.face.crossVectors(v.toe, v.shaft).normalize();
    club.current.position.copy(v.grip);
    v.front.copy(v.shaft).negate();
    v.side.copy(v.face).negate();
    v.toe.crossVectors(v.front, v.side);
    v.basis.makeBasis(v.toe, v.front, v.side);
    club.current.quaternion.setFromRotationMatrix(v.basis);

    const hipTurn = pose[AT.hips];
    const chestTurn = pose[AT.chest];
    v.pelvis.fromArray(pose, AT.pelvis);
    const spineAt = (out: THREE.Vector3, t: number) => {
      // Hinged at the hips with a flat back, rounding only a touch at the top.
      const angle = pose[AT.lean] * (0.94 + t * 0.08);
      return out.set(
        v.pelvis.x + Math.sin(angle) * t * 0.62,
        v.pelvis.y + Math.cos(angle) * t * 0.62,
        v.pelvis.z + pose[AT.tilt] * t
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
      loose: (t: number) => number,
      ripple: number
    ) => {
      const last = tube.rings - 1;
      for (let i = 0; i <= last; i++) {
        const k = Math.min(1, Math.max(0, (i - 1) / (last - 2)));
        const t = mix(from, to, k);
        spineAt(v.center, t);
        ringAxes(mix(hipTurn, chestTurn, smooth(0.1, 0.8, t)));
        const extra = loose(t);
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
    wrapTorso(tubes.hips, -0.195, 0.2, () => 0.002, 0);
    // The T-shirt hangs loose over the waistband.
    wrapTorso(tubes.shirt, 0.03, 1, (t) => mix(0.02, 0.004, smooth(0, 0.45, t)), 0.006);

    // Head: on the ball until well after it's gone, then up to watch it.
    const look = pose[AT.look];
    v.headAt
      .copy(v.neck)
      .add(v.hip.set(mix(0.12, 0.09, look), mix(0.13, 0.17, look), 0));
    head.current.position.copy(v.headAt);
    head.current.rotation.set(0, look * 1.45, mix(-0.85, 0.02, look));
    collar.current.position.copy(v.neck).addScaledVector(v.spine, -0.005);
    collar.current.quaternion.setFromUnitVectors(UP, v.spine);
    v.hip.lerpVectors(v.neck, v.headAt, 0.5);
    v.center.copy(v.neck).addScaledVector(v.spine, -0.05);
    wrapLimb(tubes.neck, v.center, v.hip, v.headAt, FORWARD, () => 0.062);

    for (const i of [0, 1]) {
      const way = i === 0 ? -1 : 1; // 0 is the lead side, toward the target
      const shoulder = v.shoulders[i];
      const heel = i === 1 ? pose[AT.heel] : 0;
      const foot = feet.current[i]!;

      // Feet. The trailing one rolls up over its toe as the hips come through.
      if (i === 0) {
        foot.position.set(0, 0, -0.28);
        foot.rotation.set(0, 0.3, 0);
      } else {
        foot.quaternion.slerpQuaternions(v.flat, v.onToe, heel);
        v.toe.set(0.2, 0, 0).applyQuaternion(foot.quaternion);
        foot.position
          .set(mix(0.2, 0.27, heel), mix(0, 0.03, heel), mix(0.296, 0.17, heel))
          .sub(v.toe);
      }
      v.ankle.set(0, 0.1, 0).applyQuaternion(foot.quaternion).add(foot.position);

      // Legs.
      ringAxes(hipTurn);
      v.hip.copy(v.pelvis).addScaledVector(v.side, way * 0.085);
      const knee = i === 0 ? AT.leadKnee : AT.trailKnee;
      v.knee.set(pose[knee], mix(0.53, 0.57, heel), pose[knee + 1]);
      wrapLimb(
        tubes.legs[i],
        v.hip,
        v.knee,
        v.ankle,
        FORWARD,
        (t) =>
          profile([0.118, 0.118, 0.108, 0.099, 0.096, 0.094, 0.098], t) *
          dome(t, -0.1, 0.02),
        -0.098,
        1,
        0.022
      );

      // Arms, from the turned shoulders to the grip.
      spineAt(shoulder, 0.86);
      ringAxes(chestTurn);
      shoulder.addScaledVector(v.side, way * 0.186);
      v.hand.copy(v.grip).addScaledVector(v.shaft, way * 0.045);
      v.pole.set(-0.35, -1, way * 0.12);
      elbow(v.elbow, shoulder, v.hand, UPPER_ARM, FOREARM, v.pole);
      v.reference.subVectors(v.elbow, shoulder).cross(v.sleeve.subVectors(v.hand, v.elbow));
      if (v.reference.lengthSq() < 1e-6) v.reference.set(0.3, 0.2, 1);
      v.reference.normalize();
      wrapLimb(tubes.arms[i], shoulder, v.elbow, v.hand, v.reference, (t) =>
        profile([0.06, 0.063, 0.058, 0.052, 0.058, 0.047, 0.034], t),
        0.14
      );
      wrapLimb(
        tubes.sleeves[i],
        shoulder,
        v.elbow,
        v.hand,
        v.reference,
        (t) =>
          profile([0.095, 0.094, 0.09, 0.088], t / 0.36) * dome(t, -0.12, 0.02),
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

    const inHand = CLUBS[game.club];
    putter.current.visible = game.putting;
    wood.current.visible = isWood(inHand);
    iron.current.visible = !game.putting && !wood.current.visible;
    wood.current.scale.setScalar(inHand.name === "Driver" ? 1 : inHand.name === "3 Wood" ? 0.78 : 0.66);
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
        material={materials.shirt}
        rotation={[Math.PI / 2, 0, 0]}
        castShadow
      >
        <cylinderGeometry args={[0.068, 0.078, 0.026, 20, 1, true]} />
      </mesh>

      <group ref={head} rotation-order="YZX">
        {part("head", shapes.skull, [0, 0, 0])}
        {part("skin", shapes.ball, [0.108, -0.012, 0], [0.02, 0.026, 0.014])}
        {part("skin", shapes.ball, [0.09, -0.066, 0], [0.018, 0.009, 0.026])}
        {part("dark", shapes.ball, [0.092, 0.018, 0.031], [0.011, 0.007, 0.013])}
        {part("dark", shapes.ball, [0.092, 0.018, -0.031], [0.011, 0.007, 0.013])}
        {part("skin", shapes.ball, [-0.004, -0.008, 0.082], [0.02, 0.031, 0.01], [0, 0.3, 0])}
        {part("skin", shapes.ball, [-0.004, -0.008, -0.082], [0.02, 0.031, 0.01], [0, -0.3, 0])}
        {part("brow", shapes.ball, [0.093, 0.032, 0.031], [0.009, 0.004, 0.017])}
        {part("brow", shapes.ball, [0.093, 0.032, -0.031], [0.009, 0.004, 0.017])}
        {/* five-panel cap, strap at the back */}
        {part("cap", shapes.cap, [0, 0.036, 0], [0.118, 0.116, 0.094])}
        {part("cap", shapes.ball, [0.12, 0.042, 0], [0.078, 0.007, 0.072], [0, 0, -0.2])}
        {part("cap", shapes.ball, [0, 0.152, 0], 0.007)}
        {part("dark", shapes.ball, [-0.108, 0.044, 0], [0.014, 0.008, 0.04])}
      </group>

      {[0, 1].map((i) => (
        <group key={i} ref={(group) => (feet.current[i] = group)}>
          {part("white", shapes.shoe, [0.075, 0.052, 0])}
          {part("sole", shapes.sole, [0.075, 0.014, 0])}
          {part("shirt", shapes.ball, [-0.055, 0.066, 0], [0.03, 0.026, 0.045])}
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
