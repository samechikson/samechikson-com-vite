import { useFrame } from "@react-three/fiber";
import React, { useMemo, useRef } from "react";
import * as THREE from "three";
import { game } from "../game/Game";
import { HOLE, floorAt, heightAt } from "../game/course";
import { CUP_RADIUS } from "../game/physics";

const basic = (options: THREE.MeshBasicMaterialParameters) =>
  new THREE.MeshBasicMaterial(options);

/** The ball is drawn larger with distance so it never drops below a pixel. */
export function Ball() {
  const ball = useRef<THREE.Mesh>(null!);
  const shadow = useRef<THREE.Mesh>(null!);
  const white = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        emissive: "#8a8a8a",
        roughness: 0.4,
        fog: false,
      }),
    []
  );
  const dark = useMemo(
    () =>
      basic({
        color: "#08200e",
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    []
  );

  useFrame(({ camera }) => {
    const { pos, mode } = game.ball;
    const distance = camera.position.distanceTo(ball.current.position);
    const radius = Math.max(0.027, distance * 0.0034);
    ball.current.position.set(pos.x, pos.y + radius, pos.z);
    ball.current.scale.setScalar(radius);
    ball.current.visible = mode !== "water" && mode !== "holed";
    const ground = floorAt(pos.x, pos.z);
    shadow.current.position.set(pos.x, ground + 0.02, pos.z);
    shadow.current.scale.setScalar(radius * 1.5);
    shadow.current.visible = ball.current.visible;
  });

  return (
    <>
      <mesh ref={shadow} material={dark} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1, 20]} />
      </mesh>
      <mesh ref={ball} material={white}>
        <sphereGeometry args={[1, 20, 14]} />
      </mesh>
    </>
  );
}

const TRAIL_POINTS = 600;

export function Trail() {
  const line = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(TRAIL_POINTS * 3), 3)
    );
    const result = new THREE.Line(
      geometry,
      new THREE.LineBasicMaterial({
        color: "#ffffff",
        transparent: true,
        opacity: 0.7,
        fog: false,
      })
    );
    result.frustumCulled = false;
    return result;
  }, []);

  useFrame(() => {
    const points = game.trail;
    const count = Math.min(points.length, TRAIL_POINTS);
    const position = line.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      const { x, y, z } = points[i];
      position.setXYZ(i, x, y + 0.05, z);
    }
    position.needsUpdate = true;
    line.geometry.setDrawRange(0, count);
    line.visible = count > 1;
  });

  return <primitive object={line} />;
}

// Hinged on the pole rather than at its middle.
const clothGeometry = new THREE.PlaneGeometry(0.7, 0.46, 14, 6).translate(
  0.35,
  0,
  0
);

