export type Size = { width: number; height: number };
const TAB = { width: 128, height: 40 };

/** Panel outline: a raised name tab that flows into the body, and one deep corner. */
export function framePath({ width: w, height: h }: Size, tabLeft: number): string {
  const s = TAB.height;
  const r = 20; // small corners
  const deep = 60; // bottom right
  const c = 34; // width of the slope beside the tab
  const right = tabLeft + TAB.width;
  const start =
    tabLeft === 0
      ? `M0 ${r}Q0 0 ${r} 0`
      : `M0 ${s + r}Q0 ${s} ${r} ${s}H${tabLeft - c}C${tabLeft - c / 2} ${s} ${tabLeft - c / 2} 0 ${tabLeft} 0`;
  const end =
    right === w
      ? `H${w - r}Q${w} 0 ${w} ${r}`
      : `H${right}C${right + c / 2} 0 ${right + c / 2} ${s} ${right + c} ${s}H${w - r}Q${w} ${s} ${w} ${s + r}`;
  return `${start}${end}V${h - deep}Q${w} ${h} ${w - deep} ${h}H${r}Q0 ${h} 0 ${h - r}Z`;
}

/** The tab sits on the outer side, so left and right panels mirror each other. */
export const tabLeft = (side: "left" | "right", size: Size) => (side === "left" ? 0 : size.width - TAB.width);
