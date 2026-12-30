import type { Size } from "./hand.ts";

/** Kept free below for the voice agent, and a little above. */
const KEEP = 210;
/** Everything in a video panel except the picture. */
const AROUND = { width: 32, height: 166 };

const between = (low: number, v: number, high: number) => Math.round(Math.min(Math.max(v, low), high));

/** How big something should be on this screen: leaving room for your face, the app icons and the voice agent. */
export function fitSize(what: "window" | "video" | "panel", stage: Size, wanted: Size = { width: 0, height: 0 }): Size {
  const tall = Math.max(stage.height - KEEP, 260);
  const wide = Math.max(stage.width - 24, 200);
  if (what === "panel") return { width: Math.min(wanted.width, wide), height: Math.min(wanted.height, tall) };
  if (what === "window")
    return { width: Math.min(between(400, stage.width * 0.35, 760), wide), height: Math.min(tall, 960) };
  // The picture keeps its 16:9 shape, so whichever side runs out first decides.
  const picture = Math.min(between(400, stage.width * 0.33, 800), wide - AROUND.width, ((tall - AROUND.height) * 16) / 9);
  const width = Math.max(Math.round(picture), 200);
  return { width: width + AROUND.width, height: Math.round((width * 9) / 16) + AROUND.height };
}
