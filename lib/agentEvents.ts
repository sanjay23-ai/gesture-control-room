export type AgentKind = "research" | "email" | "claude";
export type Item = { title: string; detail: string; url: string };
export type AgentEvent =
  | { type: "status"; text: string }
  | { type: "item"; item: Item }
  | { type: "draft"; draft: { name: string; subject: string; body: string } }
  | { type: "text"; text: string }
  | { type: "done"; answer: string; searches: number; dropped: number }
  | { type: "error"; text: string; notConnected?: boolean };

type AgentRequest = { kind: AgentKind; topic: string; items?: Item[] };

/** Runs an agent on the server and reports each event. Holds events back while paused. */
export async function streamAgent(
  body: AgentRequest,
  signal: AbortSignal,
  isPaused: () => boolean,
  onEvent: (event: AgentEvent) => void,
) {
  try {
    const response = await fetch("/api/agent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    if (!response.ok || !response.body) throw new Error(`Status ${response.status}`);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = "";
    let finished = false;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const lines = (rest + value).split("\n");
      rest = lines.pop()!;
      for (const line of lines) {
        const event = JSON.parse(line) as AgentEvent;
        // A pause holds results back, but never hides a problem.
        while (event.type !== "error" && isPaused() && !signal.aborted) await new Promise((r) => setTimeout(r, 100));
        if (signal.aborted) return;
        finished ||= event.type === "done" || event.type === "error";
        onEvent(event);
      }
    }
    if (!finished) onEvent({ type: "error", text: "The connection closed early. Try again." });
  } catch {
    if (!signal.aborted) onEvent({ type: "error", text: "The app's server is not answering." });
  }
}
