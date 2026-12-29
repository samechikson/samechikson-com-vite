import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { trees } from "../game/course";
import { LEAVES, NEEDLES, RED, RED_TREES, TRUNK } from "./palette";

// Trees are cut-paper simple: a faceted ball or a stack of cones on a stick.
// They're built at unit size (one yard tall, crown one yard in radius) and
// stretched to fit.

/** A ball with its corners nudged about, the same way wherever they meet. */
function boulder(radius: number, height: number, seed: number) {
  const ball = new THREE.IcosahedronGeometry(1, 1);
  const position = ball.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const wobble =
      1 + 0.1 * Math.sin(x * 7.1 + y * 4.3 + z * 5.7 + seed * 2.3);
    position.setXYZ(i, x * radius * wobble, y * height * wobble, z * radius * wobble);
  }
  return ball;
}

function crown(shape: number, conifer: boolean) {
  if (conifer) {
    const layers = 2 + (shape % 2);
    return mergeGeometries(
      Array.from({ length: layers }, (_, i) => {
        const t = i / layers;
        const tall = 0.86 / layers + 0.16;
        return new THREE.ConeGeometry(1 - t * 0.72, tall, 7)
          .toNonIndexed()
          .rotateY(i * 0.5)
          .translate(0, 0.14 + t * 0.78 + tall / 2 - 0.04, 0);
      })
    );
  }
  const parts = [boulder(0.92, 0.33, shape).translate(0, 0.64, 0)];
  if (shape > 0) {
    parts.push(
      boulder(0.56, 0.2, shape + 5).translate(0.42, 0.46 + shape * 0.04, 0.3)
    );
  }
  return mergeGeometries(parts);
}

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

const SHAPES = 3;

function Trees() {
  const meshes = useMemo(() => {
    const turn = new THREE.Object3D();
    const bark = paper(TRUNK);
    const tint = new THREE.Color();
    const leaves = paper("#ffffff");
    const result: THREE.InstancedMesh[] = [];
    for (const kind of [0, 1] as const) {
      const conifer = kind === 0;
      const palette = conifer ? NEEDLES : LEAVES;
      const group = trees.filter((tree) => tree.kind === kind);
      for (let shape = 0; shape < SHAPES; shape++) {
        const members = group.filter((_, i) => i % SHAPES === shape);
        const top = new THREE.InstancedMesh(
          crown(shape, conifer),
          leaves,
          members.length
        );
        const stem = new THREE.InstancedMesh(
          new THREE.CylinderGeometry(0.03, 0.045, 0.5, 6).translate(0, 0.25, 0),
          bark,
          members.length
        );
        members.forEach((tree, i) => {
          turn.position.set(tree.x, tree.y, tree.z);
          turn.rotation.y = i * 2.4;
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
