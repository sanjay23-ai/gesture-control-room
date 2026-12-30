import assert from "node:assert/strict";
import { test } from "node:test";
import { fitSize } from "../lib/fit.ts";

const screens = [[1024, 600], [1280, 620], [1366, 680], [1536, 730], [1920, 950], [2560, 1300], [3840, 2000]];

test("whatever opens fits the screen and leaves the voice agent free", () => {
  for (const [width, height] of screens)
    for (const what of ["window", "video", "panel"] as const) {
      const size = fitSize(what, { width, height }, { width: 390, height: 460 });
      assert.ok(size.height <= height - 210, `${what} on ${width}x${height} is ${size.height} high`);
      assert.ok(size.width <= width * 0.45, `${what} on ${width}x${height} is ${size.width} wide`);
    }
});

test("bigger screens get bigger windows, and videos stay 16:9", () => {
  const [small, large] = [{ width: 1366, height: 680 }, { width: 2560, height: 1300 }];
  assert.ok(fitSize("window", large).width > fitSize("window", small).width);
  const { width, height } = fitSize("video", large);
  assert.ok(Math.abs((width - 32) / (height - 166) - 16 / 9) < 0.01);
});
