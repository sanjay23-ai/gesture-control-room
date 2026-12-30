import { findTarget, searchTarget } from "./findTarget.ts";

// The same page runs in two places. On your own computer its server can open and move windows and use
// your keys. As a public website it can do neither, so apps open in ordinary pop-up windows instead.

/** The page and its server are on this computer. */
export const isLocal = () => /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
/** Real windows can be fitted over panels. */
export const canDock = () => isLocal() && /Windows/.test(navigator.userAgent);

export type PopUp = { x: number; y: number; width: number; height: number };

/** Opens a window at a place on the page. False when the browser blocked it. */
export function popUp(url: string, spot?: PopUp): boolean {
  const left = window.screenX + (window.outerWidth - window.innerWidth) / 2;
  const top = window.screenY + window.outerHeight - window.innerHeight;
  const shape = spot
    ? `popup,left=${Math.round(left + spot.x)},top=${Math.round(top + spot.y)},width=${Math.round(spot.width)},height=${Math.round(spot.height)}`
    : "";
  const opened = window.open("", "_blank", shape);
  if (!opened) return false;
  opened.opener = null; // the other site gets no hold on this page
  opened.location.href = url;
  return true;
}

/** The website a spoken name or search means, if there is one. */
export function webTarget({ name, site, query }: { name?: string; site?: string; query?: string }) {
  const found = query ? searchTarget(site ?? "", query) : null;
  if (found) return found;
  const named = name ? findTarget(name, []) : null;
  return named && "target" in named && named.target.launch.startsWith("https://") ? named.target : null;
}
