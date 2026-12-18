import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { PaymentStatus } from "@/lib/generated/prisma/enums";
import type { AdminOrder, AdminOrderRow } from "./order-types";

// What the Orders list and the order page load for each order, and how it's sent to the browser.
export const orderInclude = {
  items: true,
  events: { orderBy: { createdAt: "asc" }, include: { actorUser: { select: { name: true } } } },
} satisfies Prisma.OrderInclude;

/** an "edited" history entry's { fromCents, toCents }, or null for an unexpected payload */
function editTotals(payload: unknown) {
  const p = (payload ?? {}) as { fromCents?: unknown; toCents?: unknown };
  return Number.isInteger(p.fromCents) && Number.isInteger(p.toCents) ? { from: p.fromCents as number, to: p.toCents as number } : null;
}

/** a "deliveryFee" history entry's fee before → after (cents; null = the customer pays the driver) */
function feeChange(payload: unknown) {
  const p = (payload ?? {}) as { fromCents?: unknown; toCents?: unknown };
  const ok = (v: unknown) => v === null || Number.isInteger(v);
  return ok(p.fromCents) && ok(p.toCents) ? { from: p.fromCents as number | null, to: p.toCents as number | null } : null;
}

type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

/** the Orders list loads only these columns (no events, no address, just item quantities) */
export const orderListSelect = {
  id: true,
  orderNo: true,
  status: true,
  createdAt: true,
  customerName: true,
  customerPhone: true,
  provinceName: true,
  totalCents: true,
  paymentMethod: true,
  paymentStatus: true,
  items: { select: { quantity: true } },
} satisfies Prisma.OrderSelect;

export const toAdminOrderRow = ({ items, ...o }: Prisma.OrderGetPayload<{ select: typeof orderListSelect }>): AdminOrderRow => ({
  ...o,
  itemCount: items.reduce((n, i) => n + i.quantity, 0),
});

export const toAdminOrder = (o: OrderRow): AdminOrder => ({
    id: o.id,
    orderNo: o.orderNo,
    status: o.status,
    createdAt: o.createdAt,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    customerTelegram: o.customerTelegram,
    customerTelegramName: o.customerTelegramName,
    telegramLinked: o.customerChatId !== null,
    provinceName: o.provinceName,
    districtName: o.districtName,
    communeName: o.communeName,
    addressLine: o.addressLine,
    landmark: o.landmark,
    mapUrl: o.mapUrl,
    note: o.note,
    deliveryZoneName: o.deliveryZoneName,
    subtotalCents: o.subtotalCents,
    deliveryFeeCents: o.deliveryFeeCents,
    deliveryPayDriver: o.deliveryPayDriver,
    discountCents: o.discountCents,
    totalCents: o.totalCents,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    cancelReason: o.cancelReason,
    updatedAt: o.updatedAt.toISOString(),
    provinceCode: o.provinceCode,
    items: o.items.map((i) => ({
      id: i.id,
      name: i.name,
      variant: i.variant,
      imageUrl: i.imageUrl,
      unitPriceCents: i.unitPriceCents,
      quantity: i.quantity,
      lineTotalCents: i.lineTotalCents,
      itemId: i.itemId,
    })),
    events: o.events.map((e) => ({
      id: e.id,
      type: e.type,
      toStatus: e.toStatus,
      // a payment change: the new payment status
      payment: e.type === "payment" ? ((e.payload as { to?: PaymentStatus } | null)?.to ?? null) : null,
      // an edit (Edit order): the total before and after
      edit: e.type === "edited" ? editTotals(e.payload) : null,
      // a quick delivery fee change: the fee before and after
      fee: e.type === "deliveryFee" ? feeChange(e.payload) : null,
      createdAt: e.createdAt,
      // who: the staff member, else the Telegram user, else "KHQR" for a payment received through the Payluy webhook
      actor:
        e.actorUser?.name ??
        (e.actorTelegram as { username?: string } | null)?.username ??
        ((e.payload as { via?: unknown } | null)?.via === "khqr" ? "KHQR" : null),
    })),
});
