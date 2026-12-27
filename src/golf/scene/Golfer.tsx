import { useFrame } from "@react-three/fiber";
import React, { useMemo, useRef } from "react";
import * as THREE from "three";
import { game } from "../game/Game";
import { heightAt } from "../game/course";
import { retro } from "./retro";

// Local space: the golfer stands at the origin facing +x with the ball at
// STANCE. The target is toward -z.
const STANCE = 0.92;
const CHEST = new THREE.Vector3(0.2, 1.42, 0);
const ARMS = 0.78;
const TILT = Math.atan2(STANCE - CHEST.x, CHEST.y);
const REACH = Math.hypot(STANCE - CHEST.x, CHEST.y);

const flat = (color: string) =>
  retro(new THREE.MeshLambertMaterial({ color, flatShading: true }));

const unitBox = new THREE.BoxGeometry(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);
const between = new THREE.Vector3();

/** Stretches a box so it joins two points. */
function join(
  mesh: THREE.Mesh,
  a: THREE.Vector3,
  b: THREE.Vector3,
  thickness: number
) {
  between.subVectors(b, a);
  const length = between.length();
  mesh.position.copy(a).addScaledVector(between, 0.5);
  mesh.scale.set(thickness, length, thickness);
  mesh.quaternion.setFromUnitVectors(UP, between.divideScalar(length || 1));
}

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

function Golfer() {
  const root = useRef<THREE.Group>(null!);
  const torso = useRef<THREE.Group>(null!);
  const leftArm = useRef<THREE.Mesh>(null!);
  const rightArm = useRef<THREE.Mesh>(null!);
  const shaft = useRef<THREE.Mesh>(null!);
  const head = useRef<THREE.Mesh>(null!);
  const heel = useRef<THREE.Mesh>(null!);

  const materials = useMemo(
    () => ({
      skin: flat("#d9a066"),
      shirt: flat("#e8b32a"),
      collar: flat("#f5f0dc"),
      trousers: flat("#37507a"),
      shoes: flat("#f0f0f0"),
      hair: flat("#4a3222"),
      hat: flat("#f5f0dc"),
      band: flat("#37507a"),
      steel: flat("#cfd6dc"),
      club: flat("#3a3f46"),
      shadow: retro(
        new THREE.MeshBasicMaterial({
          color: "#0c2412",
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
        })
      ),
    }),
    []
  );

  const v = useMemo(
    () => ({
      hands: new THREE.Vector3(),
      club: new THREE.Vector3(),
      left: new THREE.Vector3(),
      right: new THREE.Vector3(),
    }),
    []
  );

  /** A point in the swing plane, `length` from `origin` at `angle`. */
  const onPlane = (
    out: THREE.Vector3,
    origin: THREE.Vector3,
    length: number,
    angle: number
  ) =>
    out.set(
      origin.x + Math.sin(TILT) * Math.cos(angle) * length,
      origin.y - Math.cos(TILT) * Math.cos(angle) * length,
      origin.z - Math.sin(angle) * length
    );

  useFrame(() => {
    // Stand where the shot was hit from, not where the ball is now.
    const { shotFrom, aim } = game;
    const cos = Math.cos(aim);
    const sin = Math.sin(aim);
    const x = shotFrom.x - cos * STANCE;
    const z = shotFrom.z - sin * STANCE;
    root.current.position.set(x, heightAt(x, z), z);
    root.current.rotation.y = -aim;
    root.current.visible = game.phase !== "done";

    const s = swingPosition();
    const arms = s * (s < 0 ? 2.75 : 2.6);
    const hinge = game.putting
      ? 0
      : Math.sign(s) * Math.max(0, Math.abs(s) - 0.12) * 1.75;

    // Shoulders turn with the arms, hips follow through the ball.
    torso.current.rotation.y = s * (s < 0 ? 1.35 : 1.7);
    const turn = torso.current.rotation.y;
    const shoulder = (out: THREE.Vector3, side: number) =>
      out.set(
        CHEST.x + 0.02 + Math.sin(turn) * side * 0.24,
        CHEST.y + 0.04,
        side * 0.24 * Math.cos(turn)
      );
    shoulder(v.left, -1);
    shoulder(v.right, 1);
    onPlane(v.hands, CHEST, ARMS, arms);
    onPlane(v.club, v.hands, REACH - ARMS, arms + hinge);

    join(leftArm.current, v.left, v.hands, 0.1);
    join(rightArm.current, v.right, v.hands, 0.1);
    join(shaft.current, v.hands, v.club, 0.028);
    head.current.position.copy(v.club);
    head.current.quaternion.copy(shaft.current.quaternion);
    heel.current.position.x = s > 0.5 ? 0.05 : 0;
    heel.current.rotation.z = s > 0.5 ? -0.5 : 0;
  });

  const box = (
    material: THREE.Material,
    position: [number, number, number],
    scale: [number, number, number],
    rotation: [number, number, number] = [0, 0, 0]
  ) => (
    <mesh
      geometry={unitBox}
      material={material}
      position={position}
      scale={scale}
      rotation={rotation}
    />
  );

  return (
    <group ref={root}>
      <mesh
        material={materials.shadow}
        position={[0.35, 0.03, -0.25]}
        rotation={[-Math.PI / 2, 0, 0.4]}
        scale={[1, 0.45, 1]}
      >
        <circleGeometry args={[0.8, 10]} />
      </mesh>

      {/* legs */}
      {box(materials.shoes, [0.06, 0.05, -0.25], [0.32, 0.1, 0.14])}
      <mesh
        ref={heel}
        geometry={unitBox}
        material={materials.shoes}
        position={[0, 0.05, 0.25]}
        scale={[0.32, 0.1, 0.14]}
      />
      {box(materials.trousers, [0.0, 0.48, -0.19], [0.2, 0.84, 0.19], [0.12, 0, 0])}
      {box(materials.trousers, [0.0, 0.48, 0.19], [0.2, 0.84, 0.19], [-0.12, 0, 0])}
      {box(materials.trousers, [-0.02, 0.9, 0], [0.28, 0.24, 0.42])}

      {/* torso, bent at the hips and turning around the spine */}
      <group position={[-0.02, 0.95, 0]} rotation={[0, 0, -0.38]}>
        <group ref={torso}>
          {box(materials.shirt, [0, 0.17, 0], [0.27, 0.34, 0.4])}
          {box(materials.shirt, [0, 0.45, 0], [0.31, 0.28, 0.52])}
        </group>
        {box(materials.collar, [0.01, 0.6, 0], [0.15, 0.06, 0.17])}
        {/* the head stays on the ball */}
        {box(materials.skin, [0.03, 0.75, 0], [0.22, 0.25, 0.19])}
        {box(materials.hair, [-0.06, 0.77, 0], [0.1, 0.2, 0.21])}
        {box(materials.hat, [0.02, 0.92, 0], [0.26, 0.12, 0.23])}
        {box(materials.band, [0.02, 0.87, 0], [0.27, 0.04, 0.24])}
        {box(materials.hat, [0.19, 0.86, 0], [0.18, 0.03, 0.2])}
      </group>

      <mesh ref={leftArm} geometry={unitBox} material={materials.skin} />
      <mesh ref={rightArm} geometry={unitBox} material={materials.skin} />
      <mesh ref={shaft} geometry={unitBox} material={materials.steel} />
      <mesh
        ref={head}
        geometry={unitBox}
        material={materials.club}
        scale={[0.16, 0.08, 0.1]}
      />
    </group>
  );
}

export default Golfer;
