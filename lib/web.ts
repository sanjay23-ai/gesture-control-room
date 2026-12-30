import { findTarget, searchTarget } from "./findTarget.ts";
import type { Point, Size } from "./hand.ts";

// The same page runs in two places. On your own computer its server can open and move windows and use
// your keys. As a public website it can do neither, so apps open in ordinary pop-up windows instead.

/** The page and its server are on this computer. */
export const isLocal = () => /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
/** Real windows can be fitted over panels. */
export const canDock = () => isLocal() && /Windows/.test(navigator.userAgent);

/**
 * Where a window goes on the page, which app icon it flies out of, and what it says until the site appears.
 * `known` is one of the built-in apps. They keep a tie to this page, so that it can close their window.
 */
export type PopUp = Point & Size & { from: Point; name: string; colour: string; known: boolean };
const FLIGHT_MS = 420;
/** Roughly what a pop-up adds around its page. The size asked for at first leaves this out. */
const BARS = { width: 14, height: 66 };

/** Opens a window that flies to its place on the page. Null when the browser blocked it. */
export function popUp(url: string, spot: PopUp): Window | null {
  const left = window.screenX + (window.outerWidth - window.innerWidth) / 2;
  const top = window.screenY + window.outerHeight - window.innerHeight;
  // Full size from the beginning: browsers are too slow to resize and move a window smoothly at once.
  const start = { x: left + spot.from.x - spot.width / 2, y: top + spot.from.y - spot.height / 2 };
  const end = { x: left + spot.x, y: top + spot.y };
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const at = still ? end : start;
  const shape = `popup,left=${Math.round(at.x)},top=${Math.round(at.y)},width=${Math.round(spot.width - BARS.width)},height=${Math.round(spot.height - BARS.height)}`;
  const opened = window.open("", "_blank", shape);
  if (!opened) return null;

  const { document: page } = opened;
  page.title = spot.name;
  page.body.textContent = `Opening ${spot.name}…`;
  page.body.style.cssText = `margin:0;height:100vh;display:grid;place-items:center;overflow:hidden;color:#fff;font:600 20px system-ui;background:radial-gradient(circle at 50% 40%, ${spot.colour}, #0b0e11 75%)`;

  // A page may move a window only until another site is in it, so the site loads after the flight.
  const began = performance.now();
  let resizeAt = 0;
  const timer = setInterval(() => {
    if (opened.closed) return clearInterval(timer);
    const t = still ? 1 : Math.min((performance.now() - began) / FLIGHT_MS, 1);
    // Overshoots a little and settles, like the panels.
    const k = 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
    // Some windows begin at a size of the browser's own choosing. A window too big for the screen can't be placed.
    // Resizing holds up the flight, so a small error waits for the landing.
    const off = Math.max(Math.abs(opened.outerWidth - spot.width), Math.abs(opened.outerHeight - spot.height));
    const wrong = off > 100;
    if (t === 1 && !wrong) opened.resizeTo(spot.width, spot.height);
    else if (wrong && performance.now() > resizeAt) {
      resizeAt = performance.now() + 150;
      opened.resizeTo(spot.width, spot.height);
    }
    opened.moveTo(start.x + (end.x - start.x) * k, start.y + (end.y - start.y) * k);
    // Land only once the size is right, but never wait more than a second for it.
    if (t < 1 || (wrong && performance.now() - began < 1000)) return;
    clearInterval(timer);
    if (!spot.known) opened.opener = null; // any other site gets no hold on this page
    opened.location.href = url;
  }, 16);
  return opened;
}

/** The part of an app's frame that its window covers: below the name, above the buttons. */
export const insideFrame = (frame: Point & Size) => ({
  x: frame.x + 8,
  y: frame.y + 46,
  width: frame.width - 16,
  height: frame.height - 46 - 58,
});

/** The website a spoken name or search means, if there is one. */
export function webTarget({ name, site, query }: { name?: string; site?: string; query?: string }) {
  const found = query ? searchTarget(site ?? "", query) : null;
  if (found) return found;
  const named = name ? findTarget(name, []) : null;
  return named && "target" in named && named.target.launch.startsWith("https://") ? named.target : null;
}
