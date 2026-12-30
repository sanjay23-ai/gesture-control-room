import { useState } from "react";
import type { PanelData } from "@/lib/panels";

type Props = { panel: PanelData; onAsk: (text: string) => void };

/** YouTube asks what to play. For every other app the real window lies exactly over this space. */
export default function AppBody({ panel, onAsk }: Props) {
  const [text, setText] = useState(panel.typed);
  if (panel.web && !panel.notice)
    return <p className="opening">{panel.app} is in its own window. If you can&apos;t see it, press “Show window”.</p>;
  if (panel.dock) return <p className="opening">Opening {panel.app}…</p>;
  return (
    <>
      {panel.notice && <p className="answer">{panel.notice}</p>}
      {panel.app === "YouTube" && (
        <form
          className="ask"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) onAsk(text.trim());
          }}
        >
          <label>
            Song or video, or paste a YouTube link
            <input value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <button>Play</button>
        </form>
      )}
    </>
  );
}
