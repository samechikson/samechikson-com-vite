import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { trees } from "../game/course";
import { LUMPS, SHAPES, TIERS, TIER_SIDES, TRUNK, facets } from "../game/treeShape";
import type { Lump, Tier } from "../game/treeShape";
import { LEAVES, NEEDLES, RED, RED_TREES, TRUNK as BARK } from "./palette";

// Trees are cut-paper simple: a faceted ball or a stack of cones on a stick.
// Their shapes are in treeShape.ts, where the ball hits the same ones. They're
// built at unit size and stretched to fit.

function boulder(lump: Lump) {
  const ball = new THREE.BufferGeometry();
  const corners = new Float32Array(facets(lump).flat(2));
  ball.setAttribute("position", new THREE.BufferAttribute(corners, 3));
  ball.scale(lump.radius, lump.height, lump.radius);
  ball.translate(lump.x, lump.y, lump.z);
  ball.computeVertexNormals();
  return ball;
}

function cone({ base, radius, height, turn }: Tier) {
  return new THREE.ConeGeometry(radius, height, TIER_SIDES)
    .toNonIndexed()
    .rotateY(turn)
    .translate(0, base + height / 2, 0);
}

const crown = (shape: number, conifer: boolean) =>
  mergeGeometries(
    conifer ? TIERS[shape].map(cone) : LUMPS[shape].map(boulder)
  );

const stick = () =>
  new THREE.CylinderGeometry(
    TRUNK.top,
    TRUNK.bottom,
    TRUNK.height,
    6
  ).translate(0, TRUNK.height / 2, 0);

function paper(color: string) {
  const material = new THREE.MeshLambertMaterial({ color, flatShading: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      /* glsl */ `#include <begin_vertex>
      // Trees shrink out of the way when the camera comes close.
      vec3 middle = (modelMatrix * instanceMatrix * vec4(0.0, 0.6, 0.0, 1.0)).xyz;
      transformed *= smoothstep(9.0, 14.0, distance(middle, cameraPosition));`
    );
  };
  return material;
}

function Trees() {
  const meshes = useMemo(() => {
    const turn = new THREE.Object3D();
    const bark = paper(BARK);
    const tint = new THREE.Color();
    const leaves = paper("#ffffff");
    const result: THREE.InstancedMesh[] = [];
    for (const kind of [0, 1] as const) {
      const conifer = kind === 0;
      const palette = conifer ? NEEDLES : LEAVES;
      const group = trees.filter((tree) => tree.kind === kind);
      for (let shape = 0; shape < SHAPES; shape++) {
        const members = group.filter((tree) => tree.shape === shape);
        const top = new THREE.InstancedMesh(
          crown(shape, conifer),
          leaves,
          members.length
        );
        const stem = new THREE.InstancedMesh(
          stick(),
          bark,
          members.length
        );
        members.forEach((tree, i) => {
          turn.position.set(tree.x, tree.y, tree.z);
          turn.rotation.y = tree.turn;
          turn.scale.set(tree.radius, tree.height, tree.radius);
          turn.updateMatrix();
          top.setMatrixAt(i, turn.matrix);
          stem.setMatrixAt(i, turn.matrix);
          const red = !conifer && (i * SHAPES + shape) % RED_TREES === 7;
          top.setColorAt(
            i,
            tint.set(red ? RED : palette[(i * 7 + shape) % palette.length])
          );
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
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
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
