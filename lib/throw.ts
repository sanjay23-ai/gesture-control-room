import type { Point } from "./hand.ts";

export type Sample = Point & { at: number };

/** Letting go faster than this many screen widths per second is a throw. */
export const THROW_SPEED = 1.1;
/** Speed is measured over the last moments before letting go. */
const WINDOW_MS = 150;
/** A panel counts as aimed at if it is within this angle of the throw. */
const AIM = Math.cos((40 * Math.PI) / 180);

/** Keep only what is needed to measure the speed at release. */
export function track(path: Sample[], sample: Sample) {
  path.push(sample);
  while (path.length > 2 && path[1].at <= sample.at - WINDOW_MS) path.shift();
}

/** Pixels per second at release. Zero if the last movement is older than `maxAge`. */
export function velocity(path: Sample[], now: number, maxAge: number): Point {
  const last = path.at(-1);
  if (!last || now - last.at > maxAge) return { x: 0, y: 0 };
  const seconds = (last.at - path[0].at) / 1000;
  if (seconds < 0.03) return { x: 0, y: 0 }; // too short to trust
  return { x: (last.x - path[0].x) / seconds, y: (last.y - path[0].y) / seconds };
}

/** Which of these the throw was aimed at, if any. */
export function aimedAt<T extends Point>(from: Point, v: Point, targets: T[]): T | undefined {
  const speed = Math.hypot(v.x, v.y);
  let best: T | undefined;
  let closest = AIM;
  for (const target of targets) {
    const dx = target.x - from.x;
    const dy = target.y - from.y;
    const match = (dx * v.x + dy * v.y) / (Math.hypot(dx, dy) * speed || 1);
    if (match >= closest) {
      best = target;
      closest = match;
    }
  }
  return best;
}
