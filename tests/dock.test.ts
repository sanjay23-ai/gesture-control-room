import assert from "node:assert/strict";
import { test } from "node:test";
import { siteFor } from "../lib/sites.ts";
import { webTarget } from "../lib/web.ts";

test("only listed apps have an address to open", () => {
  assert.equal(siteFor("GitHub"), "https://github.com/");
  assert.equal(siteFor("https://evil.example"), undefined);
  assert.equal(siteFor("constructor"), undefined);
});

test("a request for Claude cannot break out of the browser's command line", () => {
  const url = siteFor("Claude", 'plan" --load-extension=C:\\x\t\n& calc')!;
  assert.match(url, /^https:\/\/claude\.ai\/new\?q=[\w%.!~*'()-]+$/);
  assert.equal(new URL(url).searchParams.get("q"), 'plan" --load-extension=C:\\x\t\n& calc');
  assert.ok(siteFor("Claude", "x".repeat(1499) + "😀")); // cut in the middle of an emoji
});

test("the website version opens websites only", () => {
  assert.equal(webTarget({ name: "github" })?.launch, "https://github.com");
  assert.equal(webTarget({ name: "bbc dot co dot uk" })?.launch, "https://bbc.co.uk");
  assert.equal(webTarget({ site: "spotify", query: "lofi" })?.launch, "https://open.spotify.com/search/lofi");
  assert.equal(webTarget({ name: "downloads" }), null); // a folder on somebody's computer
  assert.equal(webTarget({ name: "calculator" }), null);
});
