// The late-90s look: every material gets the same small shader patch.
//  - vertices snap to whole pixels, so models shimmer slightly as they move
//  - colors are dithered down to 15-bit

import * as THREE from "three";

export const resolution = { value: new THREE.Vector2(320, 240) };

const SNAP = /* glsl */ `
#include <project_vertex>
if (gl_Position.w > 0.0) {
  vec2 snapped = gl_Position.xy / gl_Position.w * uResolution * 0.5;
  gl_Position.xy = floor(snapped + 0.5) / (uResolution * 0.5) * gl_Position.w;
}
`;

const DITHER = /* glsl */ `
#include <dithering_fragment>
{
  ivec2 p = ivec2(gl_FragCoord.xy) & 3;
  int a = p.x ^ p.y;
  int order = ((a & 1) << 3) | ((p.y & 1) << 2) | (a & 2) | ((p.y & 2) >> 1);
  float threshold = (float(order) + 0.5) / 16.0;
  gl_FragColor.rgb = floor(gl_FragColor.rgb * 31.0 + threshold) / 31.0;
}
`;

type Shader = THREE.WebGLProgramParametersWithUniforms;

export function retro<T extends THREE.Material>(
  material: T,
  extend?: (shader: Shader) => void
) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uResolution = resolution;
    shader.vertexShader =
      "uniform vec2 uResolution;\n" +
      shader.vertexShader.replace("#include <project_vertex>", SNAP);
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <dithering_fragment>",
      DITHER
    );
    extend?.(shader);
  };
  // three.js shares programs by this key, so patched variants need their own.
  material.customProgramCacheKey = () => `retro:${extend ?? ""}`;
  return material;
}

/** A canvas texture with hard pixel edges. */
export function pixelTexture(
  width: number,
  height: number,
  paint: (context: CanvasRenderingContext2D) => void
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d")!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  return texture;
}
