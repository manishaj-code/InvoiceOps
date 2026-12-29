/** Source geometry (docs/18): normalised 0–1 page coordinates, origin top-left. */
export interface BoundingBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PixelBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

export type Rotation = 0 | 90 | 180 | 270;

/** The box as it appears after turning the page clockwise. */
function rotate({ left, top, width, height }: BoundingBox, rotation: Rotation): BoundingBox {
  switch (rotation) {
    case 90:
      return { left: 1 - top - height, top: left, width: height, height: width };
    case 180:
      return { left: 1 - left - width, top: 1 - top - height, width, height };
    case 270:
      return { left: top, top: 1 - left - width, width: height, height: width };
    default:
      return { left, top, width, height };
  }
}

/**
 * `rendered` is the on-screen size of the page, so it already includes zoom and
 * rotation. `rotation` is only the turn applied after the geometry was measured.
 */
export function bboxToPixels(bbox: BoundingBox, rendered: Size, rotation: Rotation = 0): PixelBox {
  const turned = rotate(bbox, rotation);
  return {
    x: turned.left * rendered.width,
    y: turned.top * rendered.height,
    width: turned.width * rendered.width,
    height: turned.height * rendered.height,
  };
}
