import React, { useMemo } from "react";
import * as THREE from "three";
import { seededRandom, trees } from "../game/course";
import { pixelTexture, retro } from "./retro";

const pineTexture = pixelTexture(32, 64, (context) => {
  const random = seededRandom(3);
  context.fillStyle = "#4a3524";
  context.fillRect(14, 50, 4, 14);
  const greens = ["#16371f", "#1f4a28", "#2b5f31", "#3a7239"];
  for (let y = 2; y < 56; y++) {
    const tier = (y - 2) % 11;
    const half = 1 + (y / 56) * 9 + tier * 0.55;
    for (let x = Math.ceil(16 - half); x < 16 + half; x++) {
      const light = (x - 16) / half < -0.1 ? 1 : 0; // lit from the left
      context.fillStyle = greens[Math.floor(random() * 2.4) + light];
      if (random() > 0.07) context.fillRect(x, y, 1, 1);
    }
  }
});

const leafTexture = pixelTexture(48, 48, (context) => {
  const random = seededRandom(11);
  context.fillStyle = "#55402c";
  context.fillRect(22, 34, 4, 14);
  const greens = ["#23501f", "#316526", "#417b2f", "#5c9540"];
  const clumps = [
    [15, 31, 9],
    [33, 31, 9],
    [24, 32, 8],
    [24, 13, 12],
    [13, 21, 10],
    [35, 21, 10],
    [24, 25, 13],
    [17, 11, 8],
    [32, 11, 8],
  ];
  for (const [cx, cy, radius] of clumps) {
    for (let y = -radius; y <= radius; y++) {
      for (let x = -radius; x <= radius; x++) {
        if (Math.hypot(x, y) > radius - random() * 2) continue;
        const light = -x - y > radius * 0.2 ? 2 : x + y > radius * 0.6 ? 0 : 1;
        context.fillStyle = greens[light + (random() > 0.6 ? 1 : 0)];
        context.fillRect(cx + x, cy + y, 1, 1);
      }
    }
  }
});

/** Two crossed cards per tree, which is how it was done. */
function crossedCards() {
  const a = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const b = a.clone().rotateY(Math.PI / 2);
  const geometry = new THREE.BufferGeometry();
  for (const name of ["position", "uv"]) {
    const size = name === "uv" ? 2 : 3;
    geometry.setAttribute(
      name,
      new THREE.Float32BufferAttribute(
        [...a.attributes[name].array, ...b.attributes[name].array],
        size
      )
    );
  }
  const index = Array.from(a.index!.array);
  geometry.setIndex([...index, ...index.map((i) => i + 4)]);
  return geometry;
}

function treeMaterial(map: THREE.Texture) {
  return retro(
    new THREE.MeshBasicMaterial({
      map,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
    }),
    (shader) => {
      // Don't let a tree right in front of the camera fill the screen.
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <map_fragment>",
        "if (1.0 / gl_FragCoord.w < 7.0) discard;\n#include <map_fragment>"
      );
    }
  );
}

function Trees() {
  const meshes = useMemo(() => {
    const geometry = crossedCards();
    const turn = new THREE.Object3D();
    return [pineTexture, leafTexture].map((texture, kind) => {
      const group = trees.filter((tree) => tree.kind === kind);
      const mesh = new THREE.InstancedMesh(
        geometry,
        treeMaterial(texture),
        group.length
      );
      group.forEach((tree, i) => {
        const width = tree.radius * (kind === 0 ? 2.5 : 2.3);
        turn.position.set(tree.x, tree.y, tree.z);
        turn.rotation.y = (i * 2.4) % Math.PI;
        turn.scale.set(width, tree.height, width);
        turn.updateMatrix();
        mesh.setMatrixAt(i, turn.matrix);
        const shade = 0.82 + ((i * 7) % 10) / 40;
        mesh.setColorAt(i, new THREE.Color(shade, shade, shade));
      });
      mesh.frustumCulled = false;
      return mesh;
    });
  }, []);

  return (
    <>
      {meshes.map((mesh, i) => (
        <primitive key={i} object={mesh} />
      ))}
    </>
  );
}

export default Trees;
