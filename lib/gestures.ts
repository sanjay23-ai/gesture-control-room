import { PinchState, pinchPoint, pinchRatio, type Point, type Size } from "./hand.ts";

export type Pose = "none" | "point" | "pinch" | "scroll" | "palm";

/** How long an open palm must be held still to pause or resume. */
export const PALM_HOLD_MS = 1000;
/** Letting go of a panel opens the hand; a palm this soon after doesn't count. */
const AFTER_RELEASE_MS = 800;
/** A new pose must last this long, so one misread frame changes nothing. */
const SETTLE_MS = 120;

/** Read the shape of a single frame. Thresholds come from tests/fixtures/hands.json. */
export function readHand(hand: Point[], video: Size) {
  const dist = (a: number, b: number) =>
    Math.hypot((hand[a].x - hand[b].x) * video.width, (hand[a].y - hand[b].y) * video.height);
  // A finger is straight when its tip is well beyond its middle joint, seen from the wrist.
  const straight = (tip: number) => dist(tip, 0) > dist(tip - 2, 0) * 1.15;
  const [index, middle, ring, pinky] = [8, 12, 16, 20].map(straight);
  const size = dist(0, 9);
  // Raised like a stop sign. A hand resting on an arm or chin has its fingers sideways, or looks small.
  const up = (hand[0].y - hand[12].y) * video.height;
  const aside = Math.abs(hand[0].x - hand[12].x) * video.width;
  const raised = up > aside * 1.2 && size > video.height * 0.1;
  const thumb = dist(4, 17) > dist(3, 17) * 0.95;
  return {
    // Fingertip curled back past its own knuckle. A pinching index finger never is.
    fist: dist(8, 0) < dist(5, 0),
    twoFingers: index && middle && !ring && !pinky,
    pointing: index && !middle && !ring && !pinky,
    palm: thumb && index && middle && ring && pinky && raised,
    size,
  };
}

/** Where the hand is pointing, which depends on what it is doing. */
export function anchor(hand: Point[], pose: Pose): Point {
  if (pose === "scroll")
    return { x: (hand[8].x + hand[12].x) / 2, y: (hand[8].y + hand[12].y) / 2 };
  if (pose === "point") return hand[8];
  if (pose === "palm") return hand[9];
  return pinchPoint(hand);
}

export class GestureState {
  pose: Pose = "none";
  /** False while the pose is only carried over a doubtful frame. */
  clear = false;
  /** 0 to 1 while an open palm is being held. */
  palmProgress = 0;

  private pinch = new PinchState();
  private candidate: Pose = "none";
  private candidateSince = 0;
  private releasedAt = -Infinity;
  private palmStart: { at: number; x: number; y: number } | null = null;
  private palmSpent = false;

  /** Call once per video frame. Returns true on the frame a palm hold completes. */
  update(hand: Point[] | null, video: Size, now: number): boolean {
    const shape = hand && readHand(hand, video);
    const wasHeld = this.pinch.held;
    // A fist also brings thumb and index together, so it can't start a grab.
    const ratio = !hand ? null : !wasHeld && shape!.fist ? Infinity : pinchRatio(hand, video);
    const held = this.pinch.update(ratio, now);
    if (wasHeld && !held) this.releasedAt = now;

    if (held) {
      this.setPose("pinch", now);
      this.clear = hand !== null;
    } else {
      if (this.pose === "pinch") this.setPose("none", now);
      const seen: Pose = shape?.twoFingers
        ? "scroll"
        : shape?.palm
          ? "palm"
          : shape?.pointing
            ? "point"
            : "none";
      if (seen !== this.candidate) {
        this.candidate = seen;
        this.candidateSince = now;
      }
      if (seen !== this.pose && now - this.candidateSince >= SETTLE_MS) this.setPose(seen, now);
      this.clear = seen === this.pose;
    }
    return this.updatePalm(hand, shape?.size ?? 0, video, now);
  }

  private setPose(pose: Pose, now: number) {
    if (pose === this.pose) return;
    this.pose = pose;
    this.candidate = pose;
    this.candidateSince = now;
    this.palmStart = null;
    this.palmSpent = pose === "palm" && now - this.releasedAt < AFTER_RELEASE_MS;
  }

  private updatePalm(hand: Point[] | null, size: number, video: Size, now: number): boolean {
    this.palmProgress = 0;
    if (this.pose !== "palm" || this.palmSpent || !hand) return false;
    const x = hand[9].x * video.width;
    const y = hand[9].y * video.height;
    // An open hand travelling across the screen is not a stop sign: restart the hold.
    if (!this.palmStart || Math.hypot(x - this.palmStart.x, y - this.palmStart.y) > size / 2)
      this.palmStart = { at: now, x, y };
    this.palmProgress = Math.min((now - this.palmStart.at) / PALM_HOLD_MS, 1);
    if (this.palmProgress < 1) return false;
    this.palmProgress = 0;
    this.palmSpent = true; // lower the palm before it can fire again
    return true;
  }
}
