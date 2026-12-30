import type { Item } from "./agentEvents.ts";

/** Collects streamed text and hands back each finished line. */
export class Lines {
  private rest = "";
  push(text: string): string[] {
    const parts = (this.rest + text).split("\n");
    this.rest = parts.pop()!;
    return parts;
  }
  end(): string[] {
    const last = this.rest;
    this.rest = "";
    return [last];
  }
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

type Line = { answer: string } | { item: Item } | { draft: { name: string; subject: string; body: string } };

/** Reads one line of an agent's output. Anything malformed is null. */
export function readLine(line: string): Line | null {
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const answer = text(value.answer, 600);
  if (answer) return { answer };
  const draft = { name: text(value.name, 80), subject: text(value.subject, 200), body: text(value.body, 5000) };
  if (draft.subject && draft.body) return { draft };
  const item = { title: text(value.title, 80), detail: text(value.detail, 300), url: text(value.url, 2000) };
  return item.title && item.url ? { item } : null;
}

/** The same page with or without a trailing slash, www, fragment or tracking tags. */
export function pageKey(url: string): string | null {
  if (!URL.canParse(url)) return null;
  const u = new URL(url);
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  for (const name of [...u.searchParams.keys()]) if (name.startsWith("utm_")) u.searchParams.delete(name);
  return u.hostname.replace(/^www\./, "") + u.pathname.replace(/\/+$/, "") + u.search;
}
