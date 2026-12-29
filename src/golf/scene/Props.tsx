import { useFrame } from "@react-three/fiber";
import React, { useMemo, useRef } from "react";
import * as THREE from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { game } from "../game/Game";
import { HOLE, floorAt, heightAt } from "../game/course";
import { CUP_RADIUS } from "../game/physics";
import { INK, RED, WHITE } from "./palette";
import { bands } from "./textures";

const basic = (options: THREE.MeshBasicMaterialParameters) =>
  new THREE.MeshBasicMaterial(options);

/** The ball is drawn larger with distance so it never drops below a pixel. */
export function Ball() {
  const ball = useRef<THREE.Mesh>(null!);
  const shadow = useRef<THREE.Mesh>(null!);
  // Red, because a white ball would vanish on this ground.
  const red = useMemo(
    () =>
      new THREE.MeshLambertMaterial({
        color: RED,
        emissive: RED,
        emissiveIntensity: 0.25,
        fog: false,
      }),
    []
  );
  const dark = useMemo(
    () =>
      basic({
        color: INK,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    []
  );

  useFrame(({ camera }) => {
    const { pos, mode } = game.ball;
    const distance = camera.position.distanceTo(ball.current.position);
    const radius = Math.max(0.027, distance * 0.004);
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
      <mesh ref={ball} material={red}>
        <sphereGeometry args={[1, 20, 14]} />
      </mesh>
    </>
  );
}

const TRAIL_POINTS = 600;
const MARKS = 12; // shots that stay drawn on the ground

/** A line with the same thickness on screen at any distance. */
function inkLine(color: string, linewidth: number) {
  const geometry = new LineGeometry();
  geometry.setPositions(new Float32Array(TRAIL_POINTS * 3));
  const line = new Line2(
    geometry,
    new LineMaterial({ color, linewidth, fog: false })
  );
  line.frustumCulled = false;
  line.visible = false;
  return line;
}

/** Runs a line through the points, or along the ground under them. */
function follow(line: Line2, points: typeof game.trail, onGround: boolean) {
  const count = Math.min(points.length, TRAIL_POINTS);
  line.visible = count > 1;
  if (!line.visible) return;
  const ends = line.geometry.attributes
    .instanceStart as THREE.InterleavedBufferAttribute;
  const { array } = ends.data; // each segment holds both of its ends
  for (let i = 0; i < count; i++) {
    const { x, y, z } = points[i];
    const height = (onGround ? floorAt(x, z) : y) + 0.05;
    if (i < count - 1) array.set([x, height, z], i * 6);
    if (i > 0) array.set([x, height, z], i * 6 - 3);
  }
  ends.data.needsUpdate = true;
  line.geometry.instanceCount = count - 1;
}

/**
 * The ball draws as it goes: a red line through the air, and a black one along
 * the ground that stays until the hole is finished.
 */
export function Trail() {
  const { air, marks, state } = useMemo(
    () => ({
      air: inkLine(RED, 3),
      marks: Array.from({ length: MARKS }, () => inkLine(INK, 2.5)),
      state: { trail: game.trail, length: 0, next: 0 },
    }),
    []
  );

  useFrame(() => {
    const { trail, phase, strokes } = game;
    if (phase === "loading" || (phase === "aim" && strokes === 0)) {
      marks.forEach((mark) => (mark.visible = false));
      air.visible = false;
      return;
    }
    if (trail !== state.trail) {
      // A new shot takes the next line, and in the end the oldest one.
      state.trail = trail;
      state.length = 0;
      state.next = (state.next + 1) % MARKS;
    }
    if (trail.length !== state.length) {
      state.length = trail.length;
      follow(marks[state.next], trail, true);
      follow(air, trail, false);
    }
    air.visible =
      trail.length > 1 && (phase === "flight" || phase === "result") && !game.putting;
  });

  return (
    <>
      <primitive object={air} />
      {marks.map((mark, i) => (
        <primitive key={i} object={mark} />
      ))}
    </>
  );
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
      cup: basic({ color: INK }),
      rim: basic({ color: WHITE }),
      pole: new THREE.MeshLambertMaterial({
        map: bands([WHITE, RED, WHITE, RED, WHITE, RED, WHITE]),
      }),
      flag: new THREE.MeshLambertMaterial({
        color: RED,
        emissive: RED,
        emissiveIntensity: 0.25,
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

/** Stripes round the side of a post, with plain red ends. */
const stripedPost = (colors: string[]) => {
  const end = new THREE.MeshLambertMaterial({ color: RED });
  return [new THREE.MeshLambertMaterial({ map: bands(colors) }), end, end];
};

/** Striped posts, bigger than life so they show from the fairway. */
export function Stakes() {
  const spots = useMemo(stakeSpots, []);
  const striped = useMemo(
    () => stripedPost([RED, WHITE, RED, WHITE, RED]),
    []
  );
  return (
    <>
      {spots.map(([x, d], i) => (
        <mesh
          key={i}
          material={striped}
          position={[x, heightAt(x, -d) + 0.7, -d]}
        >
          <cylinderGeometry args={[0.22, 0.22, 1.6, 12]} />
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
    () => stripedPost([RED, WHITE, RED]),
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
          position={[x, heightAt(x, -0.6) + 0.17, -0.6]}
          castShadow
        >
          <cylinderGeometry args={[0.09, 0.09, 0.36, 16]} />
        </mesh>
      ))}
    </>
  );
}
