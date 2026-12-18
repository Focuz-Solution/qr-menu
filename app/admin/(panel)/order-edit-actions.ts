"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getTranslations } from "next-intl/server";
import { getMenuList } from "@/lib/menu";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { toCents } from "@/lib/money";
import { lineItemSelect, priceLine } from "@/lib/order-lines";
import { isEditable, isFeeEditable } from "@/lib/order-status";
import { syncOrderInGroup } from "@/lib/order-telegram";
import { MAX_ORDER_CENTS, MAX_QTY, normalizePhone } from "@/lib/orders";
import { isProvinceCode, PROVINCES } from "@/lib/provinces";
import { runningRules } from "@/lib/running-rules";
import type { ErrorCode, Result } from "@/lib/result";
import type { Product } from "@/lib/shop";
import { shopSettings } from "@/lib/shop-settings";
import type { OrderEditInput } from "./order-types";

// Admin → Orders → Edit order: fix a customer's mistake (items, prices, customer, address, fees) until the parcel
// leaves (new / confirmed / packing). Current shop only; everything the form sends is checked again here.

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MAX_LINES = 50;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
/** "" → `empty`; a valid amount → cents; anything else → NaN */
const money = (v: unknown, empty: number | null) => {
  const c = toCents(typeof v === "string" ? v : "");
  return c === null ? empty : c;
};

/** thrown inside the transaction when the order changed after the form was opened (rolls everything back) */
class Changed extends Error {}

