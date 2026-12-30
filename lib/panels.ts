import { motionValue } from "framer-motion";
import type { Video } from "@/app/api/youtube/route";
import type { Item } from "./agentEvents";
import { tabLeft } from "./frame";

export type Kind = "research" | "email" | "claude" | "video" | "app";
export type Draft = {
  key: number;
  name: string;
  to: string;
  subject: string;
  body: string;
  /** Gmail's draft, once saved there. */
  id?: string;
  state: "ready" | "sent" | "failed";
  problem?: string;
};

export const KINDS = {
  research: { title: "Research", colour: "#5fe3bd", size: { width: 350, height: 430 } },
  email: { title: "Email", colour: "#7cc7ff", size: { width: 390, height: 460 } },
  claude: { title: "Claude", colour: "#f0a080", size: { width: 390, height: 430 } },
  /** One of the apps at the sides. Its title and colour come from the app. */
  app: { title: "App", colour: "#d5dbe3", size: { width: 420, height: 330 } },
  // Big enough for the player size YouTube recommends.
  video: { title: "YouTube", colour: "#ff8a8a", size: { width: 512, height: 436 } },
};

/** An app panel with a real window over it. It is as tall as the screen allows. */
export const DOCK = { width: 540, min: 360, max: 640 };

/** One request to an agent. `count` counts every panel, `same` only those of this kind. */
export function createPanel(kind: Kind, count: number, same: number, prompt: string, side: "left" | "right") {
  const { title, colour, size } = KINDS[kind];
  return {
    id: `panel-${count}`,
    kind,
    title: same === 1 ? title : `${title} ${same}`,
    prompt,
    /** Its number among panels of this kind. */
    same,
    colour,
    size,
    side,
    tab: tabLeft(side, size),
    x: motionValue(0),
    y: motionValue(0),
    state: "working" as "working" | "done" | "failed",
    status: "Starting",
    items: [] as Item[],
    answer: "",
    text: "",
    drafts: [] as Draft[],
    /** Showing the list of recipients and the hold button. */
    confirming: false,
    /** How many merges made this panel. */
    merged: 0,
    videos: [] as Video[],
    /** Drawn behind your body instead of in front. */
    behind: false,
    /** For app panels: which app, a message, text to start with, and the name of the real window over it. */
    app: "",
    notice: "",
    typed: "",
    dock: "",
  };
}

export type PanelData = ReturnType<typeof createPanel>;
