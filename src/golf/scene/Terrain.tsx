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
import { pixelTexture, retro } from "./retro";

function mapTexture(canvas: HTMLCanvasElement) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.anisotropy = 4;
  return texture;
}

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

  const greenTexture = mapTexture(greenMap);
  const material = retro(
    new THREE.MeshLambertMaterial({ map: mapTexture(courseMap) }),
    (shader) => {
      shader.uniforms.uGreen = { value: greenTexture };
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
          uniform float uGrid;
          float speckle(vec2 p) {
            return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453);
          }`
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
          // Blades of grass up close, fading out before they alias.
          float away = 1.0 / gl_FragCoord.w;
          float blades = speckle(land * 9.0) - 0.5;
          diffuseColor.rgb *= 1.0 + blades * 0.3 * (1.0 - smoothstep(6.0, 26.0, away));
          // Putting grid: red is high, blue is low.
          float onGreen = 1.0 - smoothstep(20.0, 24.0, distance(land, vec2(${GREEN.x.toFixed(1)}, ${GREEN.d.toFixed(1)})));
          vec2 cell = abs(fract(land) - 0.5);
          vec2 width = fwidth(land) * 0.6;
          float line = max(step(0.5 - width.x, cell.x), step(0.5 - width.y, cell.y));
          line *= 1.0 - smoothstep(10.0, 30.0, away);
          vec3 tint = mix(vec3(0.1, 0.3, 1.0), vec3(1.0, 0.15, 0.1), smoothstep(2.05, 2.8, vLand.y));
          diffuseColor.rgb = mix(diffuseColor.rgb, tint, line * onGreen * uGrid * 0.55);`
        );
    }
  );
  return { geometry, material };
}

const waterTexture = pixelTexture(32, 32, (context) => {
  context.fillStyle = "#2f6f9f";
  context.fillRect(0, 0, 32, 32);
  for (let i = 0; i < 26; i++) {
    context.fillStyle = i % 3 ? "#3d82b3" : "#7fb9d8";
    context.fillRect((i * 13) % 32, (i * 7) % 32, 2 + (i % 4), 1);
  }
});
waterTexture.wrapS = waterTexture.wrapT = THREE.RepeatWrapping;
waterTexture.repeat.set(16, 28);

function Terrain() {
  const land = useMemo(buildLand, []);
  const water = useMemo(
    () => retro(new THREE.MeshBasicMaterial({ map: waterTexture })),
    []
  );
  const beyond = useMemo(
    () => retro(new THREE.MeshLambertMaterial({ color: "#2c6028" })),
    []
  );

  useFrame(({ clock }) => {
    const reading =
      game.putting && (game.phase === "aim" || game.phase === "power");
    gridStrength.value += ((reading ? 1 : 0) - gridStrength.value) * 0.15;
    // Stepped, not smooth, like a sprite animation.
    const tick = Math.floor(clock.elapsedTime * 6) / 32;
    waterTexture.offset.set(tick * 0.5, tick);
  });

  return (
    <>
      <mesh geometry={land.geometry} material={land.material} />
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
