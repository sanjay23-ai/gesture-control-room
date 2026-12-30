import assert from "node:assert/strict";
import { test } from "node:test";
import { isAddress } from "../lib/address.ts";
import { buildRaw } from "../lib/mail.ts";

const decode = (raw: string) => Buffer.from(raw, "base64url").toString();

test("only single plain addresses are accepted", () => {
  assert.ok(isAddress("sam.lee+news@mail.example.co.uk"));
  for (const bad of ["", "sam", "a@b", "a@b.com, c@d.com", "Sam <a@b.com>", "a@b.com\r\nBcc: x@y.com", "a@b.com\n"])
    assert.equal(isAddress(bad), false, JSON.stringify(bad));
});

test("a message keeps its text and cannot gain extra headers", () => {
  const subject = "Café plans\r\nBcc: x@y.com " + "é".repeat(60);
  const text = decode(buildRaw({ to: "a@b.com", subject, body: "Hi,\nBcc: no\n£5" }));
  const [head, body] = text.split("\r\n\r\n");
  const names = head.replace(/\r\n /g, "").split("\r\n").map((l) => l.split(":")[0]);
  assert.deepEqual(names, ["To", "Subject", "MIME-Version", "Content-Type", "Content-Transfer-Encoding"]);
  const words = [...head.matchAll(/=\?UTF-8\?B\?(.*?)\?=/g)];
  assert.ok(words.every((w) => w[0].length <= 75));
  assert.equal(words.map((w) => Buffer.from(w[1], "base64").toString()).join(""), subject.replace(/\s+/g, " "));
  assert.equal(Buffer.from(body, "base64").toString(), "Hi,\r\nBcc: no\r\n£5");
  assert.throws(() => buildRaw({ to: "a@b.com\r\nBcc: x@y.com", subject: "s", body: "b" }));
});
