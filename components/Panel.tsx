import { motion, type MotionStyle } from "framer-motion";
import type { PointerEvent } from "react";
import AppBody from "@/components/AppBody";
import EmailBody from "@/components/EmailBody";
import HoldButton from "@/components/HoldButton";
import VideoBody from "@/components/VideoBody";
import { framePath } from "@/lib/frame";
import type { Draft, PanelData } from "@/lib/panels";

const site = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/** `email` is the connected account, if there is one. */
export type Gmail = { configured: boolean; email: string | null };

type Props = {
  panel: PanelData;
  layer: number;
  grabbed: boolean;
  paused: boolean;
  onGrab: (e: PointerEvent) => void;
  onDrag: (e: PointerEvent) => void;
  onRelease: () => void;
  onClose: () => void;
  onStatus: (status: string, failed?: boolean, title?: string) => void;
  gmail: Gmail;
  onEdit: (key: number, change: Partial<Draft>) => void;
  onConfirm: (confirming: boolean) => void;
  onSend: () => void;
  /** Null while the camera is off, because there is no body to be behind. */
  onDepth: (() => void) | null;
  onAsk: (text: string) => void;
  onOpenApp: () => void;
};

export default function Panel(props: Props) {
  const { panel, layer, grabbed, paused } = props;
  const outline = framePath(panel.size, panel.tab);
  const unsent = panel.drafts.filter((d) => d.state !== "sent").length;
  const away = panel.side === "left" ? -120 : 120;
  return (
    <motion.article
      className="panel"
      data-panel={panel.id}
      data-kind={panel.kind}
      data-grabbed={grabbed}
      data-merged={panel.merged > 0}
      data-state={panel.state}
      data-behind={panel.behind}
      data-docked={!!panel.dock || (!!panel.web && !panel.notice)}
      data-paused={paused && panel.state === "working"}
      aria-label={panel.title}
      style={
        {
          left: panel.x,
          top: panel.y,
          zIndex: layer,
          width: panel.size.width,
          height: panel.size.height,
          "--agent": panel.colour,
          "--tab": `${panel.tab}px`,
        } as MotionStyle
      }
      initial={{ opacity: 0, scale: 0.7, x: away }}
      animate={{ opacity: 1, scale: grabbed ? 1.03 : 1, x: 0 }}
      exit={{ opacity: 0, scale: 0.7, x: away }}
      transition={{ type: "spring", stiffness: 260, damping: 26 }}
    >
      <div className="panel-glass" style={{ clipPath: `path("${outline}")` }}>
        <header
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            props.onGrab(e);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) props.onDrag(e);
          }}
          onLostPointerCapture={props.onRelease}
        >
          <h2>{panel.title}</h2>
        </header>
        <p className="prompt">{panel.prompt}</p>
        <p className="status" role="status">
          {paused && panel.state === "working" ? "Paused" : panel.status}
        </p>
        <div className="panel-body" tabIndex={0} role="region" aria-label={`${panel.title} results`}>
          {panel.kind === "app" && <AppBody key={panel.notice} panel={panel} onAsk={props.onAsk} />}
          {panel.kind === "video" && <VideoBody panel={panel} paused={paused} onStatus={props.onStatus} />}
          {panel.text && <p className="text">{panel.text}</p>}
          {panel.answer && !panel.confirming && <p className="answer">{panel.answer}</p>}
          {panel.kind === "email" && <EmailBody panel={panel} onEdit={props.onEdit} />}
          {panel.items.length > 0 && <ul>
            {panel.items.map((item) => (
              <motion.li
                key={item.url + item.title}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
              >
                <strong>{item.title}</strong>
                <span>{item.detail}</span>
                <a href={item.url} target="_blank" rel="noopener noreferrer">
                  {site(item.url)}
                </a>
              </motion.li>
            ))}
          </ul>}
        </div>
        <footer>
          {panel.confirming ? (
            <>
              <HoldButton onDone={props.onSend}>
                Hold to send {unsent === 1 ? "1 email" : `${unsent} emails`}
              </HoldButton>
              <button onClick={() => props.onConfirm(false)}>Back</button>
            </>
          ) : (
            <>
              {panel.kind === "email" && panel.state === "done" && unsent > 0 &&
                (props.gmail.email ? (
                  <button className="main" onClick={() => props.onConfirm(true)}>
                    Review and send
                  </button>
                ) : (
                  props.gmail.configured && (
                    <a className="main" href="/api/google/start" target="_blank">
                      Connect Gmail
                    </a>
                  )
                ))}
              {panel.kind === "app" && !panel.dock && (
                <button className={panel.web && panel.notice ? "main" : undefined} onClick={props.onOpenApp}>
                  {panel.web && !panel.notice ? "Show window" : "Open app"}
                </button>
              )}
              <button onClick={props.onClose}>{panel.state === "working" && !panel.dock ? "Stop" : "Close"}</button>
              {props.onDepth && (
                <button onClick={props.onDepth}>{panel.behind ? "In front" : "Behind me"}</button>
              )}
            </>
          )}
        </footer>
      </div>
      {/* The outline is the status: a light runs round it while the agent works, and fills it when done. */}
      <svg className="panel-frame" viewBox={`0 0 ${panel.size.width} ${panel.size.height}`} aria-hidden>
        <path d={outline} />
        <path d={outline} className="runner" pathLength={100} />
      </svg>
    </motion.article>
  );
}
