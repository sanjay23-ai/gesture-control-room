import { isAddress } from "./address.ts";

export type Mail = { to: string; subject: string; body: string };

const utf8 = (s: string) => Buffer.from(s, "utf8").toString("base64");

/** Builds the message Gmail expects. An empty address is fine for a draft. */
export function buildRaw({ to, subject, body }: Mail): string {
  if (to && !isAddress(to)) throw new Error("Bad address");
  // Encoded words may hold 75 characters each, so long subjects are split between whole characters.
  const words: string[] = [];
  let part = "";
  for (const char of subject.replace(/\s+/g, " ").trim()) {
    if (Buffer.byteLength(part + char) > 42) {
      words.push(part);
      part = "";
    }
    part += char;
  }
  words.push(part);
  const lines = [
    ...(to ? [`To: ${to}`] : []),
    `Subject: ${words.map((w) => `=?UTF-8?B?${utf8(w)}?=`).join("\r\n ")}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    utf8(body.replace(/\r?\n/g, "\r\n")).replace(/.{76}/g, "$&\r\n"),
  ];
  return Buffer.from(lines.join("\r\n")).toString("base64url");
}
