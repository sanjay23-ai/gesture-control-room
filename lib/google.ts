import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

// Draft and send only. This permission cannot read the inbox.
const SCOPE = "https://www.googleapis.com/auth/gmail.compose";
const GMAIL = process.env.GMAIL_API_URL ?? "https://gmail.googleapis.com/gmail/v1/users/me";
const TOKEN_URL = process.env.GOOGLE_TOKEN_URL ?? "https://oauth2.googleapis.com/token";
/** Kept outside the project, so it can't be committed or copied with it. */
const FOLDER = process.env.CONTROL_ROOM_DATA ?? join(homedir(), ".control-room");
const FILE = join(FOLDER, "google.json");

type Saved = { refresh: string; email: string };
type Memory = { pending?: { state: string; verifier: string; until: number }; access?: { token: string; until: number } };
// Survives code reloads during development.
const memory = ((globalThis as { controlRoomGoogle?: Memory }).controlRoomGoogle ??= {});

export class NotConnected extends Error {}

export const isConfigured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
export const redirectUri = (host: string) => `http://localhost:${host.split(":")[1] ?? "80"}/api/google/callback`;

export async function connection(): Promise<Saved | null> {
  try {
    return JSON.parse(await readFile(FILE, "utf8"));
  } catch {
    return null;
  }
}

export function signInUrl(host: string): string {
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  memory.pending = { state, verifier, until: Date.now() + 10 * 60_000 };
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(host),
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  })}`;
}

async function token(fields: Record<string, string>) {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      ...fields,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = await response.json();
  if (!response.ok) {
    console.error("Google sign-in failed", response.status, data.error);
    // Google ends test sign-ins after 7 days.
    if (data.error === "invalid_grant") {
      await rm(FILE, { force: true });
      throw new NotConnected("Gmail sign-in has expired");
    }
    throw new Error("Google sign-in failed");
  }
  memory.access = { token: data.access_token, until: Date.now() + (data.expires_in - 60) * 1000 };
  return data as { refresh_token?: string };
}

export async function finishSignIn(code: string, state: string, host: string): Promise<void> {
  const pending = memory.pending;
  memory.pending = undefined;
  if (!pending || pending.state !== state || Date.now() > pending.until) throw new Error("This sign-in link is old");
  const { refresh_token } = await token({
    grant_type: "authorization_code",
    code,
    code_verifier: pending.verifier,
    redirect_uri: redirectUri(host),
  });
  if (!refresh_token) throw new Error("Google did not return a lasting sign-in");
  const profile = await gmail("/profile", undefined, true);
  await mkdir(FOLDER, { recursive: true, mode: 0o700 });
  const saved: Saved = { refresh: refresh_token, email: profile.emailAddress };
  await writeFile(FILE, JSON.stringify(saved), { mode: 0o600 });
}

export async function gmail(path: string, body?: object, signingIn = false) {
  const saved = await connection();
  if (!signingIn && (!saved || !isConfigured())) throw new NotConnected("Gmail isn't connected");
  if (!memory.access || Date.now() > memory.access.until)
    await token({ grant_type: "refresh_token", refresh_token: saved!.refresh });
  const response = await fetch(GMAIL + path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${memory.access!.token}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const data = await response.json();
  if (!response.ok) {
    console.error("Gmail failed", path, response.status, data?.error?.message);
    throw new Error(`Gmail said no (${response.status})`);
  }
  return data;
}
