"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from "react";
import { AnimatePresence, animate } from "framer-motion";
import Panel, { type Gmail } from "@/components/Panel";
import Rails from "@/components/Rails";
import VoiceDock from "@/components/VoiceDock";
import { choose, parse, type Command } from "@/lib/commands";
import { GestureState, anchor, type Pose } from "@/lib/gestures";
import { toStage, type Point, type Size } from "@/lib/hand";
import { OneEuro } from "@/lib/oneEuro";
import { KINDS, createPanel, type Draft, type Kind, type PanelData } from "@/lib/panels";
import { railApp } from "@/lib/apps";
import { Body } from "@/lib/body";
import { DepthGesture, handSize } from "@/lib/depth";
import { fitSize } from "@/lib/fit";
import { tabLeft } from "@/lib/frame";
import { youtubeId } from "@/lib/links";
import { placeNear, usualFace } from "@/lib/place";
import { playSound, setMuted } from "@/lib/sound";
import { Sparks } from "@/lib/sparks";
import { Tracker } from "@/lib/tracker";
import { isAddress } from "@/lib/address";
import { streamAgent, type AgentKind, type Item } from "@/lib/agentEvents";
import { MERGE_OVERLAP, mergeInto, mergeProblem, overlap } from "@/lib/merge";
import { players } from "@/lib/player";
import { SAMPLES } from "@/lib/samples";
import { THROW_SPEED, aimedAt, track as trackPath, velocity, type Sample } from "@/lib/throw";
import { HandSlots } from "@/lib/twoHands";
import { useVoice } from "@/lib/useVoice";
import { siteFor } from "@/lib/sites";
import { canDock, insideFrame, isLocal, popUp, webTarget } from "@/lib/web";

type Status = "idle" | "loading" | "live" | "error";

/** What can hold a panel: either hand (0 or 1) or the mouse. */
type Holder = number;
const MOUSE: Holder = 2;
type Drag = {
  panel: PanelData;
  dx: number;
  dy: number;
  /** Where the panel was picked up, so a thrown one can fly back. */
  home: Point;
  path: Sample[];
  /** Two hands were holding panels, so letting go is not a throw. */
  paired: boolean;
  depth: DepthGesture;
};
/** A fast hand blurs and is lost before it lets go. The mouse simply stops moving. */
const MAX_AGE_MS = { hand: 400, mouse: 80 };
/** Both palms going up together must not pause and then resume. */
const PALM_GAP_MS = 1500;

/** A pinch this close to the panel's edge still grabs it. */
const GRAB_MARGIN = 24;
/** Content moves this many pixels per pixel of finger movement. */
const SCROLL_GAIN = 2.5;
/** Words appear on screen about this long after you begin to speak. */
const SPEECH_DELAY_MS = 600;
/** How long the agent waits for an answer to "which one?". */
const ANSWER_MS = 12_000;

type Question = { ask: "close" | "open"; options: string[]; until: number };
/** Where to download the version that runs on your own computer. */
const FULL_VERSION = "https://github.com/sanjay23-ai/gesture-control-room#full-version";
/** Panels in front of you are layered above your cut-out, which sits at 500. */
const FRONT = 500;
const MAX_WORKING = 3;

type OpenReply = { opened?: string; blocked?: boolean; options?: string[]; missing?: boolean; error?: string };

type DockReply = { opened?: boolean; gone?: string[]; error?: string };
type VideoReply = { videos?: PanelData["videos"]; notConnected?: boolean; error?: string };
type MailReply = Partial<Gmail> & {
  results?: { id?: string; sent?: boolean; error?: string }[];
  notConnected?: boolean;
  error?: string;
};

async function post<Reply extends { error?: string }>(path: string, body: object): Promise<Reply | { error: string } & Reply> {
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return await response.json();
  } catch {
    return { error: "The app's server is not running" } as Reply & { error: string };
  }
}

const BLOCKED = "Your browser blocked the window. Choose “Always allow pop-ups” from the icon in the address bar, then try again";
const never = () => () => {};

const timeIn = (ms: number) => performance.now() + ms;
const isPast = (time: number) => performance.now() > time;

const list = (items: string[]) =>
  items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), Math.max(max, 0));

function describe(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError")
    return "Camera access is blocked. Allow it from the icon in the address bar, then try again.";
  if (name === "NotFoundError") return "No camera found. Plug one in, then try again.";
  if (name === "NotReadableError")
    return "The camera is in use by another app. Close that app, then try again.";
  console.error(error);
  return "Hand tracking could not start. The browser console has the details.";
}

