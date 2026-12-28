import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { seededRandom, trees } from "../game/course";
import { leafTexture } from "./textures";

// Trees are built at unit size (one yard tall, crown one yard in radius) and
// stretched to fit. Each has a trunk with branches, and a crown of leafy cards.

function crown(seed: number, conifer: boolean) {
  const random = seededRandom(seed);
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const center = new THREE.Vector3();
  const facing = new THREE.Vector3();
  const across = new THREE.Vector3();
  const upward = new THREE.Vector3();
  const corner = new THREE.Vector3();
  const outward = new THREE.Vector3();
  const cards = conifer ? 54 : 62;

  for (let i = 0; i < cards; i++) {
    // Spread evenly over a sphere, with some cards tucked inside.
    const v = 1 - (2 * (i + 0.5)) / cards;
    const angle = i * 2.39996 + random() * 0.6;
    const ring = Math.sqrt(1 - v * v);
    const depth = i % 4 === 0 ? 0.45 : 0.66 + random() * 0.2;
    let size: number;
    if (conifer) {
      const t = (i + 0.5) / cards; // 0 at the bottom
      const reach = (1 - t) * 0.75 * (0.6 + random() * 0.4);
      center.set(Math.cos(angle) * reach, 0.16 + t * 0.78, Math.sin(angle) * reach);
      size = 0.34 + (1 - t) * 0.42;
    } else {
      center.set(
        Math.cos(angle) * ring * depth,
        0.6 + v * 0.36 * depth * 1.12,
        Math.sin(angle) * ring * depth
      );
      size = 0.4 + random() * 0.2;
    }
    // Lit as one rounded mass rather than card by card.
    outward.set(center.x, (center.y - 0.52) * 2.1, center.z).normalize();
    facing
      .set(random() - 0.5, random() - 0.5, random() - 0.5)
      .add(outward)
      .normalize();
    across.set(facing.z, 0, -facing.x).normalize();
    upward.crossVectors(facing, across);
    const spin = random() * Math.PI * 2;
    // Leaves low down and deep inside sit in shade.
    const light =
      0.5 + 0.5 * Math.min(1, Math.max(0, (center.y - 0.22) / 0.6));
    const shade = light * (i % 4 === 0 && !conifer ? 0.68 : 0.88 + random() * 0.22);
    const start = position.length / 3;
    for (let c = 0; c < 4; c++) {
      const a = spin + (c * Math.PI) / 2;
      corner
        .copy(center)
        .addScaledVector(across, Math.cos(a) * size)
        .addScaledVector(upward, Math.sin(a) * size);
      // Undo the vertical stretch a tall tree gets, so cards stay square.
      corner.y = center.y + (corner.y - center.y) * 0.32;
      position.push(corner.x, corner.y, corner.z);
      normal.push(
        outward.x + (corner.x - center.x) * 0.6,
        outward.y + 0.25,
        outward.z + (corner.z - center.z) * 0.6
      );
      color.push(shade, shade, shade);
      uv.push(c === 1 || c === 2 ? 1 : 0, c > 1 ? 1 : 0);
    }
    index.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.normalizeNormals();
  return geometry;
}

function trunk(seed: number, conifer: boolean) {
  const random = seededRandom(seed);
  const height = conifer ? 0.85 : 0.55;
  const parts = [
    new THREE.CylinderGeometry(0.022, 0.058, height, 9, 3).translate(
      0,
      height / 2,
      0
    ),
    // the flare at the roots
    new THREE.CylinderGeometry(0.052, 0.1, 0.035, 9).translate(0, 0.017, 0),
  ];
  for (let i = 0; i < (conifer ? 0 : 5); i++) {
    const branch = new THREE.CylinderGeometry(0.008, 0.026, 0.42, 5);
    branch.translate(0, 0.21, 0);
    branch.scale(1, 0.75, 1);
    branch.rotateZ(0.95 + random() * 0.35);
    branch.scale(1.5, 0.8, 1.5);
    branch.rotateY((i / 5) * Math.PI * 2 + random());
    branch.translate(0, 0.27 + random() * 0.16, 0);
    parts.push(branch);
  }
  return mergeGeometries(parts);
}

function foliageMaterial(needles: boolean) {
  const material = new THREE.MeshLambertMaterial({
    map: leafTexture(needles),
    vertexColors: true,
    side: THREE.DoubleSide,
    alphaTest: 0.42,
    alphaToCoverage: true,
  });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
        // Don't let a tree right in front of the camera fill the screen.
        if (1.0 / gl_FragCoord.w < 5.0) discard;
        #include <map_fragment>
        // Averaging thins leaves out with distance. This fills them back in.
        vec2 texels = fwidth(vMapUv) * 256.0;
        float level = max(0.0, log2(max(texels.x, texels.y)));
        diffuseColor.a *= 1.0 + level * 0.28;
        // Cards seen edge-on look like blades, so let them drop out.
        vec3 cardFacing = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        diffuseColor.a *= smoothstep(0.12, 0.42, abs(dot(cardFacing, normalize(vViewPosition))));`
      )
      .replace(
        "#include <normal_fragment_begin>",
        // Both sides of a card are lit from outside the tree.
        THREE.ShaderChunk.normal_fragment_begin.replace(
          "gl_FrontFacing ? 1.0 : - 1.0",
          "1.0"
        )
      );
  };
  return material;
}

const BROADLEAF = ["#a3ab6c", "#8f9f62", "#b2b274", "#84965c", "#98a562"];
const CONIFER = ["#5f8a62", "#557f5a", "#6a9168"];
const SHAPES = 3;

function Trees() {
  const meshes = useMemo(() => {
    const turn = new THREE.Object3D();
    const bark = new THREE.MeshLambertMaterial({ color: "#75634d" });
    const tint = new THREE.Color();
    const result: THREE.InstancedMesh[] = [];
    for (const kind of [0, 1] as const) {
      const conifer = kind === 0;
      const leaves = foliageMaterial(conifer);
      const palette = conifer ? CONIFER : BROADLEAF;
      const group = trees.filter((tree) => tree.kind === kind);
      for (let shape = 0; shape < SHAPES; shape++) {
        const members = group.filter((_, i) => i % SHAPES === shape);
        const top = new THREE.InstancedMesh(
          crown(31 + shape * 7 + kind, conifer),
          leaves,
          members.length
        );
        const stem = new THREE.InstancedMesh(
          trunk(3 + shape * 5, conifer),
          bark,
          members.length
        );
        members.forEach((tree, i) => {
          turn.position.set(tree.x, tree.y, tree.z);
          turn.rotation.y = i * 2.4;
          const spread = tree.radius * (conifer ? 1.25 : 1.02);
          turn.scale.set(spread, tree.height, spread);
          turn.updateMatrix();
          top.setMatrixAt(i, turn.matrix);
          stem.setMatrixAt(i, turn.matrix);
          top.setColorAt(i, tint.set(palette[(i * 7 + shape) % palette.length]));
        });
        top.frustumCulled = stem.frustumCulled = false;
        result.push(top, stem);
      }
    }
    return result;
  }, []);

  useEffect(
    () => () => {
      for (const mesh of meshes) {
        const material = mesh.material as THREE.MeshLambertMaterial;
        mesh.geometry.dispose();
        material.map?.dispose();
        material.dispose();
        mesh.dispose();
      }
    },
    [meshes]
  );

  return (
    <>
      {meshes.map((mesh, i) => (
        <primitive key={i} object={mesh} />
      ))}
    </>
  );
}

export default Trees;
