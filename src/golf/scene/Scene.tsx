import { Canvas, useFrame, useThree } from "@react-three/fiber";
import React, { useRef, useSyncExternalStore } from "react";
import * as THREE from "three";
import { game } from "../game/Game";
import { HOLE, heightAt } from "../game/course";
import CameraRig from "./CameraRig";
import Golfer from "./Golfer";
import { Ball, Flag, Markers, Stakes, Trail } from "./Props";
import { HAZE } from "./palette";
import Sky from "./Sky";
import Terrain from "./Terrain";
import Trees from "./Trees";

function Tick() {
  useFrame((_, delta) => game.update(delta), -2);
  return null;
}

/** Trades sharpness for smoothness when a device can't keep up. */
function KeepUp() {
  const setDpr = useThree((state) => state.setDpr);
  const watch = useRef({ time: 0, frames: 0 });
  useFrame(({ viewport }, delta) => {
    if (delta > 0.25) return; // back from another tab
    const w = watch.current;
    w.time += delta;
    w.frames++;
    if (w.time < 2) return;
    const slow = w.frames / w.time < 40;
    if (slow && viewport.dpr > 0.8) setDpr(Math.max(0.8, viewport.dpr * 0.8));
    w.time = w.frames = 0;
  });
  return null;
}

const SUN = new THREE.Vector3(-38, 60, 26);

/** Sunlight, with a shadow map kept tight around whoever is hitting. */
function Sun() {
  const light = useRef<THREE.DirectionalLight>(null!);
  useFrame(({ scene }) => {
    const { x, z } = game.shotFrom;
    const { target, position } = light.current;
    if (!target.parent) scene.add(target);
    target.position.set(x, heightAt(x, z), z);
    position.copy(target.position).add(SUN);
  });
  return (
    <directionalLight
      ref={light}
      color="#fff6ea"
      intensity={1.9}
      castShadow
      shadow-mapSize={[1024, 1024]}
      shadow-bias={-0.0006}
      shadow-normalBias={0.01}
      shadow-radius={3}
    >
      <orthographicCamera attach="shadow-camera" args={[-4, 4, 4, -4, 40, 130]} />
    </directionalLight>
  );
}

/** The parts that are built for one hole and thrown away after it. */
function Hole() {
  const hole = useSyncExternalStore(game.subscribe, () => HOLE);
  // Courses number their holes alike, so the key needs both.
  const key = `${game.course.id}-${hole.number}`;
  return (
    <group key={key}>
      <Terrain />
      <Trees />
      <Markers />
      <Stakes />
    </group>
  );
}

function Scene() {
  return (
    <div id="canvas-container">
      <Canvas
        flat
        shadows="soft"
        dpr={[1, 2]}
        gl={{ alpha: false }}
        camera={{ fov: 46, near: 0.3, far: 2000 }}
        onPointerDown={() => {
          // Clicking anywhere works mid-swing, but never starts one.
          if (game.phase === "power" || game.phase === "accuracy") game.press();
        }}
      >
        {/* shows in the gap past the far edge of the land from high up */}
        <color attach="background" args={[HAZE]} />
        <fog attach="fog" args={[HAZE, 160, 800]} />
        <hemisphereLight args={["#f6fcff", "#d9dbd6", 2]} />
        <Sun />
        <Tick />
        <KeepUp />
        <CameraRig />
        <Sky />
        <Hole />
        <Flag />
        <Golfer />
        <Trail />
        <Ball />
      </Canvas>
    </div>
  );
}

export default Scene;