export function Flag() {
  const root = useRef<THREE.Group>(null!);
  const pole = useRef<THREE.Mesh>(null!);
  const flag = useRef<THREE.Mesh>(null!);
  const materials = useMemo(
    () => ({
      cup: basic({ color: "#10160f" }),
      rim: basic({ color: "#e9ece4" }),
      pole: new THREE.MeshStandardMaterial({
        color: "#f2efdc",
        roughness: 0.4,
      }),
      flag: new THREE.MeshLambertMaterial({
        color: "#d8322a",
        emissive: "#4a0f0c",
        side: THREE.DoubleSide,
      }),
    }),
    []
  );

  useFrame(({ camera, clock }) => {
    const { cup, wind, windMph } = game;
    root.current.position.set(cup.x, heightAt(cup.x, cup.z), cup.z);
    // Thicken with distance, for the same reason as the ball.
    const distance = camera.position.distanceTo(root.current.position);
    const thick = Math.max(1, distance * 0.05);
    pole.current.scale.set(thick, 1, thick);

    // The cloth ripples outward from the pole, faster in more wind.
    flag.current.rotation.y = Math.atan2(-wind.z, wind.x);
    flag.current.scale.setScalar(Math.max(1, distance / 130));
    const position = clothGeometry.attributes.position;
    const time = clock.elapsedTime * (3 + windMph * 0.5);
    const droop = 0.28 * (1 - Math.min(1, windMph / 9));
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const row = Math.floor(i / 15);
      position.setY(i, 0.23 - (row / 6) * 0.46 - droop * x * x);
      position.setZ(i, Math.sin(x * 9 - time + row * 0.25) * 0.07 * x);
    }
    position.needsUpdate = true;
    clothGeometry.computeVertexNormals();
  });

  return (
    <group ref={root}>
      <mesh
        material={materials.rim}
        position={[0, 0.008, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <circleGeometry args={[CUP_RADIUS * 1.1, 28]} />
      </mesh>
      <mesh
        material={materials.cup}
        position={[0, 0.012, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <circleGeometry args={[CUP_RADIUS, 28]} />
      </mesh>
      <mesh ref={pole} material={materials.pole} position={[0, 1.2, 0]} castShadow>
        <cylinderGeometry args={[0.012, 0.012, 2.4, 10]} />
      </mesh>
      <mesh
        ref={flag}
        geometry={clothGeometry}
        material={materials.flag}
        position={[0, 2.15, 0]}
        frustumCulled={false}
        castShadow
      />
    </group>
  );
}

/** Spots 12 yards apart along the hole's out of bounds line. */
function stakeSpots() {
  const spots: [number, number][] = [];
  const line = HOLE.boundary ?? [];
  let next = 0; // yards along this stretch to the next stake
  for (let i = 1; i < line.length; i++) {
    const [ax, ad] = line[i - 1];
    const [bx, bd] = line[i];
    const length = Math.hypot(bx - ax, bd - ad);
    for (; next < length; next += 12) {
      const t = next / length;
      spots.push([ax + (bx - ax) * t, ad + (bd - ad) * t]);
    }
    next -= length;
  }
  return spots;
}

/** White stakes, a little bigger than life so they show from the fairway. */
export function Stakes() {
  const spots = useMemo(stakeSpots, []);
  const white = useMemo(
    () => new THREE.MeshLambertMaterial({ color: "#ffffff" }),
    []
  );
  return (
    <>
      {spots.map(([x, d], i) => (
        <mesh
          key={i}
          material={white}
          position={[x, heightAt(x, -d) + 0.55, -d]}
          castShadow
        >
          <boxGeometry args={[0.16, 1.3, 0.16]} />
        </mesh>
      ))}
    </>
  );
}

/**
 * Where a full swing would land, in screen pixels. The scene works it out and
 * the HUD draws a tag there.
 */
export const targetTag = { x: 0, y: 0, rise: 0, visible: false };

export function Markers() {
  const point = useMemo(() => new THREE.Vector3(), []);
  const markers = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#f1ead2", roughness: 0.4 }),
    []
  );

  useFrame(({ camera, size }) => {
    targetTag.visible =
      !game.putting && ["aim", "power", "accuracy"].includes(game.phase);
    if (!targetTag.visible) return;
    const { shotFrom, aim, reach } = game;
    const x = shotFrom.x + Math.sin(aim) * reach;
    const z = shotFrom.z - Math.cos(aim) * reach;
    const y = floorAt(x, z);
    targetTag.rise = (y - heightAt(shotFrom.x, shotFrom.z)) * 3;
    camera.updateMatrixWorld();
    point.set(x, y + 1, z).project(camera);
    targetTag.x = ((point.x + 1) / 2) * size.width;
    targetTag.y = ((1 - point.y) / 2) * size.height;
  });

  return (
    <>
      {[-3, 3].map((x) => (
        <mesh
          key={x}
          material={markers}
          position={[x, heightAt(x, -0.6) + 0.07, -0.6]}
          scale={[1, 0.8, 1]}
          castShadow
        >
          <sphereGeometry args={[0.09, 18, 12]} />
        </mesh>
      ))}
    </>
  );
}
