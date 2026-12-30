import { isAddress } from "@/lib/address";
import { connection, gmail, isConfigured, NotConnected } from "@/lib/google";
import { isOurPage } from "@/lib/guard";
import { buildRaw, type Mail } from "@/lib/mail";

const MAX = 10;

type Result = { id?: string; sent?: boolean; error?: string };

/**
 * The only code that can send email. No agent can reach it: agents only return text, and the page
 * calls "send" after a person holds the button on a list of recipients.
 */
export async function POST(request: Request) {
  if (!isOurPage(request)) return Response.json({ error: "Not allowed" }, { status: 403 });
  const body = await request.json().catch(() => null);

  if (body?.action === "status")
    return Response.json({ configured: isConfigured(), email: isConfigured() ? ((await connection())?.email ?? null) : null });

  const sending = body?.action === "send";
  if (!sending && body?.action !== "save") return Response.json({ error: "Unknown action" }, { status: 400 });
  const mails = body.mails as (Mail & { id?: string })[];
  const valid =
    Array.isArray(mails) &&
    mails.length > 0 &&
    mails.length <= MAX &&
    mails.every(
      (m) =>
        typeof m?.to === "string" &&
        typeof m.subject === "string" &&
        typeof m.body === "string" &&
        (m.to === "" ? !sending : isAddress(m.to)) &&
        // Sending needs a saved draft. Gmail uses it up, so a repeated request can't send twice.
        (!sending || (typeof m.id === "string" && /^[\w-]+$/.test(m.id))),
    );
  if (!valid) return Response.json({ error: "Check the addresses" }, { status: 400 });

  const results: Result[] = [];
  for (const mail of mails) {
    try {
      const message = { raw: buildRaw(mail) };
      if (sending) {
        await gmail("/drafts/send", { id: mail.id, message });
        results.push({ sent: true });
      } else results.push({ id: (await gmail("/drafts", { message })).id });
    } catch (error) {
      if (error instanceof NotConnected && !results.some((r) => r.sent)) return Response.json({ notConnected: true });
      results.push({ error: error instanceof Error ? error.message : "Failed" });
    }
  }
  return Response.json({ results });
}
