import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { game } from "../game/Game";
import { WATER_LEVEL, heightAt } from "../game/course";
import type { Phase } from "../game/Game";

const WATCH_TIME = 1.4; // seconds behind the golfer before the camera cuts

function CameraRig() {
  const state = useMemo(
    () => ({
      phase: "" as Phase | "",
      chasing: false,
      position: new THREE.Vector3(),
      look: new THREE.Vector3(),
      heading: new THREE.Vector3(),
      goal: new THREE.Vector3(),
      goalLook: new THREE.Vector3(),
    }),
    []
  );

  useFrame(({ camera, clock, size }, delta) => {
    const { phase, ball, shotFrom, aim, putting, phaseTime } = game;
    const { pos, vel } = ball;
    const s = state;
    const view = camera as THREE.PerspectiveCamera;

    // Portrait screens need a taller view to keep the golfer in frame.
    const fov = view.aspect < 0.8 ? 64 : 46;
    if (view.fov !== fov) {
      view.fov = fov;
      view.updateProjectionMatrix();
    }

    let cut = s.phase !== phase && (phase === "aim" || phase === "title");
    s.phase = phase;
    if (cut) s.chasing = false;

    // Slide the picture up while the controls cover the bottom of the screen.
    let shift = 0.21;
    if (phase === "title" || (s.chasing && !putting)) shift = 0;
    else if (view.aspect < 0.8) shift = putting ? 0.08 : 0.17;
    else if (size.height < 480) shift = putting ? 0.1 : 0.24;
    else if (putting) shift = 0.05;
    view.setViewOffset(
      size.width,
      size.height,
      0,
      shift * size.height,
      size.width,
      size.height
    );

    let ease = 1 - Math.exp(-delta * 6);
    const ground = (x: number, z: number) =>
      Math.max(heightAt(x, z), WATER_LEVEL);
    const swinging =
      phase === "aim" || phase === "power" || phase === "accuracy";
    const watching = phase === "flight" && phaseTime < WATCH_TIME;

    if (phase === "title") {
      // A slow orbit of the green.
      const t = clock.elapsedTime * 0.07 + 2.6;
      const { x, z } = game.cup;
      s.goal.set(x + Math.sin(t) * 38, 13, z + Math.cos(t) * 38);
      s.goalLook.set(x, 4.5, z);
      ease = 1;
    } else if (swinging || watching) {
      s.chasing = false;
      s.heading.set(Math.sin(aim), 0, -Math.cos(aim));
      // Close enough to see the golfer, unless a narrow screen would crop them.
      const back = view.aspect < 0.8 ? (putting ? 4.2 : 5) : putting ? 3.4 : 3.9;
      const x = shotFrom.x - s.heading.x * back;
      const z = shotFrom.z - s.heading.z * back;
      const base = ground(shotFrom.x, shotFrom.z);
      s.goal.set(
        x,
        Math.max(base + (putting ? 1.75 : 2), ground(x, z) + 1),
        z
      );
      const ahead = putting ? 3 : 20;
      s.goalLook.set(
        shotFrom.x + s.heading.x * ahead,
        base + (putting ? 0.15 : 1.5),
        shotFrom.z + s.heading.z * ahead
      );
      if (watching && !putting) {
        s.goalLook.lerp(
          new THREE.Vector3(pos.x, pos.y, pos.z),
          Math.min(0.6, phaseTime)
        );
      } else {
        ease = 1 - Math.exp(-delta * 20);
      }
    } else if (phase === "flight") {
      if (!s.chasing) {
        s.chasing = true;
        cut = !putting;
      }
      const speed = Math.hypot(vel.x, vel.z);
      // Don't swing round when a ball spins back toward the golfer.
      const onward = vel.x * s.heading.x + vel.z * s.heading.z > 0;
      if (speed > 1.5 && (onward || putting)) {
        const turn = 1 - Math.exp(-delta * 3);
        s.heading.x += (vel.x / speed - s.heading.x) * turn;
        s.heading.z += (vel.z / speed - s.heading.z) * turn;
      }
      const height = pos.y - ground(pos.x, pos.z);
      const back = putting ? 3.4 : 11;
      const x = pos.x - s.heading.x * back;
      const z = pos.z - s.heading.z * back;
      s.goal.set(
        x,
        Math.max(pos.y + (putting ? 1.6 : 3 - Math.min(1.5, height / 20)), ground(x, z) + 1.2),
        z
      );
      s.goalLook.set(
        pos.x + s.heading.x * (putting ? 1 : 6),
        pos.y - Math.min(6, height * 0.3),
        pos.z + s.heading.z * (putting ? 1 : 6)
      );
    } else {
      return; // hold the shot while the result is on screen
    }

    if (cut) ease = 1;
    s.position.lerp(s.goal, ease);
    s.look.lerp(s.goalLook, ease);
    camera.position.copy(s.position);
    camera.lookAt(s.look);
  }, -1);

  return null;
}

export default CameraRig;
