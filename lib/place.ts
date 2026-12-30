import type { Point, Size } from "./hand.ts";
import { overlap } from "./merge.ts";

export type Box = Point & Size;

/** Kept clear for the app icons at the sides and the voice agent at the bottom. */
const EDGE = { side: 116, top: 20, bottom: 190 };
const STEP = 20;

/** The nearest spot to your face that covers neither the face nor other panels, or the best compromise. */
export function placeNear(face: Box, size: Size, stage: Size, others: Box[]): Point {
  const right = Math.max(stage.width - EDGE.side - size.width, EDGE.side);
  const bottom = Math.max(stage.height - EDGE.bottom - size.height, EDGE.top);
  const middle = { x: face.x + face.width / 2, y: face.y + face.height / 2 };
  let best = { x: EDGE.side, y: EDGE.top };
  let lowest = Infinity;
  for (let x = EDGE.side; x <= right; x += STEP)
    for (let y = EDGE.top; y <= bottom; y += STEP) {
      const box = { x, y, ...size };
      const covered = others.reduce((sum, other) => sum + overlap(box, other), 0);
      const away = Math.hypot(x + size.width / 2 - middle.x, y + size.height / 2 - middle.y) / stage.width;
      const cost = overlap(box, face) * 12 + covered * 4 + away;
      if (cost < lowest) {
        lowest = cost;
        best = { x, y };
      }
    }
  return best;
}

/** Used until the camera has found a face. */
export const usualFace = (stage: Size): Box => ({
  x: stage.width / 2 - stage.height * 0.18,
  y: stage.height * 0.14,
  width: stage.height * 0.36,
  height: stage.height * 0.46,
});