export async function updateOrder(id: string, input: OrderEditInput): Promise<Result> {
  const me = await requireUser("orders.edit");
  const shopId = me.shop.id;
  if (!UUID.test(String(id))) return { ok: false, error: "notFound" };
  const order = await prisma.order.findFirst({
    where: { id, shopId },
    select: { status: true, updatedAt: true, totalCents: true, provinceCode: true, paymentMethod: true, items: { select: { id: true, unitPriceCents: true } } },
  });
  if (!order) return { ok: false, error: "notFound" };
  if (!isEditable(order.status)) return { ok: false, error: "orderLocked" };
  if (String(input?.updatedAt) !== order.updatedAt.toISOString()) return { ok: false, error: "orderChanged" };

  // ---- customer + address ----
  const fields: Record<string, ErrorCode> = {};
  const name = text(input.name, 80);
  const phoneRaw = text(input.phone, 30);
  const phone = normalizePhone(phoneRaw);
  const provinceCode = text(input.provinceCode, 2);
  const address = text(input.address, 300);
  const landmark = text(input.landmark, 200);
  const mapUrl = text(input.mapUrl, 500);
  const note = text(input.note, 500);
  // KHQR stays KHQR (its payment is tied to the order); staff can't switch an order to KHQR either
  const payment = order.paymentMethod === "khqr" ? "khqr" : input.payment === "bank_transfer" ? "bank_transfer" : "cod";
  if (!name) fields.name = "required";
  if (!phone) fields.phone = "badPhone";
  if (!isProvinceCode(provinceCode)) fields.province = "badProvince";
  if (!address) fields.address = "required";
  // any https link (a Google Maps link pasted by staff, or the checkout pin)
  if (mapUrl && !/^https:\/\/\S+$/.test(mapUrl)) fields.mapUrl = "badUrl";

  // ---- fees ----
  const payDriver = input.payDriver === true;
  const feeCents = payDriver ? 0 : money(input.deliveryFee, 0)!;
  const discountCents = money(input.discount, 0)!;
  if (Number.isNaN(feeCents)) fields.deliveryFee = "badPrice";
  if (Number.isNaN(discountCents)) fields.discount = "badPrice";

  // ---- lines: kept ones (by OrderItem id, once each) and products added now ----
  const lines = Array.isArray(input.lines) ? input.lines.slice(0, MAX_LINES + 1) : [];
  if (!lines.length) return { ok: false, error: "noItems" };
  if (lines.length > MAX_LINES || lines.some((l) => !Number.isInteger(l?.qty) || l.qty < 1 || l.qty > MAX_QTY)) return { ok: false, error: "invalid" };
  const saved = new Map(order.items.map((i) => [i.id, i]));
  const keptIds = lines.flatMap((l) => ("id" in l ? [String(l.id)] : []));
  if (keptIds.some((k) => !saved.has(k)) || new Set(keptIds).size !== keptIds.length) return { ok: false, error: "orderChanged" };
  const added = lines.filter((l) => !("id" in l)) as Extract<OrderEditInput["lines"][number], { slug: string }>[];
  const slugs = [...new Set(added.map((l) => String(l.slug).slice(0, 100)))];
  // products of this shop, not deleted (hidden / out of stock ones may still be added by staff)
  const products = slugs.length ? await prisma.item.findMany({ where: { shopId, slug: { in: slugs }, deletedAt: null }, select: { ...lineItemSelect, slug: true } }) : [];
  const bySlug = new Map(products.map((p) => [p.slug, p]));
  if (added.some((l) => !bySlug.has(String(l.slug)))) return { ok: false, error: "unavailable" };
  // unnamed variants are saved as "Option 2" in the shop's language, like checkout
  const tp = slugs.length ? await getTranslations({ locale: (await shopSettings(shopId)).language, namespace: "product" }) : null;

  const { sales } = await runningRules(shopId);

  let badPrice = false;
  const rows = lines.map((l) => {
    if ("id" in l) {
      const unit = money(l.price, saved.get(String(l.id))!.unitPriceCents)!;
      if (Number.isNaN(unit)) badPrice = true;
      return { kind: "kept" as const, id: String(l.id), unitPriceCents: unit, quantity: l.qty, lineTotalCents: unit * l.qty };
    }
    // today's price for this product / variant / size / quantity (same as checkout); a typed price replaces it
    const line = priceLine(bySlug.get(String(l.slug))!, l, (n) => tp!("optionN", { n }), sales);
    const unit = money(l.price, line.unitPriceCents)!;
    if (Number.isNaN(unit)) badPrice = true;
    return { kind: "added" as const, ...line, unitPriceCents: unit, lineTotalCents: unit * l.qty };
  });
  if (badPrice) fields.lines = "badPrice";
  if (Object.keys(fields).length) return { ok: false, error: "invalid", fields };

  const subtotalCents = rows.reduce((n, r) => n + r.lineTotalCents, 0);
  if (discountCents > subtotalCents + feeCents) return { ok: false, error: "invalid", fields: { discount: "discountTooBig" } };
  const totalCents = subtotalCents + feeCents - discountCents;
  // every money column holds up to ~$21.4 million: the subtotal, fee and discount too (not only the total)
  if ([totalCents, subtotalCents, feeCents, discountCents].some((c) => c > MAX_ORDER_CENTS) || rows.some((r) => r.lineTotalCents > MAX_ORDER_CENTS)) {
    return { ok: false, error: "orderTooLarge" };
  }
  const province = PROVINCES.find((p) => p.code === provinceCode)!;

  // ---- save, all at once; only if nobody changed the order since the form was loaded ----
  try {
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id, shopId, updatedAt: order.updatedAt, status: order.status },
        data: {
          customerName: name,
          customerPhone: phone!,
          customerPhoneRaw: phoneRaw,
          provinceCode,
          provinceName: province.km,
          // district / commune belonged to the old province
          ...(provinceCode !== order.provinceCode && { districtName: null, communeName: null }),
          addressLine: address,
          landmark: landmark || null,
          mapUrl: mapUrl || null,
          note: note || null,
          subtotalCents,
          deliveryFeeCents: feeCents,
          deliveryPayDriver: payDriver,
          discountCents,
          totalCents,
          paymentMethod: payment,
          // set here, not left to Prisma: the next edit's "changed since?" check compares this time
          updatedAt: new Date(),
        },
      });
      if (!count) throw new Changed();
      await tx.orderItem.deleteMany({ where: { orderId: id, id: { notIn: keptIds } } });
      for (const r of rows) {
        if (r.kind === "kept") {
          await tx.orderItem.update({ where: { id: r.id }, data: { unitPriceCents: r.unitPriceCents, quantity: r.quantity, lineTotalCents: r.lineTotalCents } });
        }
      }
      const fresh = rows.flatMap((r) => (r.kind === "added" ? [{ orderId: id, itemId: r.itemId, name: r.name, variant: r.variant, imageUrl: r.imageUrl, unitPriceCents: r.unitPriceCents, quantity: r.quantity, lineTotalCents: r.lineTotalCents }] : []));
      if (fresh.length) await tx.orderItem.createMany({ data: fresh });
      await tx.orderEvent.create({ data: { orderId: id, type: "edited", actorUserId: me.id, payload: { fromCents: order.totalCents, toCents: totalCents } } });
    });
  } catch (cause) {
    if (cause instanceof Changed) return { ok: false, error: "orderChanged" };
    console.error("[orders] edit failed:", cause);
    return { ok: false, error: "server" };
  }

  // the order's message in the shop's Telegram group shows the new items and total (never fails the save)
  after(() => syncOrderInGroup(id));
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/**
 * Quick "Adjust delivery fee" on the order page (a big / heavy parcel costs more to send): only the fee changes and the
 * total follows. Allowed until the order is delivered or cancelled. `fee` = dollars as typed ("" = free).
 */
