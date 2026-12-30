import assert from "node:assert/strict";
import { test } from "node:test";
import { choose, parse } from "../lib/commands.ts";
import { findTarget, searchTarget } from "../lib/findTarget.ts";

test("spoken sentences become commands", () => {
  const cases: [string, ReturnType<typeof parse>][] = [
    ["Close this.", { do: "close", what: "this" }],
    ["Can you close the email panel please?", { do: "close", what: "email" }],
    ["close everything", { do: "close", what: "all" }],
    ["Open Claude", { do: "open", names: ["claude"] }],
    ["Hey, open Spotify and YouTube", { do: "open", names: ["spotify", "youtube"] }],
    ["open all panels", { do: "open", names: ["all"] }],
    ["Bring back the writer panel", { do: "open", names: ["writer"] }],
    ["Open YouTube and play lofi beats", { do: "play", query: "lofi beats" }],
    ["Play Blinding Lights on Spotify", { do: "search", site: "spotify", query: "blinding lights" }],
    ["search YouTube for cats and dogs", { do: "search", site: "youtube", query: "cats and dogs" }],
    ["Can you play Shape of You?", { do: "play", query: "shape of you" }],
    ["YouTube play shape of you", { do: "play", query: "shape of you" }],
    ["open and play the song Shape of You on YouTube", { do: "play", query: "shape of you" }],
    ["open Spotify and play Perfect", { do: "search", site: "spotify", query: "perfect" }],
    ["next song", { do: "media", action: "next" }],
    ["pause the music", { do: "media", action: "pause" }],
    ["turn it down", { do: "media", action: "quieter" }],
    ["stop the video", { do: "media", action: "stop" }],
    ["Ask Claude to write a poem about rain", { do: "claude", topic: "write a poem about rain" }],
    ["Open Claude and plan my week", { do: "claude", topic: "plan my week" }],
    ["summarise the news in Claude", { do: "claude", topic: "summarise the news" }],
    ["Write a short birthday message for my mum", { do: "claude", topic: "write a short birthday message for my mum" }],
    ["Open Cloud", { do: "open", names: ["cloud"] }],
    ["Open the Claude app", { do: "open", names: ["claude"] }],
    ["Write an email to Sam about Friday", { do: "email", topic: "write an email to sam about friday", list: false }],
    ["email these companies about our launch", { do: "email", topic: "email these companies about our launch", list: true }],
    ["open email", { do: "open", names: ["email"] }],
    ["Send these.", { do: "send" }],
    ["send them out", { do: "send" }],
    ["send help", null],
    ["the kids play football", null],
    ["Search for flights to Leeds", { do: "search", site: "google", query: "flights to leeds" }],
    ["Find 10 startups that just raised", { do: "research", topic: "find 10 startups that just raised" }],
    ["research electric bikes under £1000", { do: "research", topic: "research electric bikes under £1000" }],
    ["find lofi beats on YouTube", { do: "search", site: "youtube", query: "lofi beats" }],
    ["find it", null],
    ["Pause everything", { do: "pause" }],
    ["resume", { do: "resume" }],
    ["stop listening", { do: "mute" }],
    ["I was thinking about lunch", null],
    ["stop doing that thing", null],
  ];
  for (const [said, expected] of cases) assert.deepEqual(parse(said), expected, said);
});

const apps = [
  { Name: "Claude", AppID: "com.squirrel.AnthropicClaude.claude" },
  { Name: "Claude", AppID: "Claude_x!Claude" },
  { Name: "iCloud Passwords", AppID: "icloud!App" },
  { Name: "Visual Studio Code", AppID: "code" },
  { Name: "Visual Studio Installer", AppID: "vsi" },
  { Name: "Google Chrome", AppID: "Chrome" },
  { Name: "Zoom Workplace", AppID: "zoom" },
  { Name: "Uninstall Zoom Workplace", AppID: "zoom-un" },
];
const launched = (name: string) => {
  const found = findTarget(name, apps);
  return found && "target" in found ? found.target.launch : found;
};

test("names resolve to the right app, site or folder", () => {
  assert.equal(launched("claude"), "shell:AppsFolder\\Claude_x!Claude");
  assert.equal(launched("cloud"), "shell:AppsFolder\\Claude_x!Claude");
  assert.equal(launched("zoom"), "shell:AppsFolder\\zoom");
  assert.equal(launched("chrome"), "shell:AppsFolder\\Chrome");
  assert.equal(launched("spotify"), "https://open.spotify.com");
  assert.equal(launched("you tube"), "https://www.youtube.com");
  assert.equal(launched("downloads folder"), "shell:Downloads");
  assert.equal(launched("bbc dot co dot uk"), "https://bbc.co.uk");
});

test("an unclear name asks, and an unknown or odd one opens nothing", () => {
  assert.deepEqual(launched("visual studio"), {
    options: ["Visual Studio Code", "Visual Studio Installer"],
  });
  for (const name of ["flibbertigibbet", "uninstall", "constructor", "c:\\windows\\system32\\cmd.exe", "file:///c:/", "shell:startup", ""])
    assert.equal(launched(name), null, name);
});

test("search text cannot escape the address", () => {
  assert.equal(
    searchTarget("google", 'a" & calc.exe')?.launch,
    "https://www.google.com/search?q=a%22%20%26%20calc.exe",
  );
  assert.equal(searchTarget("elsewhere", "x"), null);
});

test("a reply picks one of the options", () => {
  const options = ["Visual Studio Code", "Visual Studio Installer"];
  assert.equal(choose("the second one", options), "Visual Studio Installer");
  assert.equal(choose("Code.", options), "Visual Studio Code");
  assert.equal(choose("visual studio", options), null);
  assert.equal(choose("the fourth one", options), null);
});
