import { createHmac, timingSafeEqual } from "node:crypto";

// Payluy webhook signature (header X-Webhook-Signature: "t=<unix seconds>,v1=<hex>").
// v1 = hex HMAC-SHA256(secret, "<t>." + the RAW request body), compared in constant time; older than 5 minutes = rejected.
// Plain Node only (no Next / database), so lib/payluy-signature.test.ts can run it on its own.

/** how old (or how far in the future) a signed request may be, in seconds */
export const MAX_AGE_SECONDS = 300;

/** the v1 signature Payluy would send for this body at this time */
export function signPayluy(secret: string, timestamp: number | string, rawBody: string) {
  return createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
}

/** true only when the header is well formed, recent, and signed with `secret` over exactly `rawBody` */
export function verifyPayluySignature(secret: string, header: string | null, rawBody: string, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  if (!secret || !header) return false;
  const parts = new Map<string, string[]>();
  for (const piece of header.split(",")) {
    const i = piece.indexOf("=");
    if (i < 1) continue;
    const k = piece.slice(0, i).trim();
    parts.set(k, [...(parts.get(k) ?? []), piece.slice(i + 1).trim()]);
  }
  const t = parts.get("t")?.[0];
  if (!t || !/^\d{1,12}$/.test(t)) return false;
  if (Math.abs(nowSeconds - Number(t)) > MAX_AGE_SECONDS) return false;
  const expected = Buffer.from(signPayluy(secret, t, rawBody), "hex");
  // any v1 that matches (a secret being rotated may send two)
  return (parts.get("v1") ?? []).some((v) => {
    if (!/^[0-9a-f]{64}$/i.test(v)) return false;
    const got = Buffer.from(v, "hex");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}
