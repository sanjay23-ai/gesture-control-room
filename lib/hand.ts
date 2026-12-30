export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

// Tune these on your own camera; the on-screen readout shows the live pinch value.
export const GRAB_BELOW = 0.35;
export const RELEASE_ABOVE = 0.5;
/** Keep holding through tracking gaps shorter than this. */
export const LOST_HAND_GRACE_MS = 300;

/** Thumb-to-index gap divided by palm length, so distance from the camera doesn't matter. */
export function pinchRatio(hand: Point[], video: Size): number {
  // Landmarks are 0-1 on each axis, so scale to pixels before measuring.
  const dist = (a: Point, b: Point) =>
    Math.hypot((a.x - b.x) * video.width, (a.y - b.y) * video.height);
  return dist(hand[4], hand[8]) / dist(hand[0], hand[9]);
}

/** Midpoint of thumb and index tips: moves less than either tip as the pinch closes. */
export function pinchPoint(hand: Point[]): Point {
  return { x: (hand[4].x + hand[8].x) / 2, y: (hand[4].y + hand[8].y) / 2 };
}

/** Map a 0-1 video point to stage pixels, for a mirrored `object-fit: cover` video. */
export function toStage(p: Point, video: Size, stage: Size): Point {
  const scale = Math.max(stage.width / video.width, stage.height / video.height);
  return {
    x: stage.width / 2 + (0.5 - p.x) * video.width * scale,
    y: stage.height / 2 + (p.y - 0.5) * video.height * scale,
  };
}

/** Turns pinch ratios into a stable held / not held state. */
export class PinchState {
  held = false;
  private lastSeen = -Infinity;

  /** Pass null when no hand was found in this frame. */
  update(ratio: number | null, now: number): boolean {
    if (ratio === null) {
      if (now - this.lastSeen > LOST_HAND_GRACE_MS) this.held = false;
    } else {
      this.lastSeen = now;
      this.held = ratio < (this.held ? RELEASE_ABOVE : GRAB_BELOW);
    }
    return this.held;
  }
}
