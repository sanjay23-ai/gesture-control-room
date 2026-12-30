import type { Point, Size } from "./hand.ts";

/** The hand must look this much smaller or bigger than when it last settled. */
const PUSH = 0.7;
const PULL = 1.4;
const HOLD_MS = 250;

/** Apparent size of a hand. The larger of two measures, so tilting it changes little. */
export function handSize(hand: Point[], video: Size): number {
  const dist = (a: number, b: number) =>
    Math.hypot((hand[a].x - hand[b].x) * video.width, (hand[a].y - hand[b].y) * video.height);
  return Math.max(dist(0, 9), dist(5, 17) * 1.25);
}

/** Notices a held panel being pushed away from the camera or pulled towards it. */
export class DepthGesture {
  private from = 0;
  private since: number | null = null;

  update(size: number, now: number): "behind" | "front" | null {
    this.from ||= size;
    const ratio = size / this.from;
    if (ratio > PUSH && ratio < PULL) {
      this.since = null;
      return null;
    }
    this.since ??= now;
    if (now - this.since < HOLD_MS) return null;
    this.since = null;
    this.from = size;
    return ratio < 1 ? "behind" : "front";
  }
}
