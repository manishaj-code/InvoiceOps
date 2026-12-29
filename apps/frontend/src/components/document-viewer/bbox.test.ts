import { describe, expect, it } from 'vitest';
import { bboxToPixels, type Rotation } from './bbox';

const bbox = { left: 0.1, top: 0.2, width: 0.3, height: 0.05 };
/** A page 600×800 CSS pixels at 100%. */
const at = (zoom: number) => ({ width: 600 * zoom, height: 800 * zoom });

describe('bboxToPixels', () => {
  it.each([
    [0.5, { x: 30, y: 80, width: 90, height: 20 }],
    [1, { x: 60, y: 160, width: 180, height: 40 }],
    [2, { x: 120, y: 320, width: 360, height: 80 }],
  ])('scales with zoom %s', (zoom, expected) => {
    const box = bboxToPixels(bbox, at(zoom));
    for (const key of ['x', 'y', 'width', 'height'] as const) {
      expect(box[key]).toBeCloseTo(expected[key]);
    }
  });

  // `rendered` is the turned page, so a quarter turn swaps its sides.
  it.each<[Rotation, number[]]>([
    [90, [600, 60, 40, 180]],
    [180, [360, 600, 180, 40]],
    [270, [160, 360, 40, 180]],
  ])('follows a clockwise turn of %s degrees', (rotation, [x, y, width, height]) => {
    const size = rotation === 180 ? { width: 600, height: 800 } : { width: 800, height: 600 };
    const box = bboxToPixels(bbox, size, rotation);
    expect(box.x).toBeCloseTo(x);
    expect(box.y).toBeCloseTo(y);
    expect(box.width).toBeCloseTo(width);
    expect(box.height).toBeCloseTo(height);
  });
});
