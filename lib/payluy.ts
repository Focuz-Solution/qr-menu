import "server-only";
import { prisma } from "@/lib/db";
import type { ErrorCode } from "@/lib/result";

// Payluy KHQR (https://payluy-silk.vercel.app): the customer scans a KHQR code and the money goes straight to the
// shop's bank account (Payluy never holds it). One app key for every shop; each shop's own merchant id
// (Admin → Settings → Online payment) says whose account it goes to.
// Env (server only, never in the database or the browser): PAYLUY_API_KEY (ck_live_…), PAYLUY_WEBHOOK_SECRET (whsec_…).
// The webhook (app/api/payluy/route.ts) is the only thing that marks an order paid.

const BASE = "https://payluy-backend.up.railway.app";

/** the server has both Payluy env values (else KHQR can't be turned on or offered) */
export const payluyReady = () => !!process.env.PAYLUY_API_KEY && !!process.env.PAYLUY_WEBHOOK_SECRET;

export type PayluyStatus = "pending" | "scanned" | "paid" | "expired" | "superseded" | "reversed" | "failed";
export type PayluyPayment = {
  id: string;
  status: PayluyStatus;
  /** "12.50" */
  amount: string;
  currency: string;
  reference_id: string | null;
  checkout_url: string;
  expires_at: string | null;
};

/** an error answer from Payluy: branch on `code` (never on the message) */
export class PayluyError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(`[payluy] ${status} ${code}: ${message}`);
  }
}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const key = process.env.PAYLUY_API_KEY;
  if (!key) throw new PayluyError(0, "not_configured", "PAYLUY_API_KEY is not set");
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, ...(body !== undefined && { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as (T & { error?: string; message?: string }) | null;
  if (!res.ok || !json) throw new PayluyError(res.status, json?.error ?? "bad_response", json?.message ?? res.statusText);
  return json;
}

/** a new payment; the same idempotency key (= the order id) always returns the same payment, never a second one */
export const createPayment = (p: { amountCents: number; orderId: string; merchant: string; metadata?: Record<string, string> }) =>
  call<PayluyPayment>("POST", "/v1/payments", {
    // a number in dollars, 2 decimals at most
    amount: Number((p.amountCents / 100).toFixed(2)),
    reference_id: p.orderId,
    idempotency_key: p.orderId,
    merchant: p.merchant,
    metadata: p.metadata ?? {},
  });

export const getPayment = (id: string) => call<PayluyPayment>("GET", `/v1/payments/${encodeURIComponent(id)}`);

/** a new code for an expired / failed payment */
export const reissuePayment = (id: string) => call<PayluyPayment>("POST", `/v1/payments/${encodeURIComponent(id)}/reissue`);

/** Payluy's error code → the message the customer sees (keys of `errors` in messages) */
function errorFor(e: unknown): ErrorCode {
  if (e instanceof PayluyError) {
    if (e.code === "amount_too_low") return "payAmountTooLow";
    if (e.code === "amount_too_high") return "payAmountTooHigh";
    if (e.code === "payment_link_disabled" || e.code === "not_configured" || e.code === "store_required_or_merchant_required" || e.status === 401) return "paymentUnavailable";
  }
  return "paymentFailed";
}

export type PayStart = { paid: true } | { paid: false; checkoutUrl: string } | { paid: false; error: ErrorCode };

/**
 * The KHQR payment box for an order: reuses the order's payment while it is still open, asks for a new code when it
 * expired / failed, else creates it (idempotency key = order id → never two payments for one order, from any device).
 * Saves the payment id on the order so the webhook finds it. Never marks anything paid (only the webhook does).
 */
export async function startPayment(orderId: string): Promise<PayStart> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, shopId: true, orderNo: true, status: true, totalCents: true, paymentMethod: true, paymentStatus: true, payluyPaymentId: true },
  });
  if (!order || order.paymentMethod !== "khqr" || order.status === "cancelled") return { paid: false, error: "paymentUnavailable" };
  if (order.paymentStatus !== "unpaid") return { paid: true };
  const settings = await prisma.shopSettings.findUnique({ where: { shopId: order.shopId }, select: { khqrEnabled: true, payluyMerchant: true } });
  if (!payluyReady() || !settings?.khqrEnabled || !settings.payluyMerchant) return { paid: false, error: "paymentUnavailable" };

  try {
    let payment = order.payluyPaymentId
      ? await getPayment(order.payluyPaymentId)
      : await createPayment({ amountCents: order.totalCents, orderId: order.id, merchant: settings.payluyMerchant, metadata: { order_no: order.orderNo } });
    if (payment.status === "paid") return { paid: true }; // the webhook marks the order (it may be on its way)
    if (payment.status === "expired" || payment.status === "failed" || payment.status === "superseded") payment = await reissuePayment(payment.id);
    if (payment.id !== order.payluyPaymentId) {
      await prisma.order.update({ where: { id: order.id }, data: { payluyPaymentId: payment.id } });
    }
    return { paid: false, checkoutUrl: payment.checkout_url };
  } catch (cause) {
    console.error("[payluy] start payment failed:", order.orderNo, cause);
    return { paid: false, error: errorFor(cause) };
  }
}
