import Anthropic from "@anthropic-ai/sdk";
import type { AgentEvent, AgentKind, Item } from "@/lib/agentEvents";
import { PROMPTS } from "@/lib/agentPrompts";
import { isOurPage } from "@/lib/guard";
import { Lines, pageKey, readLine } from "@/lib/research";

/** Limits what one request can cost. The email agent gets no tools at all. */
const SEARCHES: Record<AgentKind, number> = { research: 8, claude: 4, email: 0 };
const MAX_RESUMES = 4;

function explain(error: unknown): string {
  if (error instanceof Anthropic.AuthenticationError) return "Claude rejected the API key. Check .env.local.";
  if (error instanceof Anthropic.PermissionDeniedError) return "This API key isn't allowed to do that.";
  if (error instanceof Anthropic.RateLimitError) return "Claude is busy or your limit is reached. Try again in a minute.";
  if (error instanceof Anthropic.APIConnectionError) return "Can't reach Claude. Check your internet connection.";
  if (error instanceof Anthropic.BadRequestError) return `Claude refused the request: ${error.message.slice(0, 160)}`;
  if (error instanceof Anthropic.APIError) return "Claude had a problem. Try again.";
  return "Something went wrong. The server window has the details.";
}

const noCredit = (error: unknown) =>
  error instanceof Anthropic.APIError && /credit balance is too low/i.test(error.message);
/** The SDK found no key or sign-in to use. */
const noKey = (error: unknown) =>
  error instanceof Anthropic.AnthropicError && !(error instanceof Anthropic.APIError);

async function run(kind: AgentKind, prompt: string, signal: AbortSignal, send: (e: AgentEvent) => void) {
  const client = new Anthropic();
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: prompt }];
  const seen = new Set<string>(); // pages that really came back from a search
  const lines = new Lines();
  let answer = "";
  let searches = 0;
  let dropped = 0;

  const read = (line: string) => {
    const found = readLine(line);
    if (!found) return;
    if ("answer" in found) answer = found.answer;
    else if ("draft" in found) {
      if (kind === "email") send({ type: "draft", draft: found.draft });
    } else if (kind === "research") {
      if (seen.has(pageKey(found.item.url) ?? "")) send({ type: "item", item: found.item });
      else dropped++; // no such search result, so the link can't be trusted
    }
  };

  send({ type: "status", text: kind === "email" ? "Writing" : "Thinking about your request" });
  for (let turn = 0; ; turn++) {
    const stream = client.beta.messages.stream(
      {
        model: "claude-opus-5-6",
        max_tokens: 32000,
        output_config: { effort: "medium" },
        system: PROMPTS[kind],
        tools: SEARCHES[kind]
          ? [
              {
                type: "web_search_20260318",
                name: "web_search",
                max_uses: SEARCHES[kind],
                allowed_callers: ["direct"], // so every result page is visible to the check above
              },
            ]
          : [],
        // If a safety check declines the request, another Claude model picks it up.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        messages,
      },
      { signal },
    );
    stream.on("contentBlock", (block) => {
      if (block.type === "server_tool_use" && block.name === "web_search") {
        searches++;
        const query = (block.input as { query?: unknown }).query;
        send({ type: "status", text: typeof query === "string" ? `Searching “${query}”` : "Searching the web" });
      }
      // A failed search has a single error object here instead of a list.
      if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
        for (const page of block.content) {
          const key = pageKey(page.url);
          if (key) seen.add(key);
        }
        send({ type: "status", text: `Reading ${block.content.length} pages` });
      }
    });
    stream.on("text", (delta) => {
      if (kind === "claude") send({ type: "text", text: delta });
      else lines.push(delta).forEach(read);
    });

    const message = await stream.finalMessage();
    console.log(`${kind} usage`, JSON.stringify(message.usage));
    if (message.stop_reason === "pause_turn" && turn < MAX_RESUMES) {
      messages.push({ role: "assistant", content: message.content });
      continue;
    }
    lines.end().forEach(read);
    if (message.stop_reason === "refusal") return send({ type: "error", text: "Claude declined this request." });
    if (message.stop_reason !== "end_turn") answer ||= "I had to stop early, so this may be incomplete.";
    return send({ type: "done", answer, searches, dropped });
  }
}

export async function POST(request: Request) {
  if (!isOurPage(request)) return Response.json({ error: "Not allowed" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const kind = body?.kind as AgentKind;
  const topic = typeof body?.topic === "string" ? body.topic.trim().slice(0, 1000) : "";
  if (!topic || !Object.hasOwn(PROMPTS, kind)) return Response.json({ error: "Nothing to do" }, { status: 400 });
  const items: Item[] = Array.isArray(body.items) ? body.items.slice(0, 10) : [];
  const prompt = [
    `Today is ${new Date().toDateString()}. Request: ${topic}`,
    items.length && `<findings>\n${JSON.stringify(items, null, 1).slice(0, 12_000)}\n</findings>`,
  ]
    .filter(Boolean)
    .join("\n\n");

  // Closing the panel cancels the request, which also stops Claude and its cost.
  const stop = new AbortController();
  request.signal.addEventListener("abort", () => stop.abort());
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: AgentEvent) => {
        if (!stop.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        await run(kind, prompt, stop.signal, send);
      } catch (error) {
        if (!stop.signal.aborted) {
          if (noKey(error)) send({ type: "error", text: "Claude isn't connected yet.", notConnected: true });
          else if (noCredit(error)) send({ type: "error", text: "Your Claude API account has no credit.", notConnected: true });
          else {
            console.error(error);
            send({ type: "error", text: explain(error) });
          }
        }
      }
      if (!stop.signal.aborted) controller.close();
    },
    cancel: () => stop.abort(),
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" },
  });
}
