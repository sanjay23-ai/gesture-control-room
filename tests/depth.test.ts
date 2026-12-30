import assert from "node:assert/strict";
import { test } from "node:test";
import { parse } from "../lib/commands.ts";
import { DepthGesture } from "../lib/depth.ts";
import { youtubeId } from "../lib/links.ts";
import { overlap } from "../lib/merge.ts";
import { placeNear } from "../lib/place.ts";

const stage = { width: 1913, height: 898 };
const face = { x: 860, y: 120, width: 400, height: 540 }; // from a real screenshot
const size = { width: 390, height: 430 };

test("a new panel sits right beside the face without covering it", () => {
  const box = { ...placeNear(face, size, stage, []), ...size };
  assert.equal(overlap(box, face), 0);
  const gap = Math.max(face.x - (box.x + box.width), box.x - (face.x + face.width));
  assert.ok(gap >= 0 && gap <= 20, `gap ${gap}`);
});

test("three panels fit around the face, and a fourth hides little", () => {
  const boxes: (typeof face)[] = [];
  for (let i = 0; i < 4; i++) boxes.push({ ...placeNear(face, { width: 350, height: 330 }, stage, boxes), width: 350, height: 330 });
  for (const a of boxes) {
    assert.ok(overlap(a, face) < 0.02);
  }
  for (const [i, a] of boxes.entries())
    for (const [j, b] of boxes.entries()) if (i < j) assert.ok(overlap(a, b) < (j < 3 ? 0.01 : 0.35), `${i} and ${j}`);
});

test("a tiny window still gets a position on the screen", () => {
  assert.deepEqual(placeNear(face, size, { width: 300, height: 300 }, []), { x: 116, y: 20 });
});

/** Feeds hand sizes at 30 fps and collects what was noticed. */
function push(...stretches: [size: number, ms: number][]) {
  const g = new DepthGesture();
  const seen: string[] = [];
  let now = 0;
  for (const [size, ms] of stretches)
    for (let t = 0; t < ms; t += 33) {
      const what = g.update(size, (now += 33));
      if (what) seen.push(what);
    }
  return seen;
}

test("pushing a panel away puts it behind, and pulling brings it back", () => {
  assert.deepEqual(push([100, 300], [60, 600], [100, 600]), ["behind", "front"]);
});

test("a wobble or a single misread size changes nothing", () => {
  assert.deepEqual(push([100, 300], [80, 1000], [120, 1000]), []);
  assert.deepEqual(push([100, 300], [50, 100], [100, 500]), []);
});

test("only real YouTube links are played", () => {
  assert.equal(youtubeId("https://www.youtube.com/watch?list=x&v=JGwWNGJdvx8&t=3"), "JGwWNGJdvx8");
  assert.equal(youtubeId("https://youtu.be/JGwWNGJdvx8?si=abc"), "JGwWNGJdvx8");
  assert.equal(youtubeId("shape of you"), null);
});

test("depth, gathering and sound can be spoken", () => {
  const cases: [string, ReturnType<typeof parse>][] = [
    ["Put this behind me", { do: "depth", behind: true }],
    ["send it to the back", { do: "depth", behind: true }],
    ["bring this to the front", { do: "depth", behind: false }],
    ["put it in front of me", { do: "depth", behind: false }],
    ["bring everything closer", { do: "gather" }],
    ["come closer", { do: "gather" }],
    ["sound off", { do: "sound", on: false }],
    ["turn the sounds on", { do: "sound", on: true }],
    ["send it", { do: "send" }],
  ];
  for (const [said, expected] of cases) assert.deepEqual(parse(said), expected, said);
});
