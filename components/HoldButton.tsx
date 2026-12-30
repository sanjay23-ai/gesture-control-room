import { useEffect, useRef, type ReactNode } from "react";

const HOLD_MS = 1500;

/**
 * Acts only after being held until its ring fills. A pinching hand sends it "holdstart" and
 * "holdend" events; the mouse and keyboard do the same.
 */
export default function HoldButton({ onDone, children }: { onDone: () => void; children: ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    const el = ref.current!;
    let frame = 0;
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      el.style.setProperty("--hold", "0");
    };
    const start = () => {
      if (frame) return;
      const began = performance.now();
      const tick = (now: number) => {
        const progress = (now - began) / HOLD_MS;
        el.style.setProperty("--hold", String(Math.min(Math.max(progress, 0), 1)));
        if (progress < 1) frame = requestAnimationFrame(tick);
        else {
          stop();
          done.current();
        }
      };
      frame = requestAnimationFrame(tick);
    };
    el.addEventListener("holdstart", start);
    el.addEventListener("holdend", stop);
    return () => {
      stop();
      el.removeEventListener("holdstart", start);
      el.removeEventListener("holdend", stop);
    };
  }, []);
  const send = (name: string) => ref.current!.dispatchEvent(new Event(name));
  return (
    <button
      ref={ref}
      type="button"
      className="hold"
      data-hold
      onPointerDown={() => send("holdstart")}
      onPointerUp={() => send("holdend")}
      onPointerLeave={() => send("holdend")}
      onPointerCancel={() => send("holdend")}
      onBlur={() => send("holdend")}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) send("holdstart");
      }}
      onKeyUp={() => send("holdend")}
    >
      <i aria-hidden />
      {children}
    </button>
  );
}
