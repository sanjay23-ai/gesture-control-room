import { LOST_HAND_GRACE_MS, type Point, type Size } from "./hand.ts";

/** A hand can't cross more of the picture than this between two frames. */
const MAX_JUMP = 0.35;

/** The tracker lists hands in any order. This keeps each hand in the same place from frame to frame. */
export class HandSlots {
  private last: ((Point & { at: number }) | null)[] = [null, null];

  assign(found: Point[][], video: Size, now: number): (Point[] | null)[] {
    const px = (p: Point) => ({ x: p.x * video.width, y: p.y * video.height });
    const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
    let hands = found.map((points) => ({ points, at: px(points[9]), size: gap(px(points[0]), px(points[9])) }));
    // One hand is sometimes reported twice.
    if (hands.length > 1 && gap(hands[0].at, hands[1].at) < hands[0].size * 0.4) hands = hands.slice(0, 1);

    const slots: (Point[] | null)[] = [null, null];
    const known = this.last.map((l) => l !== null && now - l.at <= LOST_HAND_GRACE_MS);
    const pairs = hands
      .flatMap((hand) => slots.map((_, slot) => ({ hand, slot, gap: known[slot] ? gap(hand.at, this.last[slot]!) : Infinity })))
      .filter((pair) => pair.gap < MAX_JUMP * video.width)
      .sort((a, b) => a.gap - b.gap);
    const placed = new Set<(typeof hands)[number]>();
    const put = (hand: (typeof hands)[number], slot: number) => {
      slots[slot] = hand.points;
      this.last[slot] = { ...hand.at, at: now };
      placed.add(hand);
    };
    for (const { hand, slot } of pairs) if (!placed.has(hand) && !slots[slot]) put(hand, slot);
    for (const hand of hands) {
      if (placed.has(hand)) continue;
      // A new hand. Leave a slot whose hand has only just vanished for that hand, if there's a choice.
      const free = [0, 1].filter((slot) => !slots[slot]);
      put(hand, free.find((slot) => !known[slot]) ?? free[0]);
    }
    return slots;
  }
}
