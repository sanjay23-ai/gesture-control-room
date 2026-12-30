import type { Point, Size } from "./hand.ts";
import type { PanelData } from "./panels.ts";

type Box = Point & Size;

/** Pushing the panels this much further over each other merges them. */
export const MERGE_OVERLAP = 0.3;

/** How much of the smaller panel is covered by the other, 0 to 1. */
export function overlap(a: Box, b: Box): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (width <= 0 || height <= 0) return 0;
  return (width * height) / Math.min(a.width * a.height, b.width * b.height);
}

/** Why these can't be merged, or null if they can. */
export function mergeProblem(a: PanelData, b: PanelData): string | null {
  if ([a.kind, b.kind].some((kind) => kind === "video" || kind === "app")) return "Only lists, answers and emails can be merged.";
  if ((a.kind === "email") !== (b.kind === "email")) return "Emails only merge with other emails.";
  if (a.state === "working" || b.state === "working") return "One of these is still working. Merge them when it's done.";
  return null;
}

/** Combine two finished panels. The first keeps its place in the app and gains the other's work. */
export function mergeInto(a: PanelData, b: PanelData): Partial<PanelData> {
  const seen = new Set<string>();
  const items = [...a.items, ...b.items].filter((item) => {
    const name = item.title.trim().toLowerCase();
    if (seen.has(name)) return false;
    seen.add(name);
    return true;
  });
  const drafts = [...a.drafts, ...b.drafts].map((draft, key) => ({ ...draft, key }));
  const twice = a.items.length + b.items.length - items.length;
  const count = items.length || drafts.length;
  return {
    items,
    drafts,
    text: [a.text, b.text].filter(Boolean).join("\n\n"),
    answer: [a.answer, b.answer].filter(Boolean).join(" "),
    prompt: `${a.prompt} + ${b.prompt}`,
    state: "done",
    confirming: false,
    merged: a.merged + b.merged + 1,
    status: count
      ? `${count} merged${twice ? `, ${twice} ${twice === 1 ? "was" : "were"} on both lists` : ""}`
      : "Merged",
  };
}
