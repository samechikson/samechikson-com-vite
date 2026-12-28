import { useFrame } from "@react-three/fiber";
import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { game } from "../game/Game";
import {
  CELL,
  COLS,
  HOLE,
  ROWS,
  WATER_LEVEL,
  greenRange,
  heights,
  slopeAt,
  surfaceAt,
} from "../game/course";
import { paintings } from "./paint";
import { canvasTexture, grassTexture, smoothTexture } from "./textures";

const GRID_OPACITY = 0.7;
const gridStrength = { value: 0 };
const gridTime = { value: 0 };

/**
 * The slope along each line of the putting grid, one texel per square: red is
 * the slope of its bottom edge toward +x, green of its left edge up the hole.
 * Blue and alpha say whether each of those edges is on the green at all.
 */
function slopeTexture(minX: number, minD: number, size: number) {
  const onGreen = (x: number, d: number) =>
    ["green", "fringe"].includes(surfaceAt(x, -d)) ? 1 : 0;
  const data = new Float32Array(size * size * 4);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const x = minX + c;
      const d = minD + r;
      const i = (r * size + c) * 4;
      data[i] = slopeAt(x + 0.5, -d).x;
      data[i + 1] = -slopeAt(x, -d - 0.5).z;
      data[i + 2] = onGreen(x + 0.5, d);
      data[i + 3] = onGreen(x, d + 0.5);
    }
  }
  const texture = new THREE.DataTexture(
    data,
    size,
    size,
    THREE.RGBAFormat,
    THREE.FloatType
  );
  texture.needsUpdate = true;
  return texture;
}

function buildLand() {
  const { bounds } = HOLE;
  const { course, green: patch } = paintings();
  const slopesX = Math.floor(patch.minX);
  const slopesD = Math.floor(patch.minD);
  const slopesSize = Math.ceil(patch.size) + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r <= ROWS; r++) {
    for (let c = 0; c <= COLS; c++) {
      positions.push(
        bounds.minX + c * CELL,
        heights[r * (COLS + 1) + c],
        -(bounds.minD + r * CELL)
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

  const greenTexture = smoothTexture(patch.map);
  const grass = grassTexture();
  const slopes = slopeTexture(slopesX, slopesD, slopesSize);
  const material = new THREE.MeshLambertMaterial({
    map: smoothTexture(course),
  });
  // The shader has this hole's numbers written into it, so holes can't share.
  material.customProgramCacheKey = () => `land-${HOLE.number}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGreen = { value: greenTexture };
    shader.uniforms.uGrass = { value: grass };
    shader.uniforms.uGrid = gridStrength;
    shader.uniforms.uTime = gridTime;
    shader.uniforms.uSlopes = { value: slopes };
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
        uniform float uGrid;
        uniform float uTime;
        uniform sampler2D uSlopes;

        // How much of this spot is covered by the bead rolling along one edge
        // of the grid, with a tail behind it. p is measured along and across
        // that edge.
        float bead(vec2 p, float slope, float pixel) {
          float steep = abs(slope);
          float at = fract(-slope * 50.0 * uTime);
          float ends = smoothstep(0.0, 0.12, at) * smoothstep(1.0, 0.88, at);
          float size = max(mix(0.06, 0.088, smoothstep(0.004, 0.03, steep)), pixel * 1.9)
            * ends * smoothstep(0.002, 0.004, steep);
          float body = 1.0 - smoothstep(size - pixel, size + pixel * 0.5, length(p - vec2(at, 0.0)));
          float behind = (p.x - at) * sign(slope) / 0.42;
          float width = size * (1.0 - behind);
          float tail = step(0.0, behind) * step(behind, 1.0) * (1.0 - behind)
            * (1.0 - smoothstep(width - pixel, width + pixel * 0.5, abs(p.y)));
          return max(body, tail * ends);
        }`
      )
      .replace(
        "#include <map_fragment>",
        /* glsl */ `#include <map_fragment>
        vec2 land = vec2(vLand.x, -vLand.z);
        vec2 patchUv = (land - vec2(${patch.minX.toFixed(1)}, ${patch.minD.toFixed(1)})) / ${patch.size.toFixed(1)};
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
        diffuseColor.rgb *= 1.0 + blades * mix(1.0, 0.25, isSand);`
      )
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `
        // Putting grid: red is high, white is level with the middle, blue is
        // low, and beads roll downhill, faster and bigger where it is steeper.
        // Drawn after the lighting, so shade doesn't dull it.
        vec2 pixel = max(fwidth(land), vec2(0.004));
        if (uGrid > 0.003 && all(greaterThan(patchUv, vec2(0.02))) && all(lessThan(patchUv, vec2(0.98)))) {
          vec2 square = floor(land + 0.5);
          vec2 cell = abs(land - square);
          vec2 origin = vec2(${slopesX.toFixed(1)}, ${slopesD.toFixed(1)});
          vec2 across = vec2(floor(land.x), square.y);
          vec2 up = vec2(square.x, floor(land.y));
          vec4 edgeX = texture2D(uSlopes, (across - origin + 0.5) / ${slopesSize.toFixed(1)});
          vec4 edgeD = texture2D(uSlopes, (up - origin + 0.5) / ${slopesSize.toFixed(1)});
          vec2 thick = max(vec2(0.015), pixel * 0.7);
          vec2 lines = 1.0 - smoothstep(thick, thick + pixel, cell);
          vec2 edges = 1.0 - smoothstep(thick * 2.0, thick * 2.0 + pixel, cell);
          // Lines too far away to resolve fade out, and none leave the green.
          vec2 far = (1.0 - smoothstep(vec2(0.15), vec2(0.5), pixel)) * vec2(edgeD.a, edgeX.b);
          float line = max(lines.x * far.x, lines.y * far.y);
          float edge = max(edges.x * far.x, edges.y * far.y);
          float blur = min(max(pixel.x, pixel.y), 0.12);
          float beads = max(
            bead(land - across, edgeX.r, blur) * far.y,
            bead((land - up).yx, edgeD.g, blur) * far.x
          );

          float high = clamp((vLand.y - ${greenRange.low.toFixed(3)}) / ${(greenRange.high - greenRange.low).toFixed(3)}, 0.0, 1.0);
          vec3 tint = mix(
            vec3(0.95),
            high < 0.5 ? vec3(0.0, 0.06, 0.9) : vec3(0.95, 0.02, 0.01),
            smoothstep(0.03, 0.32, abs(high - 0.5))
          );
          float show = uGrid * ${GRID_OPACITY.toFixed(2)};
          outgoingLight = mix(outgoingLight, vec3(0.0, 0.02, 0.0), edge * show * 0.45);
          outgoingLight = mix(outgoingLight, tint, max(line, beads) * show);
        }
        #include <opaque_fragment>`
      );
  };
  const textures = [material.map!, greenTexture, grass, slopes];
  return { geometry, material, textures };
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

