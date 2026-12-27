import { Canvas, useFrame, useThree } from "@react-three/fiber";
import React, { useEffect, useState } from "react";
import { game } from "../game/Game";
import CameraRig from "./CameraRig";
import Golfer from "./Golfer";
import { Ball, Flag, Markers, Trail } from "./Props";
import Sky, { HAZE } from "./Sky";
import Terrain from "./Terrain";
import Trees from "./Trees";
import { resolution } from "./retro";

const LINES = 260; // pixels across the short side of the screen

function chunkiness() {
  const short = Math.min(window.innerWidth, window.innerHeight);
  return Math.min(1, LINES / short);
}

function Tick() {
  const gl = useThree((state) => state.gl);
  useFrame((_, delta) => {
    gl.getDrawingBufferSize(resolution.value);
    game.update(delta);
  }, -2);
  return null;
}

function Scene() {
  // Rendering well below screen size, then scaling up with hard pixels.
  const [dpr, setDpr] = useState(chunkiness);
  useEffect(() => {
    const onResize = () => setDpr(chunkiness());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return (
    <div id="canvas-container">
      <Canvas
        flat
        dpr={dpr}
        gl={{ antialias: false }}
        camera={{ fov: 46, near: 0.3, far: 2000 }}
        onPointerDown={() => {
          // Clicking anywhere works mid-swing, but never starts one.
          if (game.phase === "power" || game.phase === "accuracy") game.press();
        }}
      >
        <fog attach="fog" args={[HAZE, 120, 780]} />
        <ambientLight intensity={1.5} />
        <directionalLight intensity={2.2} position={[-60, 80, 30]} />
        <Tick />
        <CameraRig />
        <Sky />
        <Terrain />
        <Trees />
        <Flag />
        <Markers />
        <Golfer />
        <Trail />
        <Ball />
      </Canvas>
    </div>
  );
}

export default Scene;
