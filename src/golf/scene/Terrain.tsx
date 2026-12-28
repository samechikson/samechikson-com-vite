import { useFrame } from "@react-three/fiber";
import React, { useMemo } from "react";
import * as THREE from "three";
import { game } from "../game/Game";
import {
  BOUNDS,
  CELL,
  COLS,
  GREEN,
  PONDS,
  ROWS,
  WATER_LEVEL,
  heights,
} from "../game/course";
import { GREEN_PATCH, courseMap, greenMap } from "./paint";
import { canvasTexture, grassTexture, smoothTexture } from "./textures";

const gridStrength = { value: 0 };

function buildLand() {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r <= ROWS; r++) {
    for (let c = 0; c <= COLS; c++) {
      positions.push(
        BOUNDS.minX + c * CELL,
        heights[r * (COLS + 1) + c],
        -(BOUNDS.minD + r * CELL)
      );
      uvs.push(c / COLS, r / ROWS);
      if (r < ROWS && c < COLS) {
        const a = r * (COLS + 1) + c;
        const b = a + 1;
        const e = a + COLS + 1;
        const f = e + 1;
        indices.push(a, b, e, b, f, e);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3)
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const greenTexture = smoothTexture(greenMap);
  const grass = grassTexture();
  const material = new THREE.MeshLambertMaterial({
    map: smoothTexture(courseMap),
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGreen = { value: greenTexture };
    shader.uniforms.uGrass = { value: grass };
    shader.uniforms.uGrid = gridStrength;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLand;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvLand = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        varying vec3 vLand;
        uniform sampler2D uGreen;
        uniform sampler2D uGrass;
        uniform float uGrid;`
      )
      .replace(
        "#include <map_fragment>",
        /* glsl */ `#include <map_fragment>
        vec2 land = vec2(vLand.x, -vLand.z);
        vec2 patchUv = (land - vec2(${GREEN_PATCH.minX.toFixed(1)}, ${GREEN_PATCH.minD.toFixed(1)})) / ${GREEN_PATCH.size.toFixed(1)};
        vec4 greenColor = texture2D(uGreen, patchUv);
        if (all(greaterThan(patchUv, vec2(0.0))) && all(lessThan(patchUv, vec2(1.0)))) {
          diffuseColor.rgb = greenColor.rgb;
        }
        // Grass blades at three sizes, so the tile never shows. Longer grass
        // is darker on the map, and gets coarser, deeper blades.
        float away = 1.0 / gl_FragCoord.w;
        float isLong = 1.0 - smoothstep(0.17, 0.26, diffuseColor.g);
        float isSand = smoothstep(0.0, 0.08, diffuseColor.r - diffuseColor.g);
        float fine = texture2D(uGrass, land * mix(0.95, 0.45, isLong)).r - 0.48;
        float mid = texture2D(uGrass, land.yx * 0.17).r - 0.48;
        float broad = texture2D(uGrass, land * 0.043).r - 0.48;
        float blades = fine * mix(0.75, 1.7, isLong) * (1.0 - smoothstep(12.0, 60.0, away))
          + mid * mix(0.5, 1.2, isLong) + broad * 0.6;
        diffuseColor.rgb *= 1.0 + blades * mix(1.0, 0.25, isSand);
        // Putting grid: red is high, blue is low.
        float onGreen = 1.0 - smoothstep(20.0, 24.0, distance(land, vec2(${GREEN.x.toFixed(1)}, ${GREEN.d.toFixed(1)})));
        vec2 cell = abs(fract(land) - 0.5);
        vec2 width = max(fwidth(land), vec2(0.012));
        vec2 lines = smoothstep(vec2(0.5) - width * 1.5, vec2(0.5) - width * 0.5, cell);
        float line = max(lines.x, lines.y) * (1.0 - smoothstep(10.0, 30.0, away));
        vec3 tint = mix(vec3(0.1, 0.3, 1.0), vec3(1.0, 0.15, 0.1), smoothstep(2.05, 2.8, vLand.y));
        diffuseColor.rgb = mix(diffuseColor.rgb, tint, line * onGreen * uGrid * 0.6);`
      );
  };
  return { geometry, material };
}

const waterTexture = canvasTexture(256, 256, (context) => {
  context.fillStyle = "#3b6f92";
  context.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    context.fillStyle = i % 3 ? "#4a81a566" : "#a8cbdc55";
    context.beginPath();
    context.ellipse((i * 97) % 256, (i * 53) % 256, 9 + (i % 9), 1.4, 0, 0, 7);
    context.fill();
  }
});
waterTexture.wrapS = waterTexture.wrapT = THREE.RepeatWrapping;
waterTexture.repeat.set(12, 12);

function Terrain() {
  const land = useMemo(buildLand, []);
  const water = useMemo(
    () => new THREE.MeshBasicMaterial({ map: waterTexture }),
    []
  );
  const beyond = useMemo(
    () => new THREE.MeshLambertMaterial({ color: "#3d6a2c" }),
    []
  );

  useFrame(({ clock }) => {
    const reading =
      game.putting && (game.phase === "aim" || game.phase === "power");
    gridStrength.value += ((reading ? 1 : 0) - gridStrength.value) * 0.15;
    waterTexture.offset.set(clock.elapsedTime * 0.01, clock.elapsedTime * 0.02);
  });

  return (
    <>
      <mesh geometry={land.geometry} material={land.material} receiveShadow />
      {PONDS.map((pond, i) => (
        <mesh
          key={i}
          material={water}
          position={[pond.x, WATER_LEVEL, -pond.d]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[pond.rd * 2.7, pond.rd * 2.7]} />
        </mesh>
      ))}
      <mesh
        material={beyond}
        position={[-10, -0.4, -196]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <circleGeometry args={[1100, 40]} />
      </mesh>
    </>
  );
}

export default Terrain;
