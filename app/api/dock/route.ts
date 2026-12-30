import { closeDocked, helper, hideDocked, openDocked, placeDocked, scrollDocked, type Spot } from "@/lib/dock";
import { isOurPage } from "@/lib/guard";
import { siteFor } from "@/lib/sites";

// Opens one of a fixed list of websites in a browser window and keeps it over a panel.
// Like /api/open, it only answers our own page on this same computer.

const isId = (v: unknown): v is string => typeof v === "string" && /^panel-[a-z0-9-]{1,40}$/.test(v);
const isNumber = (v: unknown, limit: number): v is number => typeof v === "number" && Math.abs(v) <= limit;
const isSpot = (v: Spot | null): v is Spot =>
  !!v && isId(v.id) && [v.x, v.y, v.width, v.height].every((n) => isNumber(n, 10));

export async function POST(request: Request) {
  if (!isOurPage(request)) return Response.json({ error: "Not allowed" }, { status: 403 });
  if (process.platform !== "win32") return Response.json({ error: "This only works on Windows" });
  const body = await request.json().catch(() => null);
  switch (body?.action) {
    case "warm":
      helper();
      return Response.json({});
    case "open": {
      const url = siteFor(String(body.app), typeof body.ask === "string" ? body.ask : "");
      const title = typeof body.title === "string" ? body.title.replace(/[\x00-\x1f]/g, " ").slice(0, 200) : "";
      if (!url || !title || !isId(body.id)) break;
      const opened = await openDocked(body.id, url, title, request.headers.get("user-agent") ?? "");
      return Response.json(opened ? { opened: true } : { error: `${body.app} did not open here` });
    }
    case "place":
      if (!Array.isArray(body.spots) || body.spots.length > 10 || !body.spots.every(isSpot)) break;
      return Response.json({ gone: placeDocked(body.spots) });
    case "scroll":
      if (!isId(body.id) || !isNumber(body.amount, 5000)) break;
      scrollDocked(body.id, Math.round(body.amount));
      return Response.json({});
    case "hide":
      if (!Array.isArray(body.ids) || !body.ids.every(isId)) break;
      hideDocked(body.ids);
      return Response.json({});
    case "close":
      if (body.ids !== undefined && !(Array.isArray(body.ids) && body.ids.every(isId))) break;
      closeDocked(body.ids);
      return Response.json({});
  }
  return Response.json({ error: "That request made no sense" }, { status: 400 });
}
