import assert from "node:assert/strict";
import { test } from "node:test";
import type { Point } from "../lib/hand.ts";
import { mergeInto, mergeProblem, overlap } from "../lib/merge.ts";
import type { PanelData } from "../lib/panels.ts";
import { aimedAt, track, velocity, type Sample } from "../lib/throw.ts";
import { HandSlots } from "../lib/twoHands.ts";
import { parse } from "../lib/commands.ts";
import { SAMPLES } from "../lib/samples.ts";

/** Moves through [ms, pixels per second] stretches at 30 fps. */
function path(...stretches: [number, number][]) {
  const samples: Sample[] = [];
  let at = 0;
  let x = 0;
  for (const [ms, speed] of stretches)
    for (let t = 0; t < ms; t += 33) {
      at += 33;
      x += speed * 0.033;
      track(samples, { x, y: 0, at });
    }
  return { samples, at };
}

test("speed is measured at release, not over the whole drag", () => {
  const flick = path([500, 100], [250, 2000]);
  assert.ok(Math.abs(velocity(flick.samples, flick.at, 80).x - 2000) < 50);
  const placed = path([400, 2000], [250, 50]);
  assert.ok(velocity(placed.samples, placed.at, 80).x < 100);
});

test("stopping before letting go is not a throw", () => {
  const { samples, at } = path([300, 2000]);
  assert.equal(velocity(samples, at + 200, 80).x, 0);
  assert.equal(velocity([], 0, 80).x, 0);
});

test("a throw picks the panel it points at", () => {
  const targets = [{ id: "right", x: 900, y: 120 }, { id: "down", x: 100, y: 900 }];
  assert.equal(aimedAt({ x: 100, y: 100 }, { x: 2000, y: 100 }, targets)?.id, "right");
  assert.equal(aimedAt({ x: 100, y: 100 }, { x: 0, y: 2000 }, targets)?.id, "down");
  assert.equal(aimedAt({ x: 100, y: 100 }, { x: -2000, y: 0 }, targets), undefined);
});

const video = { width: 1000, height: 1000 };
const handAt = (x: number): Point[] =>
  Array.from({ length: 21 }, (_, i) => ({ x: x / 1000, y: i === 0 ? 0.6 : 0.5 }));
const xs = (slots: (Point[] | null)[]) => slots.map((h) => h && Math.round(h[9].x * 1000));

test("hands keep their slots when the tracker swaps their order", () => {
  const slots = new HandSlots();
  assert.deepEqual(xs(slots.assign([handAt(200), handAt(800)], video, 0)), [200, 800]);
  assert.deepEqual(xs(slots.assign([handAt(780), handAt(220)], video, 33)), [220, 780]);
  assert.deepEqual(xs(slots.assign([handAt(770)], video, 66)), [null, 770]);
  assert.deepEqual(xs(slots.assign([handAt(760), handAt(230)], video, 99)), [230, 760]);
});

test("a far-off hand does not take over the one that just vanished", () => {
  const slots = new HandSlots();
  slots.assign([handAt(100)], video, 0);
  assert.deepEqual(xs(slots.assign([handAt(900)], video, 33)), [null, 900]);
});

test("one hand reported twice counts once", () => {
  assert.deepEqual(xs(new HandSlots().assign([handAt(500), handAt(510)], video, 0)), [500, null]);
});

test("overlap is a share of the smaller panel", () => {
  const box = (x: number, width = 100) => ({ x, y: 0, width, height: 100 });
  assert.equal(overlap(box(0), box(100)), 0);
  assert.equal(overlap(box(0), box(50)), 0.5);
  assert.equal(overlap(box(0, 400), box(50)), 1);
});

const panel = (change: object) =>
  ({ kind: "research", state: "done", items: [], drafts: [], text: "", answer: "", prompt: "p", merged: 0, ...change }) as unknown as PanelData;

test("merging joins lists and drops repeats", () => {
  const merged = mergeInto(panel({ items: SAMPLES[0].items }), panel({ items: SAMPLES[1].items }));
  assert.equal(merged.items!.length, 5);
  assert.equal(merged.status, "5 merged, 1 was on both lists");
});

test("merged drafts keep their Gmail ids and sent marks, with keys of their own", () => {
  const draft = (id: string, state: string) => ({ key: 0, id, state });
  const merged = mergeInto(panel({ kind: "email", drafts: [draft("a", "sent")], confirming: true }), panel({ kind: "email", drafts: [draft("b", "ready")] }));
  assert.deepEqual(merged.drafts!.map((d) => [d.key, d.id, d.state]), [[0, "a", "sent"], [1, "b", "ready"]]);
  assert.equal(merged.confirming, false); // new recipients must be checked again
});

test("unfinished or mismatched panels don't merge", () => {
  assert.equal(mergeProblem(panel({}), panel({ kind: "claude" })), null);
  assert.ok(mergeProblem(panel({}), panel({ state: "working" })));
  assert.ok(mergeProblem(panel({}), panel({ kind: "email" })));
  assert.ok(mergeProblem(panel({ kind: "video" }), panel({ kind: "video" })));
});

test("practice can be asked for in a few ways", () => {
  for (const said of ["practice", "Practise", "show me some sample lists", "open the practice panels"])
    assert.deepEqual(parse(said), { do: "practice" }, said);
});