export default function ControlRoom() {
  const stageRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const handSeen = useRef(false);
  const cursorRefs = useRef<(HTMLDivElement | null)[]>([]);
  const readoutRef = useRef<HTMLParagraphElement>(null);
  const drags = useRef(new Map<Holder, Drag>());
  const scrolls = useRef(new Map<Holder, { body: Element; top: number; y: number | null; dock: string }>());
  /** The least the two held panels have overlapped. Pushing well past it merges them. */
  const leastOverlap = useRef(1);
  /** Shown in the readout, for tuning THROW_SPEED. */
  const dropSpeed = useRef(0);
  const personRef = useRef<HTMLCanvasElement>(null);
  const sparksRef = useRef<HTMLCanvasElement>(null);
  const sparks = useRef<Sparks | null>(null);
  const body = useRef<Body | null>(null);

  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");
  const [panels, setPanels] = useState<PanelData[]>([]);
  const [order, setOrder] = useState<string[]>([]); // back to front
  const [grabbedIds, setGrabbedIds] = useState<string[]>([]);
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [reply, setReply] = useState("");
  const [options, setOptions] = useState<string[]>([]);
  const question = useRef<Question | null>(null);
  /** Which panel was pointed at, and when, newest last. */
  const pointing = useRef<{ at: number; id: string | null }[]>([{ at: 0, id: null }]);
  /** The panel under your finger when the current sentence began. */
  const spokenAt = useRef<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [showReadout, setShowReadout] = useState(false);
  const [gmail, setGmail] = useState<Gmail>({ configured: false, email: null });
  /** The hold button each hand is pinching. */
  const holding = useRef(new Map<Holder, HTMLElement>());
  const made = useRef(0); // panels created so far
  /** Panels including changes made since the last render, so two opened together don't land on each other. */
  const now = useRef<{ panels: PanelData[]; open: string[] }>({ panels: [], open: [] });
  const pausedNow = useRef(false);
  /** Pop-up windows that lie inside a frame, by panel. */
  const windows = useRef(new Map<string, Window>());
  /** Lets a panel cancel its own request. */
  const requests = useRef(new Map<string, AbortController>());

  const element = (panel: PanelData) =>
    stageRef.current!.querySelector<HTMLElement>(`[data-panel="${panel.id}"]`)!;

  function moveTo(panel: PanelData, x: number, y: number) {
    const stage = stageRef.current!;
    panel.x.set(clamp(x, stage.clientWidth - panel.size.width));
    panel.y.set(clamp(y, stage.clientHeight - panel.size.height));
  }

  /** Frontmost panel at a point. An exact hit beats a near miss. */
  function panelAt(p: Point): PanelData | undefined {
    const front = panels.filter((p) => openIds.includes(p.id)).sort((a, b) => order.indexOf(b.id) - order.indexOf(a.id));
    const hit = (margin: number) =>
      front.find((panel) => {
        const x = p.x - panel.x.get();
        const y = p.y - panel.y.get();
        return (
          x > -margin &&
          x < panel.size.width + margin &&
          y > -margin &&
          y < panel.size.height + margin
        );
      });
    return hit(0) ?? hit(GRAB_MARGIN);
  }

  // Hand and mouse share these, in stage pixels.
  const within = (el: HTMLElement, p: Point, margin: number) => {
    const box = el.getBoundingClientRect();
    return p.x > box.left - margin && p.x < box.right + margin && p.y > box.top - margin && p.y < box.bottom + margin;
  };
  function letGo(who: Holder) {
    holding.current.get(who)?.dispatchEvent(new Event("holdend"));
    holding.current.delete(who);
  }
  function appAt(p: Point): HTMLElement | undefined {
    return [...stageRef.current!.querySelectorAll<HTMLElement>("[data-app]")].find((el) => within(el, p, 10));
  }
  /** What a pinch does: pick up a panel, or open the app under your fingers. */
  function pinch(who: Holder, p: Point): boolean {
    // Buttons at the foot of the front panel. A hold button starts filling; others are clicked.
    const target = panelAt(p);
    const button =
      target &&
      [...element(target).querySelectorAll<HTMLElement>("footer button")].find((el) => within(el, p, 4));
    if (button) {
      if ("hold" in button.dataset) {
        holding.current.set(who, button);
        button.dispatchEvent(new Event("holdstart"));
      } else button.click();
      return true;
    }
    if (grab(who, p)) return true;
    const name = appAt(p)?.dataset.app;
    if (name) void openNames([name]);
    return !!name;
  }

  function grab(who: Holder, p: Point, panel = panelAt(p)): boolean {
    if (!panel) return false;
    const others = [...drags.current.values()];
    if (others.some((d) => d.panel.id === panel.id)) return true; // the other hand has it
    if (panel.web && !panel.notice) {
      setReply(`On the website, ${panel.app} stays where it is. The full version lets you carry it.`);
      return true;
    }
    panel.x.stop(); // it may still be flying back from a throw
    panel.y.stop();
    const home = { x: panel.x.get(), y: panel.y.get() };
    others.forEach((d) => (d.paired = true));
    drags.current.set(who, { panel, dx: p.x - home.x, dy: p.y - home.y, home, path: [], paired: others.length > 0, depth: new DepthGesture() });
    leastOverlap.current = 1;
    playSound("grab");
    showGrabbed();
    setOrder((ids) => [...ids.filter((id) => id !== panel.id), panel.id]);
    return true;
  }
  const showGrabbed = () => setGrabbedIds([...drags.current.values()].map((d) => d.panel.id));

  /** `size` is how big the hand looks, which tells how far away it is. */
  function move(who: Holder, p: Point, size?: number) {
    const button = holding.current.get(who);
    if (button && !within(button, p, 30)) letGo(who);
    const d = drags.current.get(who);
    if (!d) return;
    trackPath(d.path, { ...p, at: timeIn(0) });
    moveTo(d.panel, p.x - d.dx, p.y - d.dy);
    const depth = size && d.depth.update(size, timeIn(0));
    if (depth) setBehind(d.panel.id, depth === "behind");
    const [one, two] = [...drags.current.values()].map((held) => held.panel);
    if (!two) return;
    const covered = overlap(boxOf(one), boxOf(two));
    leastOverlap.current = Math.min(leastOverlap.current, covered);
    if (covered - leastOverlap.current >= MERGE_OVERLAP) merge(one.id, two.id);
  }
  const boxOf = (panel: PanelData) => ({ x: panel.x.get(), y: panel.y.get(), ...panel.size });

  function release(who: Holder) {
    letGo(who);
    scrolls.current.delete(who);
    const d = drags.current.get(who);
    if (!d) return;
    drags.current.delete(who);
    showGrabbed();
    const v = velocity(d.path, timeIn(0), who === MOUSE ? MAX_AGE_MS.mouse : MAX_AGE_MS.hand);
    dropSpeed.current = Math.hypot(v.x, v.y) / stageRef.current!.clientWidth;
    if (!d.paired && dropSpeed.current >= THROW_SPEED) throwPanel(d, v);
    else playSound("drop");
  }
  function setBehind(id: string, behind: boolean) {
    if (panels.find((p) => p.id === id)?.dock || panels.find((p) => p.id === id)?.web) return; // a real window can't go behind your picture
    update(id, () => ({ behind }));
    playSound(behind ? "behind" : "front");
  }

  /** Let go of these panels without throwing them. */
  function drop(ids: string[]) {
    for (const [who, d] of drags.current) if (ids.includes(d.panel.id)) drags.current.delete(who);
    showGrabbed();
  }

  /** A thrown list goes to the agent it was aimed at, or to the Email agent. */
  function throwPanel({ panel: { id }, home }: Drag, v: Point) {
    const panel = panels.find((p) => p.id === id);
    if (!panel || panel.kind !== "research") return; // other panels just stay where they land
    const { x, y, width, height } = boxOf(panel);
    const middle = { x: x + width / 2, y: y + height / 2 };
    playSound("throw");
    sparks.current?.burst(middle, [panel.colour, "#ffffff"], 50, v);
    // The list flies on a little, then returns, because the agent gets a copy.
    const stage = stageRef.current!;
    const flight = { duration: 0.7, times: [0, 0.35, 1], ease: "easeOut" as const };
    animate(panel.x, [x, clamp(x + v.x * 0.12, stage.clientWidth - width), home.x], flight);
    animate(panel.y, [y, clamp(y + v.y * 0.12, stage.clientHeight - height), home.y], flight);

    if (paused) return answer("Everything is paused. Resume first.");
    if (panel.state === "working") return answer("That list isn't finished yet. Throw it when it's done.");
    if (!panel.items.length) return answer("There is nothing on that list to throw.");
    const agents = panels
      .filter((p) => openIds.includes(p.id) && (p.kind === "email" || p.kind === "claude"))
      .map((p) => ({ kind: p.kind, x: p.x.get() + p.size.width / 2, y: p.y.get() + p.size.height / 2 }));
    const items = panel.items.slice(0, 10);
    if (aimedAt(middle, v, agents)?.kind === "claude")
      return void startAgent("claude", `Summarise this list and say what stands out: ${panel.prompt}`, items);
    void startAgent("email", `Write a short, friendly first email to each entry on this list: ${panel.prompt}`, items);
  }

  /** Two hands pushed these panels together. */
  function merge(oneId: string, twoId: string) {
    drop([oneId, twoId]);
    const pair = [oneId, twoId].map((id) => panels.find((p) => p.id === id));
    // A list keeps its look when text joins it; otherwise the lower number stays.
    const [a, b] = (pair as PanelData[]).sort(
      (p, q) => Number(q.kind === "research") - Number(p.kind === "research") || p.same - q.same,
    );
    if (!a || !b) return;
    const problem = mergeProblem(a, b);
    if (problem) return answer(problem);
    const joined = mergeInto(a, b);
    moveTo(a, (a.x.get() + b.x.get()) / 2, (a.y.get() + b.y.get()) / 2);
    setPanels((all) => all.filter((p) => p.id !== b.id).map((p) => (p.id === a.id ? { ...p, ...joined } : p)));
    setOpenIds((open) => open.filter((id) => id !== b.id));
    openPanel(a.id);
    playSound("merge");
    const box = boxOf(a);
    sparks.current?.burst({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, [a.colour, b.colour, "#ffb35c", "#ffffff"], 140);
    answer(joined.items!.length ? `Merged into one list of ${joined.items!.length}.` : "Merged.");
  }

  function practise() {
    for (const { prompt, items } of SAMPLES) {
      const panel = addPanel("research", prompt);
      update(panel.id, () => ({ items, state: "done", status: `Sample, ${items.length} made-up companies` }));
    }
    answer("Here are two sample lists. Throw one, or push them together with both hands.");
  }

  function startScroll(who: Holder, p: Point): boolean {
    const panel = panelAt(p);
    const body = panel && element(panel).querySelector(".panel-body");
    if (body) scrolls.current.set(who, { body, top: body.scrollTop, y: null, dock: panel.dock });
    else scrolls.current.delete(who);
    return !!body;
  }
  /** Pass null when the fingers can't be trusted; scrolling picks up from the next real position. */
  function moveScroll(who: Holder, y: number | null) {
    const s = scrolls.current.get(who);
    if (!s) return;
    const from = s.y;
    s.y = y;
    if (y === null || from === null) return;
    if (s.dock) {
      // A real window takes turns of the mouse wheel instead. Send whole steps, not every tiny move.
      s.top += (y - from) * SCROLL_GAIN;
      if (Math.abs(s.top) < 30) return;
      void post("/api/dock", { action: "scroll", id: s.dock, amount: s.top });
      s.top = 0;
      return;
    }
    // Like a touchscreen: fingers up moves the content up.
    s.top = clamp(s.top + (from - y) * SCROLL_GAIN, s.body.scrollHeight - s.body.clientHeight);
    s.body.scrollTop = s.top;
  }

  function pauseAll(on: boolean) {
    setPaused(on);
    playSound(on ? "pause" : "resume");
    setReply(on ? "Everything is paused. Say “resume”, or press Resume all." : "Carrying on.");
  }
  const togglePause = () => pauseAll(!paused);

  /** Remember what is being pointed at, and mark it. */
  function point(p: Point | null) {
    const id = (p && panelAt(p)?.id) ?? null;
    const app = p && !id ? appAt(p) : undefined;
    stageRef.current!.querySelectorAll<HTMLElement>("[data-app]").forEach((el) => {
      el.dataset.pointed = String(el === app);
    });
    const log = pointing.current;
    if (log.at(-1)!.id === id) return;
    log.push({ at: timeIn(0), id });
    if (log.length > 50) log.shift();
    stageRef.current!.querySelectorAll<HTMLElement>(".panel").forEach((el) => {
      el.dataset.pointed = String(el.dataset.panel === id);
    });
  }

  /** Returns what the person still has to do, if anything. */
  function closePanels(ids: string[]): string {
    let left = "";
    drop(ids);
    now.current.open = now.current.open.filter((id) => !ids.includes(id));
    if (ids.length) playSound("close");
    ids.forEach((id) => requests.current.get(id)?.abort());
    setOpenIds((open) => open.filter((id) => !ids.includes(id)));
    // App panels hold no work of their own, so they go completely, with their windows.
    const apps = now.current.panels.filter((p) => ids.includes(p.id) && p.kind === "app");
    const docks = apps.map((p) => p.dock).filter(Boolean);
    if (docks.length) void post("/api/dock", { action: "close", ids: docks });
    for (const { id, web, notice, app } of apps) {
      const shown = windows.current.get(id);
      windows.current.delete(id);
      // Some sites cut the tie to the page that opened them. Then only the person can close them.
      if (web && !notice && shown?.closed) left += ` Close the ${app} window with its own ✕.`;
      shown?.close();
    }
    if (apps.length) removePanels(apps.map((p) => p.id));
    if (left) setReply(left.trim());
    return left;
  }
  function openPanel(id: string) {
    if (!now.current.open.includes(id)) now.current.open = [...now.current.open, id];
    setOpenIds((open) => (open.includes(id) ? open : [...open, id]));
    setOrder((ids) => [...ids.filter((other) => other !== id), id]);
  }

  const update = (id: string, change: (p: PanelData) => Partial<PanelData>) =>
    setPanels((all) => all.map((p) => (p.id === id ? { ...p, ...change(p) } : p)));

  /** The best free place beside your face. */
  function nearFace(size: Size, others: ReturnType<typeof boxOf>[]) {
    const { clientWidth: width, clientHeight: height } = stageRef.current!;
    const face = body.current?.face ?? usualFace({ width, height });
    const spot = placeNear(face, size, { width, height }, others);
    const side = spot.x + size.width / 2 < face.x + face.width / 2 ? ("left" as const) : ("right" as const);
    return { spot, side };
  }

  /** Open an app, folder or website. Without Windows on this computer, only websites, each in a frame beside your face. */
  async function openOnComputer(body: { name?: string; site?: string; query?: string }): Promise<OpenReply> {
    if (canDock()) return post<OpenReply>("/api/open", body);
    const target = webTarget(body);
    if (!target) return { missing: true };
    const site = body.site && body.query ? railApp(body.site)?.name ?? "Google" : target.name;
    // YouTube's own panel plays videos, so its website gets a plain window.
    const shown = site === "YouTube" ? popUp(target.launch, besideFace(site)) : showWeb(site, target.launch);
    return shown ? { opened: target.name } : { blocked: true, error: BLOCKED };
  }

  /**
   * The public website can't put another site inside a panel, or move its window later. So the panel is a
   * frame that stays still, and the site's window lies inside it. False when the browser blocked the window.
   */
  function showWeb(name: string, url: string): boolean {
    const old = now.current.panels.find((p) => p.web && p.app === name);
    if (old) closePanels([old.id]);
    closePanels(now.current.panels.filter((p) => p.web).slice(0, -1).map((p) => p.id)); // one on each side of you
    const size = fitSize("window", stageSize());
    const panel = addPanel("app", name, size);
    const looks = { app: name, title: name, web: url, state: "done" as const, status: "" };
    now.current.panels = now.current.panels.map((p) => (p.id === panel.id ? { ...p, ...looks } : p));
    update(panel.id, () => looks);
    return openWindow({ ...panel, ...looks });
  }
  /** Must run straight after a click, or the browser may block it. */
  function openWindow(panel: PanelData): boolean {
    const old = windows.current.get(panel.id);
    if (old && !old.closed) {
      old.focus();
      return true;
    }
    const opened = popUp(panel.web, { ...besideFace(panel.app), ...insideFrame(boxOf(panel)) });
    if (opened) windows.current.set(panel.id, opened);
    const notice = opened ? "" : `Your browser blocked ${panel.app}. Press “Open app” with the mouse, and allow pop-ups for this page.`;
    now.current.panels = now.current.panels.map((p) => (p.id === panel.id ? { ...p, notice } : p));
    update(panel.id, () => ({ notice }));
    return !!opened;
  }
  const stageSize = () => ({ width: stageRef.current!.clientWidth, height: stageRef.current!.clientHeight });
  /** Where a pop-up window goes, flying out of its app's icon. */
  function besideFace(name: string) {
    const size = fitSize("window", stageSize());
    const icon = stageRef.current!.querySelector(`[data-app="${CSS.escape(name)}"]`)?.getBoundingClientRect();
    const { width, height } = stageSize();
    return {
      ...nearFace(size, panels.filter((p) => openIds.includes(p.id)).map(boxOf)).spot,
      ...size,
      from: icon ? { x: icon.x + icon.width / 2, y: icon.y + icon.height / 2 } : { x: width / 2, y: height },
      name,
      colour: railApp(name)?.colour ?? "#39424d",
      known: !!railApp(name),
    };
  }

  /** Bring every open panel back beside your face. */
  function gather() {
    const all = panels.filter((p) => openIds.includes(p.id));
    if (!all.length) return answer("No panels are open.");
    const open = all.filter((p) => !p.web);
    const placed = all.filter((p) => p.web).map(boxOf);
    for (const panel of open) {
      const { spot } = nearFace(panel.size, placed);
      placed.push({ ...spot, ...panel.size });
      const glide = { type: "spring" as const, stiffness: 200, damping: 26 };
      animate(panel.x, spot.x, glide);
      animate(panel.y, spot.y, glide);
    }
    playSound("open");
    answer("Here they are.");
  }

  /** Take these panels away for good. Closing only hides a panel, so its work can be seen again. */
  function removePanels(ids: string[]) {
    now.current = {
      panels: now.current.panels.filter((p) => !ids.includes(p.id)),
      open: now.current.open.filter((id) => !ids.includes(id)),
    };
    setOpenIds((open) => open.filter((id) => !ids.includes(id)));
    setPanels((all) => all.filter((p) => !ids.includes(p.id)));
  }

  /**
   * Show one of the side apps in a panel beside your face. YouTube plays inside the page. The others
   * refuse to be put inside a page, so the server opens their real window and keeps it over the panel.
   */
  function showApp(app: NonNullable<ReturnType<typeof railApp>>, { notice = "", typed = "", ask = "" } = {}) {
    let old = now.current.panels.find((p) => p.kind === "app" && p.app === app.name);
    // A new request for Claude, or an app that failed to open, starts afresh.
    if (old && (ask || old.state === "failed")) {
      closePanels([old.id]);
      old = undefined;
    }
    if (old) {
      openPanel(old.id);
      return update(old.id, () => ({ notice, typed }));
    }
    const live = app.name !== "YouTube" && canDock();
    // Real windows cover whatever is under them, so only one fits on each side of you.
    if (live) closePanels(now.current.panels.filter((p) => p.dock).slice(0, -1).map((p) => p.id));
    const size = live
      ? fitSize("window", stageSize())
      : fitSize("panel", stageSize(), KINDS.app.size);
    const panel = addPanel("app", app.name, size);
    const dock = live ? `${panel.id}-${crypto.randomUUID().slice(0, 8)}` : "";
    const looks = {
      app: app.name, title: app.name, notice, typed, size, dock, tab: tabLeft(panel.side, size),
      state: live ? ("working" as const) : ("done" as const), status: "",
    };
    // A second app opened in the same breath must see this one.
    now.current.panels = now.current.panels.map((p) => (p.id === panel.id ? { ...p, ...looks } : p));
    update(panel.id, () => looks);
    if (live) void openDock(panel.id, dock, app.name, ask);
  }

  async function openDock(id: string, dock: string, app: string, ask: string) {
    const { error } = await post<DockReply>("/api/dock", { action: "open", id: dock, app, ask, title: document.title });
    if (!error) return update(id, () => ({ state: "done" }));
    if (!now.current.panels.some((p) => p.id === id)) return; // closed while it was opening
    update(id, () => ({ dock: "", state: "failed", notice: `${error}. Press “Open app” to open it on its own.` }));
    latest.current.answer(`${error}.`);
  }

  /** What was typed into an app panel. */
  function askApp(panel: PanelData, text: string) {
    closePanels([panel.id]);
    const id = youtubeId(text);
    if (id) return showVideos([{ id, title: "", channel: "" }]);
    return play(text);
  }

  /** Put a new, empty panel on the screen. */
  function addPanel(kind: Kind, prompt: string, size = fitSize(kind === "video" ? "video" : "panel", stageSize(), KINDS[kind].size)): PanelData {
    setPaused(false); // a new request means carry on
    pausedNow.current = false;
    const count = ++made.current;
    // The lowest free number, because merging removes panels.
    let same = 1;
    while (now.current.panels.some((p) => p.kind === kind && p.same === same)) same++;
    const others = now.current.panels.filter((p) => now.current.open.includes(p.id)).map(boxOf);
    const { spot, side } = nearFace(size, others);
    const panel = createPanel(kind, count, same, prompt[0].toUpperCase() + prompt.slice(1), side, size);
    panel.x.set(spot.x);
    panel.y.set(spot.y);
    playSound("open");
    now.current.panels = [...now.current.panels, panel];
    setPanels((all) => [...all, panel]);
    openPanel(panel.id);
    return panel;
  }

  /** Give a request to an agent and show its work in a new panel. */
  async function startAgent(kind: AgentKind, topic: string, items: Item[] = []) {
    if (!isLocal()) return handToClaudeApp(topic, items, "");
    if (requests.current.size >= MAX_WORKING)
      return answer("Three agents are already working. Stop one first.");
    const panel = addPanel(kind, topic);
    answer("On it.");
    const request = new AbortController();
    requests.current.set(panel.id, request);
    const drafts: Draft[] = [];
    let found = 0;
    let handOver = "";

    await streamAgent({ kind, topic, items }, request.signal, () => pausedNow.current, (event) => {
      switch (event.type) {
        case "status":
          return update(panel.id, () => ({ status: event.text }));
        case "item":
          found++;
          return update(panel.id, (p) => ({ items: [...p.items, event.item], status: `${found} found so far` }));
        case "draft":
          drafts.push({ key: drafts.length, to: "", state: "ready", ...event.draft });
          return update(panel.id, () => ({ drafts: [...drafts], status: `${drafts.length} written so far` }));
        case "text":
          return update(panel.id, (p) => ({ text: p.text + event.text, status: "Writing" }));
        case "done": {
          playSound("done");
          const left = event.dropped ? `, ${event.dropped} left out without a source` : "";
          const searched = `${event.searches} ${event.searches === 1 ? "search" : "searches"}`;
          update(panel.id, () => ({
            state: "done",
            answer: event.answer,
            status:
              kind === "research"
                ? `${found} found in ${searched}${left}`
                : kind === "email"
                  ? `${drafts.length} ${drafts.length === 1 ? "draft" : "drafts"}, nothing sent`
                  : "Done",
          }));
          return latest.current.answer(event.answer || (kind === "claude" ? "Done." : `I found ${found}.`));
        }
        case "error":
          if (event.notConnected) return void (handOver = event.text);
          update(panel.id, () => ({ state: "failed", status: event.text }));
          return latest.current.answer(event.text);
      }
    });
    requests.current.delete(panel.id);
    if (request.signal.aborted) return update(panel.id, () => ({ state: "failed", status: "Stopped" }));
    if (handOver) {
      removePanels([panel.id]);
      return handToClaudeApp(topic, items, handOver);
    }
    if (drafts.length) await saveDrafts(panel.id, drafts);
  }

  /** Without an API key, claude.ai can still do the work under the person's own account. */
  function handToClaudeApp(topic: string, items: Item[], why: string) {
    const facts = items.map((item) => `- ${item.title}: ${item.detail}`).join("\n");
    const ask = facts ? `${topic}\n\n${facts}` : topic;
    if (canDock()) latest.current.showApp(railApp("claude")!, { ask });
    else if (!latest.current.showWeb("Claude", siteFor("Claude", ask)!)) return latest.current.answer(`${BLOCKED}.`);
    latest.current.answer(`${why} I'm typing it into your own Claude. Press Enter there.`.trim());
  }

  async function checkGmail(): Promise<Gmail> {
    if (!isLocal()) return { configured: false, email: null };
    const { configured = false, email = null } = await post<MailReply>("/api/mail", { action: "status" });
    setGmail({ configured, email });
    return { configured, email };
  }

  /** Put new drafts in Gmail, addressed to yourself until you type someone else's address. */
  async function saveDrafts(panelId: string, drafts: Draft[]) {
    const { email } = await checkGmail();
    if (!email) return;
    const mails = drafts.map(({ subject, body }) => ({ to: email, subject, body }));
    const { results } = await post<MailReply>("/api/mail", { action: "save", mails });
    update(panelId, (p) => ({
      drafts: p.drafts.map((d, i) => ({ ...d, to: d.to || email, id: results?.[i]?.id })),
      status: results?.every((r) => r.id)
        ? `${drafts.length} saved to Gmail drafts, nothing sent`
        : "Gmail did not save every draft",
    }));
  }

  /** Step one of sending: show who gets what. Step two is holding the button. */
  async function confirmSend(panel: PanelData | undefined) {
    if (!panel) return answer("There are no emails to send.");
    const unsent = panel.drafts.filter((d) => d.state !== "sent");
    if (panel.state === "working") return answer("The emails aren't finished yet.");
    if (!unsent.length) return answer("There is nothing left to send.");
    const { configured, email } = await checkGmail();
    if (!email)
      return answer(configured ? "Connect Gmail first, using the button on the panel." : "Gmail isn't set up yet.");
    const bad = unsent.filter((d) => !isAddress(d.to)).length;
    if (bad) return answer(bad === 1 ? "One email needs an address." : `${bad} emails need an address.`);
    // Drafts written before Gmail was connected are saved there now.
    if (unsent.some((d) => !d.id)) {
      const fresh = unsent.filter((d) => !d.id);
      const { results } = await post<MailReply>("/api/mail", { action: "save", mails: fresh });
      if (!results?.every((r) => r.id)) return answer("Gmail could not save the drafts.");
      update(panel.id, (p) => ({
        drafts: p.drafts.map((d) => {
          const i = fresh.findIndex((f) => f.key === d.key);
          return i < 0 ? d : { ...d, id: results[i].id };
        }),
      }));
    }
    openPanel(panel.id);
    update(panel.id, () => ({ confirming: true }));
    answer(`${unsent.length === 1 ? "One email" : `${unsent.length} emails`} ready. Check the list, then pinch and hold to send.`);
  }

  async function sendEmails(panel: PanelData) {
    if (paused) return answer("Everything is paused. Resume first.");
    const unsent = panel.drafts.filter((d) => d.state !== "sent");
    update(panel.id, () => ({ confirming: false, state: "working", status: "Sending" }));
    const mails = unsent.map(({ id, to, subject, body }) => ({ id, to, subject, body }));
    const reply = await post<MailReply>("/api/mail", { action: "send", mails });
    const problem = reply.notConnected ? "Gmail sign-in has expired" : (reply.error ?? "no answer");
    const sent = reply.results?.filter((r) => r.sent).length ?? 0;
    const failed = unsent.length - sent;
    const summary = failed ? `${sent} sent, ${failed} not sent. Check your Gmail Sent folder.` : `${sent} sent`;
    update(panel.id, (p) => ({
      state: "done",
      status: summary,
      drafts: p.drafts.map((d) => {
        const i = unsent.findIndex((u) => u.key === d.key);
        if (i < 0) return d;
        const result = reply.results?.[i];
        return result?.sent ? { ...d, state: "sent" } : { ...d, state: "failed", problem: result?.error ?? problem };
      }),
    }));
    if (reply.notConnected) void checkGmail();
    latest.current.answer(`${summary}.`.replace("..", "."));
  }

  async function play(query: string) {
    const reply = await post<VideoReply>("/api/youtube", { query });
    if (reply.notConnected) {
      const why = reply.error ?? (isLocal() ? "There is no YouTube key yet" : "This website has no YouTube search");
      showApp(railApp("youtube")!, { typed: query, notice: `${why}, so I can't search from here. Press “Open app” to see results for “${query}”, copy a video's link and paste it below.` });
      return answer(`${why}. You can paste a video link instead.`);
    }
    if (!reply.videos) return answer(`${reply.error}.`);
    if (!reply.videos.length) return answer(`YouTube has nothing for ${query}.`);
    showVideos(reply.videos);
  }

  function showVideos(videos: PanelData["videos"]) {
    closePanels(panels.filter((p) => p.kind === "video").map((p) => p.id)); // one song at a time
    const panel = addPanel("video", videos[0].title || "YouTube video");
    update(panel.id, () => ({ videos, state: "working", status: "Loading" }));
    setReply("Finding one that plays here."); // shown, not spoken, so it doesn't talk over the song
  }

  function controlMedia(action: Extract<Command, { do: "media" }>["action"]) {
    const player = [...players.values()].at(-1);
    if (!player) return answer("Nothing is playing.");
    if (action === "pause") player.pauseVideo();
    if (action === "resume") player.playVideo();
    if (action === "next") player.nextVideo();
    if (action === "louder") player.setVolume(Math.min(player.getVolume() + 20, 100));
    if (action === "quieter") player.setVolume(Math.max(player.getVolume() - 20, 5));
    if (action === "stop") closePanels(panels.filter((p) => p.kind === "video").map((p) => p.id));
    setReply({ pause: "Music paused.", resume: "Playing.", next: "Next one.", louder: "Louder.", quieter: "Quieter.", stop: "Stopped." }[action]);
  }

  /** The panel of this kind you point at, or else the one in front. */
  function pick(kind: Kind): PanelData | undefined {
    const open = panels.filter((p) => p.kind === kind && openIds.includes(p.id));
    return (
      open.find((p) => p.id === spokenAt.current) ??
      open.sort((a, b) => order.indexOf(b.id) - order.indexOf(a.id))[0]
    );
  }

  const voice = useVoice({
    onSpeechStart() {
      // Use where the finger was when you began, because the hand drifts while you talk.
      const began = timeIn(-SPEECH_DELAY_MS);
      const log = pointing.current;
      spokenAt.current = log.findLast((entry) => entry.at <= began)?.id ?? log.at(-1)!.id;
    },
    onSentence: (text) => void hear(text),
  });

  function answer(text: string) {
    setReply(text);
    voice.say(text);
  }
  // Research finishes long after it starts, so it must not speak through an old render.
  const latest = useRef({ answer, showApp, showWeb, closePanels });
  function ask(kind: Question["ask"], choices: string[], text: string) {
    question.current = { ask: kind, options: choices, until: timeIn(ANSWER_MS) };
    setOptions(choices);
    answer(text);
  }

  async function hear(text: string) {
    const q = question.current;
    question.current = null;
    setOptions([]);
    if (q && !isPast(q.until)) {
      const picked = choose(text, q.options);
      if (picked && q.ask === "close") return carryOut({ do: "close", what: picked });
      if (picked) return openNames([picked]);
    }
    const command = parse(text);
    // People talk near microphones, so show stray speech without answering it.
    if (command) await carryOut(command);
    else setReply(`Heard “${text.length > 60 ? `${text.slice(0, 60)}…` : text}”, which isn't a command. Try “play Shape of You” or “ask Claude to plan my week”.`);
  }

  async function carryOut(command: Command) {
    switch (command.do) {
      case "mute":
        voice.stop();
        return setReply("Microphone off.");
      case "pause":
        pauseAll(true);
        return answer("Everything is paused.");
      case "resume":
        pauseAll(false);
        return answer("Carrying on.");
      case "close": {
        const open = panels.filter((p) => openIds.includes(p.id));
        if (!open.length) return answer("No panels are open.");
        if (command.what === "all") {
          return answer(`Closed every panel.${closePanels(openIds)}`);
        }
        const wanted =
          command.what === "this"
            ? open.find((p) => p.id === spokenAt.current)
            : open.find((p) => p.title.toLowerCase() === command.what.toLowerCase());
        if (wanted) {
          return answer(`Closed ${wanted.title}.${closePanels([wanted.id])}`);
        }
        if (command.what === "this")
          return ask("close", open.map((p) => p.title), "Which one?");
        return answer(`I can only close panels, and no ${command.what} panel is open.`);
      }
      case "search": {
        const site = command.site.replace(/\W/g, "");
        const result = await openOnComputer({ site, query: command.query });
        if (result.opened) return answer(`Opening ${result.opened}.`);
        return answer(result.error ? `${result.error}.` : `I can't search ${command.site}.`);
      }
      case "research":
      case "claude":
        return startAgent(command.do, command.topic);
      case "email": {
        const items = command.list ? (pick("research")?.items ?? []) : [];
        if (command.list && !items.length) return answer("Find some companies first, then ask me to email them.");
        return startAgent("email", command.topic, items.slice(0, 10));
      }
      case "practice":
        return practise();
      case "gather":
        return gather();
      case "sound":
        setMuted(!command.on);
        return answer(command.on ? "Sounds on." : "Sounds off.");
      case "depth": {
        const open = panels.filter((p) => openIds.includes(p.id));
        const wanted =
          open.find((p) => p.id === spokenAt.current) ??
          open.sort((a, b) => order.indexOf(b.id) - order.indexOf(a.id))[0];
        if (!wanted) return answer("No panels are open.");
        if (wanted.dock || wanted.web) return answer(`${wanted.title} is a real window, so it always stays in front.`);
        if (status !== "live") return answer("Start the camera first, so I can see where you are.");
        setBehind(wanted.id, command.behind);
        return answer(command.behind ? "It's behind you." : "It's in front.");
      }
      case "send":
        return confirmSend(pick("email"));
      case "play":
        return play(command.query);
      case "media":
        return controlMedia(command.action);
      case "open":
        return openNames(command.names);
    }
  }

  async function openNames(names: string[]) {
    const opened: string[] = [];
    const missing: string[] = [];
    for (const name of names) {
      const app = railApp(name);
      const panel = panels.find((p) => p.title.toLowerCase() === name.toLowerCase());
      if (name === "all") {
        if (!panels.length) return answer("There are no panels yet.");
        panels.forEach((p) => openPanel(p.id));
        opened.push("every panel");
      } else if (app && !canDock() && app.name !== "YouTube") {
        const result = await openOnComputer({ name: app.name });
        if (result.blocked) return answer(`${BLOCKED}.`);
        opened.push(app.name);
      } else if (app) {
        showApp(app);
        opened.push(app.name);
      } else if (panel) {
        openPanel(panel.id);
        opened.push(panel.title);
      } else {
        const result = await openOnComputer({ name });
        if (result.opened) opened.push(result.opened);
        else if (result.options) return ask("open", result.options, "Which one do you mean?");
        else if (result.error) return answer(`${result.error}.`);
        else missing.push(name);
      }
    }
    answer(
      [
        opened.length && `Opening ${list(opened)}.`,
        missing.length && `I can't find ${list(missing)}${canDock() ? " on this computer" : ""}.`,
      ]
        .filter(Boolean)
        .join(" "),
    );
  }

  function startListening() {
    setReply("");
    voice.start();
    if (!canDock()) return;
    void post("/api/open", { warm: true });
    void post("/api/dock", { action: "warm" });
  }

  useEffect(() => {
    const made = new Sparks(sparksRef.current!);
    sparks.current = made;
    return () => made.stop();
  }, []);

  // Keep panels on the screen, and the right size for it, when the window changes.
  useEffect(() => {
    const keepInside = () => {
      const { clientWidth: width, clientHeight: height } = stageRef.current!;
      const sizeOf = (p: PanelData) =>
        fitSize(p.dock || p.web ? "window" : p.kind === "video" ? "video" : "panel", { width, height }, KINDS[p.kind].size);
      for (const panel of panels) {
        const size = sizeOf(panel);
        panel.x.set(clamp(panel.x.get(), width - size.width));
        panel.y.set(clamp(panel.y.get(), height - size.height));
      }
      setPanels((all) => all.map((p) => ({ ...p, size: sizeOf(p), tab: tabLeft(p.side, sizeOf(p)) })));
    };
    window.addEventListener("resize", keepInside);
    return () => window.removeEventListener("resize", keepInside);
  }, [panels]);

  // Coming back from Google's sign-in tab.
  useEffect(() => {
    const onFocus = () => void checkGmail();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "d" && !e.ctrlKey && !e.metaKey && !e.altKey) setShowReadout((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /** Where the panels behind you are. */
  const behindYou = () => panels.filter((p) => p.behind && openIds.includes(p.id)).map(boxOf);
  const actions = useRef({ pinch, move, release, startScroll, moveScroll, togglePause, point, behindYou });
  useEffect(() => {
    actions.current = { pinch, move, release, startScroll, moveScroll, togglePause, point, behindYou };
    latest.current = { answer, showApp, showWeb, closePanels };
    pausedNow.current = paused;
    now.current = { panels, open: openIds };
  });

  // Keep each real window exactly over its panel, wherever the panel goes.
  const docked = panels.filter((p) => p.dock && openIds.includes(p.id)).map((p) => `${p.id} ${p.dock}`).join();
  useEffect(() => {
    if (!docked) return;
    const pairs = docked.split(",").map((pair) => pair.split(" "));
    let frame = 0;
    let busy = false;
    let last = "";
    let sentAt = -Infinity;
    async function send(spots: object[]) {
      busy = true;
      const { gone = [] } = await post<DockReply>("/api/dock", { action: "place", spots });
      busy = false;
      const closed = pairs.filter(([, dock]) => gone.includes(dock)).map(([id]) => id);
      if (closed.length && frame) latest.current.closePanels(closed); // closed from inside the window
    }
    const follow = (now: number) => {
      frame = requestAnimationFrame(follow);
      if (busy) return;
      const spots = pairs.flatMap(([id, dock]) => {
        const box = stageRef.current!.querySelector(`[data-panel="${id}"] .panel-body`)?.getBoundingClientRect();
        if (!box) return [];
        const { innerWidth: w, innerHeight: h } = window;
        return [{ id: dock, x: box.x / w, y: box.y / h, width: box.width / w, height: box.height / h }];
      });
      const text = JSON.stringify(spots);
      if (!spots.length || (text === last && now - sentAt < 1500)) return;
      last = text;
      sentAt = now;
      void send(spots);
    };
    frame = requestAnimationFrame(follow);
    return () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };
  }, [docked]);

  // Leaving or reloading the page takes its windows along.
  useEffect(() => {
    const tell = (action: "close" | "hide") => {
      const docks = now.current.panels.map((p) => p.dock).filter(Boolean);
      const body = new Blob([JSON.stringify({ action, ids: docks })], { type: "application/json" });
      if (docks.length) navigator.sendBeacon("/api/dock", body);
    };
    const leave = () => tell("close");
    const look = () => document.hidden && tell("hide"); // another tab is in front
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", look);
    };
  }, []);

  const running = status === "loading" || status === "live";
  useEffect(() => {
    if (!running) return;
    let stopped = false;
    let frame = 0;
    let stream: MediaStream | undefined;
    let tracker: Tracker | undefined;

    const fail = (error: unknown) => {
      if (stopped) return;
      setMessage(describe(error));
      setStatus("error");
    };

    function track(hands: Tracker, video: HTMLVideoElement) {
      const slots = new HandSlots();
      const trackers = [0, 1].map((who) => ({
        who,
        gestures: new GestureState(),
        smoothX: new OneEuro(1.2, 0.01),
        smoothY: new OneEuro(1.2, 0.01),
        smoothScroll: new OneEuro(1.2, 0.01),
        lastPose: "none" as Pose,
      }));
      const count = { grabs: 0, scrolls: 0, palms: 0 };
      let lastVideoTime = -1;
      let palmAt = -Infinity;
      let hadHand = false;
      let frames = 0;
      let drawn = 0;
      let handMs = 0;
      let cutMs = 0;
      const you = new Body(personRef.current!);
      body.current = you;
      const stageSize = () => ({ width: stageRef.current!.clientWidth, height: stageRef.current!.clientHeight });
      let readoutAt = performance.now();

      /** Acts on one hand and returns where it is. */
      function follow(t: (typeof trackers)[number], hand: Point[] | null, size: Size, now: number): Point | null {
        const { who, gestures, smoothX, smoothY, smoothScroll } = t;
        const act = actions.current;
        if (gestures.update(hand, size, now) && now - palmAt > PALM_GAP_MS) {
          palmAt = now;
          act.togglePause();
          count.palms++;
        }
        const pose = gestures.pose;
        const changed = pose !== t.lastPose;
        if (changed && t.lastPose === "pinch") act.release(who);
        // Each pose points from a different part of the hand, so don't glide between them.
        if (changed || (!hand && pose === "none")) {
          smoothX.reset();
          smoothY.reset();
          smoothScroll.reset();
        }
        t.lastPose = pose;

        const cursor = cursorRefs.current[who]!;
        cursor.dataset.state = hand || pose === "pinch" ? pose : "hidden";
        cursor.style.setProperty("--hold", String(gestures.palmProgress));
        if (!hand) return null;
        const stage = stageRef.current!;
        const box = { width: stage.clientWidth, height: stage.clientHeight };
        const raw = toStage(anchor(hand, pose), size, box);
        const p = { x: smoothX.next(raw.x, now), y: smoothY.next(raw.y, now) };
        cursor.style.transform = `translate(${p.x}px, ${p.y}px)`;
        if (pose === "pinch") {
          if (changed && act.pinch(who, p)) count.grabs++;
          act.move(who, p, handSize(hand, size));
        } else if (pose === "scroll") {
          if (changed && act.startScroll(who, p)) count.scrolls++;
          // Knuckles, not fingertips: folding the fingers to stop must not scroll back.
          if (gestures.clear) act.moveScroll(who, smoothScroll.next(toStage(hand[9], size, box).y, now));
          else {
            act.moveScroll(who, null);
            smoothScroll.reset();
          }
        }
        return p;
      }

      const loop = () => {
        frame = requestAnimationFrame(loop);
        drawn++;
        if (video.currentTime === lastVideoTime) return;
        lastVideoTime = video.currentTime;
        const behind = actions.current.behindYou();
        you.paint(video, stageSize(), behind);
        hands.look(video, performance.now(), behind.length > 0);
      };

      hands.onFail = fail;
      hands.onSeen = (result) => {
        const now = result.at;
        handMs += result.handMs;
        cutMs += result.cutMs;
        frames++;

        const size = { width: video.videoWidth, height: video.videoHeight };
        const seen = slots.assign(result.landmarks, size, now);
        const points = trackers.map((t) => follow(t, seen[t.who], size, now));
        // "This" means whatever a pointing finger is on. Otherwise either hand will do.
        const pointer = points.find((p, who) => p && trackers[who].gestures.pose === "point") ?? points.find(Boolean);
        handSeen.current = !!pointer;
        if (pointer || hadHand) actions.current.point(pointer ?? null);
        hadHand = !!pointer;
        you.update(result, size, stageSize());

        if (now - readoutAt > 500) {
          const names = { none: "hand", point: "pointing", pinch: "pinch", scroll: "two fingers", palm: "open palm" };
          const seeing = trackers.filter((t) => seen[t.who]).map((t) => names[t.gestures.pose]);
          readoutRef.current!.textContent = [
            `tracking ${Math.round((frames * 1000) / (now - readoutAt))} fps`,
            `screen ${Math.round((drawn * 1000) / (now - readoutAt))} fps`,
            `hands ${Math.round(handMs / frames)} ms`,
            `seeing: ${seeing.join(" + ") || "no hand"}`,
            `grabs ${count.grabs}`,
            `scrolls ${count.scrolls}`,
            `palm holds ${count.palms}`,
            `cut-out ${Math.round(cutMs / frames)} ms`,
            `last drop speed ${dropSpeed.current.toFixed(1)} (${THROW_SPEED} throws)`,
          ].join("  ·  ");
          readoutAt = now;
          frames = 0;
          drawn = 0;
          handMs = 0;
          cutMs = 0;
        }
      };
      loop();
    }

    async function start() {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
      });
      if (stopped) return stream.getTracks().forEach((t) => t.stop());
      stream.getVideoTracks()[0].onended = () =>
        fail(new DOMException("Camera disconnected", "NotFoundError"));
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play();

      tracker = new Tracker();
      await tracker.load();
      if (stopped) return;
      setStatus("live");
      track(tracker, video);
    }

    start().catch(fail);
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
      tracker?.close();
      body.current?.clear();
      body.current = null;
      [0, 1].forEach((who) => actions.current.release(who));
      handSeen.current = false;
    };
  }, [running]);

  const mousePoint = (e: PointerEvent): Point => {
    const box = stageRef.current!.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };

  const website = useSyncExternalStore(never, () => !isLocal(), () => false);
  const hint =
    status === "idle"
      ? "Video stays on this computer. Speech is turned into text by your browser's online service."
      : voice.listening
        ? "Try “play Shape of You”, “ask Claude to…” or “write an email to…”."
        : "Turn on the microphone to give a command.";

  return (
    <main
      ref={stageRef}
      className="stage"
      onPointerMove={(e) => {
        if (!handSeen.current) point(mousePoint(e)); // the mouse can point too
      }}
    >
      <video ref={videoRef} className="camera" playsInline muted disablePictureInPicture />

      <canvas ref={personRef} className="person" aria-hidden />
      <canvas ref={sparksRef} className="sparks" aria-hidden />

      <Rails onOpen={(name) => void openNames([name])} />

      <AnimatePresence>
        {panels
          .filter((panel) => openIds.includes(panel.id))
          .map((panel) => (
            <Panel
              key={panel.id}
              panel={panel}
              layer={order.indexOf(panel.id) + 1 + (panel.behind && status === "live" ? 0 : FRONT)}
              grabbed={grabbedIds.includes(panel.id)}
              paused={paused}
              onGrab={(e) => grab(MOUSE, mousePoint(e), panel)}
              onDrag={(e) => move(MOUSE, mousePoint(e))}
              onRelease={() => release(MOUSE)}
              onClose={() => closePanels([panel.id])}
              onStatus={(status, failed, title) => {
                if (title) setReply(`Playing ${title}.`);
                update(panel.id, (p) => ({
                  status,
                  state: failed ? "failed" : "working",
                  prompt: title ?? p.prompt,
                }));
              }}
              gmail={gmail}
              onEdit={(key, change) =>
                update(panel.id, (p) => ({
                  drafts: p.drafts.map((d) => (d.key === key ? { ...d, ...change } : d)),
                }))
              }
              onConfirm={(on) =>
                on ? void confirmSend(panel) : update(panel.id, () => ({ confirming: false }))
              }
              onSend={() => void sendEmails(panel)}
              onDepth={status === "live" && !panel.dock && !panel.web ? () => setBehind(panel.id, !panel.behind) : null}
              onAsk={(text) => void askApp(panel, text)}
              onOpenApp={() => {
                if (panel.web) return void openWindow(panel);
                void openOnComputer(
                  panel.app === "YouTube" && panel.typed ? { site: "youtube", query: panel.typed } : { name: panel.app },
                );
              }}
            />
          ))}
      </AnimatePresence>

      {website && status === "idle" && (
        <p className="full-version">
          On Windows, the <a href={FULL_VERSION}>full version</a> puts your real apps inside the panels.
        </p>
      )}

      <VoiceDock
        camera={status}
        onStart={() => {
          setStatus("loading");
          if (!voice.listening) startListening();
        }}
        listening={voice.listening}
        onMic={voice.listening ? voice.stop : startListening}
        analyser={voice.analyser}
        heard={voice.heard}
        message={
          (status === "error" && message) ||
          voice.problem ||
          reply ||
          (status === "loading" ? "Starting the camera and hand tracking…" : hint)
        }
        options={options}
        onOption={(name) => void hear(name)}
        panels={panels}
        openIds={openIds}
        onPanel={(id) => (openIds.includes(id) ? closePanels([id]) : openPanel(id))}
        paused={paused}
        onPause={togglePause}
      />

      {[0, 1].map((hand) => (
        <div
          key={hand}
          ref={(el) => {
            cursorRefs.current[hand] = el;
          }}
          className="cursor"
          data-state="hidden"
          aria-hidden
        />
      ))}
      <p ref={readoutRef} className="readout" hidden={status !== "live" || !showReadout} />
    </main>
  );
}
