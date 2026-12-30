import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";

/** The browser the page itself is open in, so the person is already signed in there. */
function browser(userAgent: string): string | undefined {
  const file = /\bEdg\//.test(userAgent) ? "Microsoft/Edge/Application/msedge.exe" : "Google/Chrome/Application/chrome.exe";
  return [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA]
    .filter((folder) => folder !== undefined)
    .map((folder) => path.win32.join(folder, file))
    .find((found) => existsSync(found));
}

type Helper = {
  child: ChildProcessWithoutNullStreams;
  opening: Map<string, (ok: boolean) => void>;
  live: Set<string>;
};
// Kept outside the module, because the development server reloads modules.
const store = globalThis as typeof globalThis & { dockHelper?: Helper };

/** Starts scripts/dock.ps1, which moves the windows, or returns the one already running. */
export function helper(): Helper {
  if (store.dockHelper) return store.dockHelper;
  const script = path.join(/* turbopackIgnore: true */ process.cwd(), "scripts", "dock.ps1");
  const child = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script], { windowsHide: true });
  const made: Helper = { child, opening: new Map(), live: new Set() };
  store.dockHelper = made;
  createInterface({ input: child.stdout }).on("line", (line) => {
    const [what, id, result] = line.split("\t");
    if (what === "gone") made.live.delete(id);
    if (what !== "open") return;
    made.opening.get(id)?.(result === "ok");
  });
  child.stderr.on("data", (data) => console.error(`dock: ${data}`));
  child.stdin.on("error", () => {}); // "close" below deals with it
  const ended = () => {
    if (store.dockHelper === made) store.dockHelper = undefined;
    made.live.clear();
    made.opening.forEach((finish) => finish(false));
  };
  child.on("error", ended);
  child.on("close", ended);
  return made;
}

export function openDocked(id: string, url: string, title: string, userAgent: string): Promise<boolean> {
  const program = browser(userAgent);
  if (!program) return Promise.resolve(false);
  const { child, opening, live } = helper();
  // A separate browser profile, for tests.
  const profile = process.env.CONTROL_ROOM_BROWSER_DATA;
  const args = `${profile ? `--user-data-dir="${profile}" ` : ""}--app="${url}"`;
  return new Promise((resolve) => {
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      opening.delete(id);
      if (ok) live.add(id);
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 30_000);
    opening.set(id, finish);
    child.stdin.write(`open\t${id}\t${title}\t${program}\t${args}\n`);
  });
}

export type Spot = { id: string; x: number; y: number; width: number; height: number };

/** Moves windows, and returns the ones that somebody has closed. */
export function placeDocked(spots: Spot[]): string[] {
  const { dockHelper } = store;
  for (const s of spots) dockHelper?.child.stdin.write(`place\t${s.id}\t${s.x}\t${s.y}\t${s.width}\t${s.height}\n`);
  return spots.map((s) => s.id).filter((id) => !dockHelper?.live.has(id) && !dockHelper?.opening.has(id));
}

export function scrollDocked(id: string, amount: number) {
  store.dockHelper?.child.stdin.write(`wheel\t${id}\t${amount}\n`);
}

/** Puts windows out of sight until they are placed again. */
export function hideDocked(ids: string[]) {
  for (const id of ids) store.dockHelper?.child.stdin.write(`hide\t${id}\n`);
}

/** Closes these windows, or all of them. */
export function closeDocked(ids?: string[]) {
  const { dockHelper } = store;
  if (!dockHelper) return;
  for (const id of ids ?? [...dockHelper.live, ...dockHelper.opening.keys()]) {
    dockHelper.child.stdin.write(`close\t${id}\n`);
    dockHelper.live.delete(id);
    dockHelper.opening.get(id)?.(false);
  }
}
