export type Command =
  | { do: "close"; what: string } // a panel name, "this" or "all"
  | { do: "open"; names: string[] }
  | { do: "research" | "claude"; topic: string }
  | { do: "email"; topic: string; list: boolean } // list: write to everything in the research panel
  | { do: "send" }
  | { do: "practice" | "gather" }
  | { do: "depth"; behind: boolean }
  | { do: "sound"; on: boolean }
  | { do: "play"; query: string }
  | { do: "media"; action: "pause" | "resume" | "next" | "stop" | "louder" | "quieter" }
  | { do: "search"; site: string; query: string }
  | { do: "pause" | "resume" | "mute" };

const THIS = /^(this|that|it)( one| panel| window)?$/;
const ALL = /^(all|everything|(all )?(the )?(panels|agents)|all of (them|it))$/;

/** Lowercase, no punctuation, no politeness. */
export function clean(text: string): string {
  return text
    .toLowerCase()
    .replace(/[.,!?]+(?=\s|$)/g, "")
    .replace(/^((hey|hi|okay|ok|so|now|please|can you|could you|will you|i want to|i want you to|let's)\s+)+/, "")
    .replace(/\s+(please|for me|now|thanks|thank you)$/g, "")
    .trim();
}

const bareName = (s: string) => s.replace(/^(the|my|up)\s+/, "").replace(/\s+(panel|agent|app)$/, "");

/** Turns a finished sentence into a command, or null if it isn't one. */
export function parse(text: string): Command | null {
  const said = clean(text);
  let m: RegExpMatchArray | null;

  if ((m = said.match(/^(?:put|send|move|bring|pull|push) (?:this|that|it)(?: one| panel)? (?:to the |in )?(behind|back|front)(?: of)?(?: me)?$/)))
    return { do: "depth", behind: m[1] !== "front" };
  if (/^(?:(?:bring|move|pull|gather|put) )?(?:(?:everything|them|all|the panels|it) )?(?:come )?(?:closer|together|near me|near my face|to me|next to me)$/.test(said))
    return { do: "gather" };
  if ((m = said.match(/^(?:turn )?(?:the )?sounds?(?: effects)? (on|off)$|^turn (on|off) (?:the )?sounds?(?: effects)?$/)))
    return { do: "sound", on: (m[1] ?? m[2]) === "on" };
  if (/^(?:(?:open|show|start)\s+(?:me\s+)?)?(?:some\s+|the\s+|a\s+)?(?:practi[cs]e|samples?)(?:\s+(?:mode|lists?|panels?))?$/.test(said))
    return { do: "practice" };
  if (/^(stop listening|mute|mute yourself|go to sleep)$/.test(said)) return { do: "mute" };
  if ((m = said.match(/^(pause|resume|continue|stop|close|next|skip|louder|quieter)(?: (?:the |this )?(?:music|song|video|track))?$/))) {
    const media = { pause: "pause", resume: "resume", continue: "resume", stop: "stop", close: "stop", next: "next", skip: "next", louder: "louder", quieter: "quieter" } as const;
    const word = m[1] as keyof typeof media;
    // "Pause" on its own means everything; "pause the music" means the music.
    if (said !== word || /^(next|skip|louder|quieter)$/.test(word)) return { do: "media", action: media[word] };
  }
  if ((m = said.match(/^(?:turn )?(?:the )?(?:volume|music|it|sound) (up|down)$|^turn (up|down) the (?:volume|music|sound)$/)))
    return { do: "media", action: (m[1] ?? m[2]) === "up" ? "louder" : "quieter" };

  if (/^(yes )?send( (it|this|that|these|those|them|the (emails?|drafts?)))?( out)?$/.test(said)) return { do: "send" };
  if (/^(?:write|draft|send|compose|make|create)\s+(?:me\s+)?(?:an?\s+|some\s+|the\s+|\d+\s+)?(?:[a-z]+\s+)?(?:e-?mails?|mails?)\b/.test(said) || /^e-?mail\s+\S/.test(said))
    return { do: "email", topic: said, list: /\b(these|those|them|each|all of|the (list|companies|startups|results))\b/.test(said) };

  if ((m = said.match(/^(?:ask|tell|get|use|open|go to)\s+(?:claude|cloud)(?:\s+(?:to|and|for|about))?\s+(.+)$/)) && !/^(app|and)$/.test(m[1]))
    return { do: "claude", topic: m[1] };
  if ((m = said.match(/^(.+\s.+)\s+(?:in|with|using)\s+(?:claude|cloud)$/)) && !/^(open|close)\b/.test(said))
    return { do: "claude", topic: m[1] };

  if ((m = said.match(/^(pause|freeze|stop)(?:\s+(.+))?$/)) && (!m[2] || ALL.test(m[2])))
    return { do: "pause" };
  if ((m = said.match(/^(resume|continue|unpause|unfreeze|carry on)(?:\s+(.+))?$/)) && (!m[2] || ALL.test(m[2])))
    return { do: "resume" };

  if ((m = said.match(/^(?:close|hide|dismiss)\s+(.+)$/))) {
    if (THIS.test(m[1])) return { do: "close", what: "this" };
    if (ALL.test(m[1])) return { do: "close", what: "all" };
    return { do: "close", what: bareName(m[1]) };
  }

  // "Open YouTube and play lofi", "YouTube play lofi", "start playing lofi": all one request.
  if ((m = said.match(/^(?:(?:open|start|go to|and|on|the|song|music|video|you ?tube)\s+)*(?:play(?:ing)?|put on|listen to)\s+(.+)$/))) {
    const query = m[1].replace(/^(?:me|the song|the video|a song called|some)\s+/, "");
    const spotify = query.match(/^(.+?)\s+(?:on|in|from)\s+spotify$/) ?? (/\bspotify\b/.test(said) ? [, query] : null);
    if (spotify) return { do: "search", site: "spotify", query: spotify[1]! };
    return { do: "play", query: query.replace(/\s+(?:on|in|from)\s+you ?tube$/, "") };
  }
  if ((m = said.match(/^open\s+(\S+)\s+and\s+(play|search(?: for)?|find)\s+(.+)$/)))
    return { do: "search", site: m[1], query: m[3] };
  if ((m = said.match(/^(?:search(?: for)?|find|look up)\s+(.+?)\s+(?:on|in)\s+(you ?tube|spotify|google)$/)))
    return { do: "search", site: m[2].replace(" ", ""), query: m[1] };
  if ((m = said.match(/^search\s+(you ?tube|spotify|google)\s+for\s+(.+)$/)))
    return { do: "search", site: m[1].replace(" ", ""), query: m[2] };
  // "Find" is also small talk, so it needs a real request after it.
  if (/^(research|look into|find out|investigate)\s+\S/.test(said) || /^find(\s+\S+){3,}$/.test(said))
    return { do: "research", topic: said };
  if ((m = said.match(/^(?:search(?: for)?|google|look up)\s+(.+)$/)))
    return { do: "search", site: "google", query: m[1] };

  if ((m = said.match(/^(?:open|launch|start|show(?: me)?|bring (?:up|back)|go to)\s+(.+)$/))) {
    if (ALL.test(m[1])) return { do: "open", names: ["all"] };
    return { do: "open", names: m[1].split(/\s*,\s*|\s+and\s+/).map(bareName).filter(Boolean) };
  }
  // Anything else that starts like a job goes to Claude.
  if (/^(write|summari[sz]e|explain|translate|plan|make|create|draft|compare|help me|brainstorm|calculate)(\s+\S+){2,}$/.test(said))
    return { do: "claude", topic: said };
  return null;
}

/** Match a reply such as "the second one" or "code" to one of the options offered. */
export function choose(text: string, options: string[]): string | null {
  const said = bareName(clean(text).replace(/^(open|close)\s+/, ""));
  const place = said.match(/^(?:the )?(first|second|third|fourth|one|two|three|four)(?: one)?$/)?.[1];
  if (place) {
    const words = ["first", "second", "third", "fourth", "one", "two", "three", "four"];
    return options[words.indexOf(place) % 4] ?? null;
  }
  if (!said) return null;
  const exact = options.find((o) => o.toLowerCase() === said);
  const partial = options.filter((o) => o.toLowerCase().includes(said));
  return exact ?? (partial.length === 1 ? partial[0] : null);
}
