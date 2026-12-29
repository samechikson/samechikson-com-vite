import * as THREE from "three";

/** Paints a canvas and wraps it as a smooth, mipmapped texture. */
export function canvasTexture(
  width: number,
  height: number,
  paint: (context: CanvasRenderingContext2D) => void
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d")!);
  return smoothTexture(canvas);
}

export function smoothTexture(canvas: HTMLCanvasElement) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Bands of color down a pole, as many as given. */
export function bands(colors: string[]) {
  return canvasTexture(4, 256, (context) => {
    colors.forEach((color, i) => {
      context.fillStyle = color;
      context.fillRect(0, (i * 256) / colors.length, 4, 256 / colors.length + 1);
    });
  });
}
