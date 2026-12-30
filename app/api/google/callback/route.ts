import { connection } from "next/server";
import { finishSignIn } from "@/lib/google";

const page = (text: string, status = 200) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><title>Gmail</title><body style="font:18px system-ui;display:grid;place-items:center;height:90vh;background:#0b0e11;color:#fff">${text}`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );

export async function GET(request: Request) {
  await connection();
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  if (!code) return page("Gmail was not connected. You can close this tab.", 400);
  try {
    await finishSignIn(code, params.get("state") ?? "", request.headers.get("host") ?? "");
    return page("Gmail is connected. You can close this tab.");
  } catch (error) {
    console.error(error);
    return page("Gmail sign-in did not finish. Close this tab and try again.", 400);
  }
}
