import type { CSSProperties } from "react";
import { RAILS } from "@/lib/apps";

/** Apps on two curved rails, like brackets around you. Pinch or click one to open it. */
export default function Rails({ onOpen }: { onOpen: (name: string) => void }) {
  return (["left", "right"] as const).map((side) => (
    <nav key={side} className="rail" data-side={side} aria-label={`Apps, ${side}`}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        <path d="M92 0Q-28 50 92 100" />
      </svg>
      {RAILS[side].map((app, i, all) => {
        const t = 0.08 + (0.84 * i) / (all.length - 1); // place along the curve
        const x = 92 * (1 - t) ** 2 + 2 * -28 * t * (1 - t) + 92 * t ** 2;
        return (
          <button
            key={app.name}
            data-app={app.name}
            style={
              {
                "--x": side === "left" ? `${x}%` : `${100 - x}%`,
                "--y": `${t * 100}%`,
                "--brand": app.colour,
              } as CSSProperties
            }
            onClick={() => onOpen(app.name)}
          >
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d={app.path} />
            </svg>
            <span>{app.name}</span>
          </button>
        );
      })}
    </nav>
  ));
}
