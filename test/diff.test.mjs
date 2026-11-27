// The review sheet's proof marks: word-level differences between two texts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { diffWords, tally } from "../src/studio/diff.ts";

const marks = (a, b) => diffWords(a, b).map((p) => (p.kind === "same" ? p.text : p.kind === "del" ? `[-${p.text}]` : `{+${p.text}}`)).join("");

test("a replacement is marked as a deletion followed by an insertion, word by word", () => {
  assert.equal(marks("The quick brown fox jumps.", "The slow brown fox leaps over."), "The [-quick]{+slow} brown fox [-jumps]{+leaps over}.");
  assert.deepEqual(tally(diffWords("The quick brown fox jumps.", "The slow brown fox leaps over.")), { ins: 3, del: 2 });
});

test("punctuation stays put when a word is added beside it", () => {
  assert.equal(marks("Hello, World", "Hello again, World"), "Hello{+ again}, World");
});

test("empty and unchanged texts", () => {
  assert.equal(marks("", "new text"), "{+new text}");
  assert.equal(marks("old text", ""), "[-old text]");
  assert.equal(marks("same", "same"), "same");
});

test("a long document with one change in the middle is marked at that change only", () => {
  const words = Array.from({ length: 20000 }, (_, i) => `w${i}`);
  const before = words.join(" ");
  const after = [...words.slice(0, 10000), "inserted", ...words.slice(10000)].join(" ");
  const pieces = diffWords(before, after);
  assert.deepEqual(tally(pieces), { ins: 1, del: 0 });
  assert.equal(pieces.length, 3);
});