/** Flat ground out to the horizon, with a gap where the hole goes. */
function farGround() {
  const { minX, maxX, minD, maxD } = HOLE.bounds;
  const ground = new THREE.Shape().absarc(-10, 196, 1100, 0, Math.PI * 2);
  const gap = new THREE.Path([
    new THREE.Vector2(minX + 1, minD + 1),
    new THREE.Vector2(minX + 1, maxD - 1),
    new THREE.Vector2(maxX - 1, maxD - 1),
    new THREE.Vector2(maxX - 1, minD + 1),
  ]);
  ground.holes.push(gap);
  return new THREE.ShapeGeometry(ground, 40);
}

function Terrain() {
  const land = useMemo(buildLand, []);
  const water = useMemo(
    () => new THREE.MeshBasicMaterial({ map: waterTexture }),
    []
  );
  const around = useMemo(farGround, []);
  const beyond = useMemo(
    () => new THREE.MeshLambertMaterial({ color: "#3d6a2c" }),
    []
  );

  useEffect(
    () => () => {
      around.dispose();
      land.geometry.dispose();
      land.material.dispose();
      land.textures.forEach((texture) => texture.dispose());
    },
    [around, land]
  );

  useFrame(({ clock }) => {
    const reading =
      game.putting && (game.phase === "aim" || game.phase === "power");
    gridStrength.value += ((reading ? 1 : 0) - gridStrength.value) * 0.15;
    gridTime.value = clock.elapsedTime;
    waterTexture.offset.set(clock.elapsedTime * 0.01, clock.elapsedTime * 0.02);
  });

  return (
    <>
      <mesh geometry={land.geometry} material={land.material} receiveShadow />
      {HOLE.ponds.map((pond, i) => (
        <mesh
          key={i}
          material={water}
          position={[pond.x, WATER_LEVEL, -pond.d]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry
            args={[
              Math.max(pond.rx, pond.rd) * 2.7,
              Math.max(pond.rx, pond.rd) * 2.7,
            ]}
          />
        </mesh>
      ))}
      <mesh
        geometry={around}
        material={beyond}
        position={[0, -0.4, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      />
    </>
  );
}

export default Terrain;