export async function setDeliveryFee(id: string, input: { updatedAt: string; fee: string; payDriver: boolean }): Promise<Result> {
  const me = await requireUser("orders.edit");
  const shopId = me.shop.id;
  if (!UUID.test(String(id))) return { ok: false, error: "notFound" };
  const order = await prisma.order.findFirst({
    where: { id, shopId },
    select: { status: true, updatedAt: true, subtotalCents: true, discountCents: true, deliveryFeeCents: true, deliveryPayDriver: true, totalCents: true },
  });
  if (!order) return { ok: false, error: "notFound" };
  if (!isFeeEditable(order.status)) return { ok: false, error: "orderLocked" };
  if (String(input?.updatedAt) !== order.updatedAt.toISOString()) return { ok: false, error: "orderChanged" };

  const payDriver = input.payDriver === true;
  const feeCents = payDriver ? 0 : money(input.fee, 0)!;
  if (Number.isNaN(feeCents)) return { ok: false, error: "invalid", fields: { deliveryFee: "badPrice" } };
  if (order.discountCents > order.subtotalCents + feeCents) return { ok: false, error: "invalid", fields: { deliveryFee: "discountTooBig" } };
  const totalCents = order.subtotalCents + feeCents - order.discountCents;
  if (feeCents > MAX_ORDER_CENTS || totalCents > MAX_ORDER_CENTS) return { ok: false, error: "orderTooLarge" };
  if (feeCents === order.deliveryFeeCents && payDriver === order.deliveryPayDriver) return { ok: true };

  try {
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id, shopId, updatedAt: order.updatedAt, status: order.status },
        data: { deliveryFeeCents: feeCents, deliveryPayDriver: payDriver, totalCents, updatedAt: new Date() },
      });
      if (!count) throw new Changed();
      // history: the fee before → after (null = the customer pays the driver)
      await tx.orderEvent.create({
        data: {
          orderId: id,
          type: "deliveryFee",
          actorUserId: me.id,
          payload: { fromCents: order.deliveryPayDriver ? null : order.deliveryFeeCents, toCents: payDriver ? null : feeCents },
        },
      });
    });
  } catch (cause) {
    if (cause instanceof Changed) return { ok: false, error: "orderChanged" };
    console.error("[orders] delivery fee change failed:", cause);
    return { ok: false, error: "server" };
  }

  after(() => syncOrderInGroup(id));
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** the shop's products for "Add product" (loaded when the editor opens, not with every order page) */
export async function editProducts(): Promise<Result<Product[]>> {
  const { shop } = await requireUser("orders.edit");
  return { ok: true, data: (await getMenuList(shop.id)).products };
}
