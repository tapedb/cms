// The studio asks the claim route once, however many requests want a token at once.
import { test } from "node:test";
import assert from "node:assert/strict";
import { claimCache } from "../src/studio/claims.ts";

function route() {
  const calls = { count: 0 };
  let release;
  const fetchClaim = () => {
    calls.count += 1;
    return new Promise((resolve) => {
      release = () => resolve({ token: `t${calls.count}`, expiresIn: 300 });
    });
  };
  return { calls, fetchClaim, release: () => release() };
}

test("50 requests at once share one claim", async () => {
  const r = route();
  const claims = claimCache(r.fetchClaim);
  const waiting = Array.from({ length: 50 }, () => claims.token());
  r.release();
  const tokens = await Promise.all(waiting);
  assert.equal(r.calls.count, 1);
  assert.deepEqual(new Set(tokens), new Set(["t1"]));
  assert.equal(await claims.token(), "t1", "kept for the next request");
  assert.equal(r.calls.count, 1);
});

test("a claim is renewed once, 30 seconds before it expires", async () => {
  let clock = 0;
  const r = route();
  const claims = claimCache(r.fetchClaim, () => clock);
  claims.keep({ token: "first", expiresIn: 300 });
  clock = 269_000;
  assert.equal(await claims.token(), "first");
  clock = 270_000;
  const renewing = Array.from({ length: 20 }, () => claims.token());
  r.release();
  assert.deepEqual(new Set(await Promise.all(renewing)), new Set(["t1"]));
  assert.equal(r.calls.count, 1);
});

test("a failed claim is not kept, and the next request tries again", async () => {
  let fail = true;
  let count = 0;
  const claims = claimCache(async () => {
    count += 1;
    if (fail) throw new Error("rate_limited");
    return { token: "ok", expiresIn: 300 };
  });
  await assert.rejects(Promise.all([claims.token(), claims.token(), claims.token()]), /rate_limited/);
  assert.equal(count, 1, "the three waited on one attempt");
  fail = false;
  assert.equal(await claims.token(), "ok");
  assert.equal(count, 2);
});

test("a route that gives no lifetime is asked again after 30 seconds", async () => {
  let clock = 0;
  let count = 0;
  const claims = claimCache(async () => ({ token: `t${++count}` }), () => clock);
  assert.equal(await claims.token(), "t1");
  clock = 29_000;
  assert.equal(await claims.token(), "t1");
  clock = 30_000;
  assert.equal(await claims.token(), "t2");
});
