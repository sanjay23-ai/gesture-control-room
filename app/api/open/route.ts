import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { findTarget, searchTarget, type App, type Target } from "@/lib/findTarget";
import { isOurPage } from "@/lib/guard";

// This endpoint starts programs on the computer it runs on, so it only answers our own page,
// opened on that same computer. It can open things from the Start menu, folders and https
// addresses. It cannot run commands.
const allowed = (request: Request) => process.platform === "win32" && isOurPage(request);

let cached: { at: number; apps: Promise<App[]> } | undefined;

function installedApps(): Promise<App[]> {
  if (cached && Date.now() - cached.at < 5 * 60_000) return cached.apps;
  const apps = promisify(execFile)(
    "powershell.exe",
    [
      "-NoProfile",
      "-Command",
      "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | Select-Object Name,AppID | ConvertTo-Json -Compress",
    ],
    { windowsHide: true, timeout: 15_000, maxBuffer: 4_000_000 },
  ).then(({ stdout }) => [JSON.parse(stdout)].flat() as App[]);
  cached = { at: Date.now(), apps };
  apps.catch(() => (cached = undefined));
  return apps;
}

function launch({ launch }: Target): Promise<void> {
  const [program, args] = /^https:\/\//.test(launch)
    ? ["rundll32.exe", ["url.dll,FileProtocolHandler", launch]]
    : ["explorer.exe", [launch]];
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { detached: true, stdio: "ignore" });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

const text = (v: unknown) => (typeof v === "string" && v.length <= 200 ? v.trim() : "");

export async function POST(request: Request) {
  if (!allowed(request)) return Response.json({ error: "Not allowed" }, { status: 403 });
  const body = await request.json().catch(() => null);
  try {
    // Reading the Start menu takes a second or two, so the page asks for it early.
    if (body?.warm) {
      await installedApps();
      return Response.json({ ready: true });
    }
    const query = text(body?.query);
    const name = text(body?.name);
    const target = query ? searchTarget(text(body?.site), query) : null;
    const found = target ? { target } : name ? findTarget(name, await installedApps()) : null;
    if (!found) return Response.json({ missing: true });
    if ("options" in found) return Response.json(found);
    await launch(found.target);
    return Response.json({ opened: found.target.name });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Windows could not open it" }, { status: 500 });
  }
}
