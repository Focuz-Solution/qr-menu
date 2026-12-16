// Run: npm run test:payluy  (Node's built-in test runner through tsx; no test library)
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { verifyPayluySignature } from "./payluy-signature";

const secret = "whsec_test_123";
const t = 1765000000;
const body = '{"id":"evt_1","type":"payment.completed","data":{"payment":{"id":"pay_1","amount":"12.50"}}}';
// computed independently of the code under test
const v1 = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");

test("accepts a valid signature", () => {
  assert.equal(verifyPayluySignature(secret, `t=${t},v1=${v1}`, body, t), true);
});

test("accepts it within 5 minutes either way, and with spaces / an extra v1", () => {
  assert.equal(verifyPayluySignature(secret, `t=${t}, v1=${v1}`, body, t + 300), true);
  assert.equal(verifyPayluySignature(secret, `t=${t},v1=${"0".repeat(64)},v1=${v1}`, body, t - 300), true);
});

test("rejects an old or future timestamp", () => {
  assert.equal(verifyPayluySignature(secret, `t=${t},v1=${v1}`, body, t + 301), false);
  assert.equal(verifyPayluySignature(secret, `t=${t},v1=${v1}`, body, t - 301), false);
});

test("rejects a changed body, a wrong secret, a changed timestamp", () => {
  assert.equal(verifyPayluySignature(secret, `t=${t},v1=${v1}`, body.replace("12.50", "1.00"), t), false);
  assert.equal(verifyPayluySignature("whsec_other", `t=${t},v1=${v1}`, body, t), false);
  assert.equal(verifyPayluySignature(secret, `t=${t + 1},v1=${v1}`, body, t + 1), false);
});

test("rejects missing or malformed headers", () => {
  for (const header of [null, "", `v1=${v1}`, `t=${t}`, `t=abc,v1=${v1}`, `t=${t},v1=xyz`, `t=${t},v1=${v1.slice(0, 63)}`]) {
    assert.equal(verifyPayluySignature(secret, header, body, t), false, String(header));
  }
  assert.equal(verifyPayluySignature("", `t=${t},v1=${v1}`, body, t), false);
});
