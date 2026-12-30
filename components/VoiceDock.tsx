"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { PanelData } from "@/lib/panels";

/** Live microphone wave. Flat when the microphone is off. */
function Wave({ analyser }: { analyser: RefObject<AnalyserNode | null> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const ratio = window.devicePixelRatio;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.scale(ratio, ratio);
    const samples = new Uint8Array(1024);
    let level = 0;
    let frame = 0;

    const draw = (time: number) => {
      frame = requestAnimationFrame(draw);
      let loudness = 0;
      if (analyser.current) {
        analyser.current.getByteTimeDomainData(samples);
        for (const s of samples) loudness += ((s - 128) / 128) ** 2;
        loudness = Math.min(Math.sqrt(loudness / samples.length) * 5, 1);
      }
      // Rise fast, fall slowly, like a voice.
      level += (loudness - level) * (loudness > level ? 0.4 : 0.08);

      ctx.clearRect(0, 0, width, height);
      ["#5fe3bd", "#7cc7ff", "#ffb35c", "#ff93a8"].forEach((colour, i) => {
        ctx.beginPath();
        for (let x = 0; x <= width; x += 3) {
          const t = x / width;
          const envelope = Math.sin(Math.PI * t) ** 2;
          const wave = Math.sin(t * (8 + i * 3) + time * (0.003 + i * 0.0012) + i * 2);
          ctx.lineTo(x, height / 2 + wave * envelope * (0.05 + level) * height * 0.46);
        }
        ctx.strokeStyle = colour;
        ctx.globalAlpha = analyser.current ? 0.95 : 0.35;
        ctx.lineWidth = 2;
        ctx.stroke();
      });
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [analyser]);
  return <canvas ref={canvasRef} className="wave" aria-hidden />;
}

type Props = {
  camera: "idle" | "loading" | "live" | "error";
  onStart: () => void;
  listening: boolean;
  onMic: () => void;
  analyser: RefObject<AnalyserNode | null>;
  heard: string;
  message: string;
  options: string[];
  onOption: (name: string) => void;
  panels: PanelData[];
  openIds: string[];
  onPanel: (id: string) => void;
  paused: boolean;
  onPause: () => void;
};

export default function VoiceDock(props: Props) {
  const { camera, listening, heard, message, options, openIds, paused } = props;
  const cameraOff = camera === "idle" || camera === "error";
  return (
    <section className="dock" aria-label="Voice agent" data-listening={listening}>
      {options.length > 0 && (
        <div className="options">
          {options.map((name) => (
            <button key={name} onClick={() => props.onOption(name)}>
              {name}
            </button>
          ))}
        </div>
      )}
      <p className="dock-text" data-heard={!!heard} role="status">
        {heard ? `“${heard}”` : message}
      </p>
      <Wave analyser={props.analyser} />
      <div className="dock-row">
        <div className="chips">
          {props.panels.map((panel) => (
            <button
              key={panel.id}
              aria-pressed={openIds.includes(panel.id)}
              style={{ "--agent": panel.colour } as React.CSSProperties}
              onClick={() => props.onPanel(panel.id)}
            >
              {panel.title}
            </button>
          ))}
        </div>
        <button
          className="mic"
          onClick={props.onMic}
          aria-pressed={listening}
          aria-label={listening ? "Stop listening" : "Start listening"}
        >
          <svg viewBox="0 0 24 24" aria-hidden>
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
          </svg>
        </button>
        <div className="actions">
          {cameraOff ? (
            <button className="primary" onClick={props.onStart}>
              {camera === "error" ? "Retry camera" : listening ? "Start camera" : "Start"}
            </button>
          ) : (
            <button className={paused ? "resume" : undefined} onClick={props.onPause}>{paused ? "Resume all" : "Pause all"}</button>
          )}
        </div>
      </div>
    </section>
  );
}
