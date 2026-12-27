import { useFrame } from "@react-three/fiber";
import React, { useMemo, useRef } from "react";
import * as THREE from "three";
import { game } from "../game/Game";
import { WATER_LEVEL, heightAt } from "../game/course";
import { CUP_RADIUS } from "../game/physics";
import { retro } from "./retro";

const basic = (options: THREE.MeshBasicMaterialParameters) =>
  retro(new THREE.MeshBasicMaterial(options));

/** The ball is drawn larger with distance so it never drops below a pixel. */
export function Ball() {
  const ball = useRef<THREE.Mesh>(null!);
  const shadow = useRef<THREE.Mesh>(null!);
  const white = useMemo(() => basic({ color: "#ffffff", fog: false }), []);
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
    const radius = Math.max(0.045, distance * 0.0052);
    ball.current.position.set(pos.x, pos.y + radius, pos.z);
    ball.current.scale.setScalar(radius);
    ball.current.visible = mode !== "water" && mode !== "holed";
    const ground = Math.max(heightAt(pos.x, pos.z), WATER_LEVEL);
    shadow.current.position.set(pos.x, ground + 0.02, pos.z);
    shadow.current.scale.setScalar(radius * 1.5);
    shadow.current.visible = ball.current.visible;
  });

  return (
    <>
      <mesh ref={shadow} material={dark} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1, 8]} />
      </mesh>
      <mesh ref={ball} material={white}>
        <icosahedronGeometry args={[1, 1]} />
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
      retro(
        new THREE.LineBasicMaterial({
          color: "#ffffff",
          transparent: true,
          opacity: 0.6,
          fog: false,
        })
      )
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
const clothGeometry = new THREE.PlaneGeometry(0.7, 0.46).translate(0.35, 0, 0);

export function Flag() {
  const root = useRef<THREE.Group>(null!);
  const cloth = useRef<THREE.Group>(null!);
  const flag = useRef<THREE.Mesh>(null!);
  const materials = useMemo(
    () => ({
      cup: basic({ color: "#0a140c" }),
      pole: basic({ color: "#f4f1d8" }),
      flag: basic({ color: "#e23b2e", side: THREE.DoubleSide }),
    }),
    []
  );

  useFrame(({ camera, clock }) => {
    const { cup, wind, windMph } = game;
    root.current.position.set(cup.x, heightAt(cup.x, cup.z), cup.z);
    // Thicken with distance, for the same reason as the ball.
    const distance = camera.position.distanceTo(root.current.position);
    const thick = Math.max(1, distance * 0.085);
    cloth.current.scale.set(thick, 1, thick);
    flag.current.rotation.y =
      Math.atan2(-wind.z, wind.x) +
      Math.sin(Math.floor(clock.elapsedTime * 10) * 0.7) * 0.02 * windMph;
    const size = Math.max(1, distance / 130);
    flag.current.scale.setScalar(size);
  });

  return (
    <group ref={root}>
      <mesh
        material={materials.cup}
        position={[0, 0.012, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <circleGeometry args={[CUP_RADIUS, 12]} />
      </mesh>
      <group ref={cloth}>
        <mesh material={materials.pole} position={[0, 1.2, 0]}>
          <boxGeometry args={[0.022, 2.4, 0.022]} />
        </mesh>
      </group>
      <mesh
        ref={flag}
        geometry={clothGeometry}
        material={materials.flag}
        position={[0, 2.15, 0]}
      />
    </group>
  );
}

/** Two tee markers and a sign of where a full swing would carry. */
export function Markers() {
  const target = useRef<THREE.Group>(null!);
  const materials = useMemo(
    () => ({
      tee: basic({ color: "#f5f0dc" }),
      target: basic({ color: "#ffd23f", fog: false, depthTest: false }),
    }),
    []
  );

  useFrame(({ camera, clock }) => {
    const show =
      !game.putting &&
      ["aim", "power", "accuracy"].includes(game.phase);
    target.current.visible = show;
    if (!show) return;
    const { shotFrom, aim, reach } = game;
    const x = shotFrom.x + Math.sin(aim) * reach;
    const z = shotFrom.z - Math.cos(aim) * reach;
    const y = Math.max(heightAt(x, z), WATER_LEVEL);
    target.current.position.set(x, y, z);
    const size = camera.position.distanceTo(target.current.position) * 0.016;
    target.current.scale.setScalar(size);
    target.current.rotation.y = clock.elapsedTime * 2;
  });

  return (
    <>
      {[-3, 3].map((x) => (
        <mesh
          key={x}
          material={materials.tee}
          position={[x, heightAt(x, -0.6) + 0.12, -0.6]}
        >
          <boxGeometry args={[0.24, 0.24, 0.24]} />
        </mesh>
      ))}
      <group ref={target}>
        <mesh
          material={materials.target}
          position={[0, 2.6, 0]}
          rotation={[Math.PI, 0, 0]}
          renderOrder={5}
        >
          <coneGeometry args={[0.7, 1.4, 4]} />
        </mesh>
      </group>
    </>
  );
}
