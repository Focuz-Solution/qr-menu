import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { prisma } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import { syncOrderInGroup } from "@/lib/order-telegram";
import { verifyPayluySignature } from "@/lib/payluy-signature";

// Payluy webhook (POST /api/payluy; set this address + its signing secret in the Payluy dashboard).
// The only place an order becomes paid by KHQR: the payment page and its redirect are never trusted.
//   payment.completed → paid (also late: settled_late after "expired") · payment.reversed → refunded
// Signature checked on the raw body BEFORE parsing; each event id handled once (Payluy retries resend it);
// answers within a few ms — the Telegram group message is updated after the answer.

type PayluyWebhook = {
  id?: unknown;
  type?: unknown;
  data?: { payment?: { id?: unknown; status?: unknown; amount?: unknown; reference_id?: unknown; settled_late?: unknown } };
};

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** "12.50" → 1250 (null when not a money string) */
const cents = (v: unknown) => (typeof v === "string" && /^\d+(\.\d{1,2})?$/.test(v) ? Math.round(Number(v) * 100) : typeof v === "number" ? Math.round(v * 100) : null);

export async function POST(request: Request) {
  const raw = await request.text();
  if (!verifyPayluySignature(process.env.PAYLUY_WEBHOOK_SECRET ?? "", request.headers.get("x-webhook-signature"), raw)) {
    return new Response(null, { status: 401 });
  }
  let event: PayluyWebhook;
  try {
    event = JSON.parse(raw) as PayluyWebhook;
  } catch {
    return new Response(null, { status: 400 });
  }
  const eventId = typeof event.id === "string" ? event.id.slice(0, 100) : "";
  const type = typeof event.type === "string" ? event.type.slice(0, 60) : "";
  if (!eventId || !type) return new Response(null, { status: 400 });

  const p = event.data?.payment;
  const paymentId = typeof p?.id === "string" ? p.id.slice(0, 100) : null;
  const reference = typeof p?.reference_id === "string" && UUID.test(p.reference_id) ? p.reference_id : null;

  let changedOrder: string | null = null;
  try {
    await prisma.$transaction(async (tx) => {
      // dedupe first: a retry of an event already handled stops here (unique id → P2002 below)
      await tx.payluyEvent.create({ data: { id: eventId, type } });
      if ((type !== "payment.completed" && type !== "payment.reversed") || !paymentId) return;

      // the order: by the payment id saved at checkout, else by our order id sent as reference_id (KHQR orders only)
      const order = await tx.order.findFirst({
        where: { paymentMethod: "khqr", OR: [{ payluyPaymentId: paymentId }, ...(reference ? [{ id: reference }] : [])] },
        select: { id: true, paymentStatus: true, totalCents: true },
      });
      if (!order) {
        console.error("[payluy] no order for payment", paymentId, reference);
        return;
      }
      await tx.payluyEvent.update({ where: { id: eventId }, data: { orderId: order.id } });

      const to = type === "payment.completed" ? "paid" : "refunded";
      if (order.paymentStatus === to) return;
      const amountCents = cents(p?.amount);
      await tx.order.update({
        where: { id: order.id },
        data: { paymentStatus: to, payluyPaymentId: paymentId, ...(to === "paid" && { paidAt: new Date() }) },
      });
      // the order's history: "Payment: Paid" (+ amount received, and whether it came in after the code expired)
      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          type: "payment",
          payload: { to, via: "khqr", amountCents, settledLate: p?.settled_late === true, ...(amountCents !== null && amountCents !== order.totalCents && { mismatch: true }) },
        },
      });
      if (amountCents !== null && to === "paid" && amountCents !== order.totalCents) {
        console.warn("[payluy] paid amount differs from the order total", order.id, amountCents, order.totalCents);
      }
      changedOrder = order.id;
    });
  } catch (cause) {
    // the same event again (Payluy retry): already handled → 200 so it stops retrying
    if (cause instanceof Prisma.PrismaClientKnownRequestError && cause.code === "P2002") return new Response(null, { status: 200 });
    console.error("[payluy] webhook failed:", cause);
    // non-2xx → Payluy retries later (nothing was saved: the transaction rolled back)
    return new Response(null, { status: 500 });
  }

  if (changedOrder) {
    const id = changedOrder;
    // the group message shows "Paid"; Admin → Orders shows it at once
    after(() => syncOrderInGroup(id).catch((e) => console.error("[payluy] telegram sync failed:", e)));
    revalidatePath("/admin", "layout");
  }
  return new Response(null, { status: 200 });
}
