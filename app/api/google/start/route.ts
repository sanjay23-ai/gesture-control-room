import { connection } from "next/server";
import { isConfigured, signInUrl } from "@/lib/google";

export async function GET(request: Request) {
  await connection(); // never prerender: every sign-in gets its own secret
  const host = request.headers.get("host") ?? "";
  if (!/^(localhost|127\.0\.0\.1):\d+$/.test(host) || !isConfigured())
    return new Response("Gmail isn't set up yet. See the README.", { status: 400 });
  return Response.redirect(signInUrl(host));
}
