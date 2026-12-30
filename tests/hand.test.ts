import assert from "node:assert/strict";
import { test } from "node:test";
import { PinchState, pinchRatio, toStage } from "../lib/hand.ts";
import { OneEuro } from "../lib/oneEuro.ts";

test("pinch grabs and releases at different thresholds", () => {
  const pinch = new PinchState();
  assert.equal(pinch.update(0.4, 0), false);
  assert.equal(pinch.update(0.3, 33), true);
  assert.equal(pinch.update(0.45, 66), true);
  assert.equal(pinch.update(0.55, 99), false);
});

test("a short tracking gap keeps the grab, a long one drops it", () => {
  const pinch = new PinchState();
  pinch.update(0.2, 0);
  assert.equal(pinch.update(null, 200), true);
  assert.equal(pinch.update(null, 400), false);
});

test("pinch ratio is the same whichever way the hand is turned", () => {
  const video = { width: 1280, height: 720 };
  const hand = (points: Record<number, [number, number]>) =>
    Array.from({ length: 21 }, (_, i) => {
      const [x, y] = points[i] ?? [0, 0];
      return { x: x / video.width, y: y / video.height };
    });
  const upright = hand({ 0: [500, 600], 9: [500, 400], 4: [500, 300], 8: [560, 300] });
  const sideways = hand({ 0: [600, 500], 9: [400, 500], 4: [300, 500], 8: [300, 560] });
  assert.ok(Math.abs(pinchRatio(upright, video) - 0.3) < 1e-9);
  assert.ok(Math.abs(pinchRatio(sideways, video) - 0.3) < 1e-9);
});

test("stage mapping mirrors x and accounts for cropping", () => {
  const video = { width: 1280, height: 720 };
  const square = { width: 720, height: 720 }; // crops 280px off each side
  assert.deepEqual(toStage({ x: 0.5, y: 0.5 }, video, square), { x: 360, y: 360 });
  assert.equal(toStage({ x: 280 / 1280, y: 0 }, video, square).x, 720);
});

test("filter cuts jitter at rest and keeps up with a fast move", () => {
  const filter = new OneEuro(1.2, 0.01);
  let t = 0;
  let worst = 0;
  for (let i = 0; i < 120; i++) {
    const out = filter.next(500 + (i % 2 ? 4 : -4), (t += 33));
    if (i > 30) worst = Math.max(worst, Math.abs(out - 500));
  }
  assert.ok(worst < 1.5, `jitter ${worst}px from ±4px input`);

  let raw = 500;
  let out = 500;
  for (let i = 0; i < 20; i++) out = filter.next((raw += 40), (t += 33));
  assert.ok(raw - out < 60, `lag ${raw - out}px at 1200px/s`);
});
