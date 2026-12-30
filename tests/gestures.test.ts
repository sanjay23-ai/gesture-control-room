import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GestureState } from "../lib/gestures.ts";

// Landmarks MediaPipe found in photos of real hands, in pixels of a 1280x720 frame.
const video = { width: 1280, height: 720 };
const photos: Record<string, [number, number][]> = JSON.parse(
  readFileSync(new URL("./fixtures/hands.json", import.meta.url), "utf8"),
);
const hand = (name: string, dx = 0) =>
  photos[name].map(([x, y]) => ({ x: (x + dx) / video.width, y: y / video.height }));

/** Feeds a pose at 30 fps and counts how often the palm hold fires. */
function player() {
  const state = new GestureState();
  let now = 0;
  return {
    state,
    show(name: string | null, ms: number, speed = 0) {
      let fired = 0;
      for (let t = 0; t < ms; t += 33) {
        now += 33;
        if (state.update(name ? hand(name, (speed * t) / 1000) : null, video, now)) fired++;
      }
      return fired;
    },
  };
}

test("each photo reads as the right pose", () => {
  const expected = {
    pinch: "pinch", pinchSide: "pinch", twoFingers: "scroll", palm: "palm",
    fist: "none", pointing: "point", thumbUp: "none",
  };
  for (const [name, pose] of Object.entries(expected)) {
    const p = player();
    p.show(name, 300);
    assert.equal(p.state.pose, pose, name);
  }
});

test("a held palm fires once, then again only after it is lowered", () => {
  const p = player();
  assert.equal(p.show("palm", 800), 0);
  assert.equal(p.show("palm", 3000), 1);
  p.show("pointing", 300);
  assert.equal(p.show("palm", 1500), 1);
});

test("a resting hand does not pause", () => {
  // The same open hand, lying sideways as on a folded arm, then far too small to be a signal.
  const open = photos.palm.map(([x, y]) => ({ x: x / video.width, y: y / video.height }));
  const wrist = open[0];
  const sideways = photos.palm.map(([x, y]) => ({
    x: wrist.x + (y - photos.palm[0][1]) / video.width,
    y: wrist.y + (x - photos.palm[0][0]) / video.height,
  }));
  const small = open.map((p) => ({ x: wrist.x + (p.x - wrist.x) * 0.25, y: wrist.y + (p.y - wrist.y) * 0.25 }));
  for (const hand of [sideways, small]) {
    const state = new GestureState();
    for (let now = 0; now < 3000; now += 33) assert.equal(state.update(hand, video, now), false);
  }
});

test("opening the hand to drop a panel does not pause", () => {
  const p = player();
  p.show("pinch", 500);
  assert.equal(p.show("palm", 3000), 0);
});

test("an open hand moving across the screen does not pause", () => {
  assert.equal(player().show("palm", 2000, 300), 0);
});

test("one misread frame does not interrupt scrolling or a palm hold", () => {
  const p = player();
  p.show("twoFingers", 300);
  p.show("pointing", 33);
  assert.equal(p.state.pose, "scroll");
  assert.equal(p.state.clear, false);
  const q = player();
  q.show("palm", 600);
  q.show(null, 33);
  assert.equal(q.show("palm", 700), 1);
});

test("a panel already held survives the hand closing into a fist", () => {
  const p = player();
  p.show("pinch", 300);
  p.show("fist", 300);
  assert.equal(p.state.pose, "pinch");
});
