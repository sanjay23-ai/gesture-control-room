import assert from "node:assert/strict";
import { test } from "node:test";
import { Lines, pageKey, readLine } from "../lib/research.ts";

test("results arrive whole even when the stream splits them", () => {
  const lines = new Lines();
  assert.deepEqual(lines.push('{"title":"A'), []);
  assert.deepEqual(lines.push('cme"}\n{"ti'), ['{"title":"Acme"}']);
  assert.deepEqual(lines.end(), ['{"ti']);
});

test("only complete results are accepted", () => {
  const item = { title: "Acme", detail: "Raised £2m in May.", url: "https://a.com/x" };
  assert.deepEqual(readLine(JSON.stringify(item)), { item });
  assert.deepEqual(readLine('{"answer":"Done."}'), { answer: "Done." });
  const draft = { name: "Sam", subject: "Hi", body: "Hello" };
  assert.deepEqual(readLine(JSON.stringify(draft)), { draft });
  for (const bad of ["", "Here you go:", "null", "[1]", '{"title":"No link"}', '{"title":5,"url":"x"}'])
    assert.equal(readLine(bad), null, bad);
});

test("the same page matches, a different or unsafe one does not", () => {
  assert.equal(pageKey("https://www.a.com/x/?utm_source=q#top"), pageKey("http://a.com/x"));
  assert.notEqual(pageKey("https://a.com/x?id=1"), pageKey("https://a.com/x?id=2"));
  assert.equal(pageKey("javascript:alert(1)"), null);
  assert.equal(pageKey("not a link"), null);
});
