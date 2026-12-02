"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { parseGift } from "@/lib/price-rules";
import { deleteImageIfUnused, imageKey } from "@/lib/r2";
import type { ErrorCode, Result } from "@/lib/result";

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MAX_PRODUCTS = 10_000;

/** the gifts this shop's price rules give */
async function usedGifts(shopId: string) {
  const rules = await prisma.priceRule.findMany({ where: { shopId, type: "free_gift" }, select: { type: true, config: true } });
  return new Set(rules.map((r) => parseGift(r.type, r.config)?.giftId));
}

/** products turned on / off as a gift (product ids); returns the new gifts' ids. One used by a price rule can't be turned off. */
export async function saveGiftProducts(input: { on: string[]; off: string[] }): Promise<Result<{ ids: string[] }>> {
  const { shop } = await requireUser("menu.edit");
  const clean = (ids: unknown) => [...new Set(Array.isArray(ids) ? ids : [])].filter((id): id is string => typeof id === "string" && UUID.test(id)).slice(0, MAX_PRODUCTS);
  const [items, off, used] = await Promise.all([
    prisma.item.findMany({ where: { shopId: shop.id, id: { in: clean(input?.on) }, deletedAt: null, gift: null }, select: { id: true, name: true } }),
    prisma.gift.findMany({ where: { shopId: shop.id, itemId: { in: clean(input?.off) } }, select: { id: true } }),
    usedGifts(shop.id),
  ]);
  if (off.some((g) => used.has(g.id))) return { ok: false, error: "giftInUse" };
  await prisma.$transaction([
    prisma.gift.deleteMany({ where: { shopId: shop.id, id: { in: off.map((g) => g.id) } } }),
    prisma.gift.createMany({ data: items.map((i) => ({ shopId: shop.id, itemId: i.id, name: i.name.slice(0, 80) })), skipDuplicates: true }),
  ]);
  const added = await prisma.gift.findMany({ where: { shopId: shop.id, itemId: { in: items.map((i) => i.id) } }, select: { id: true } });
  revalidatePath("/admin", "layout");
  return { ok: true, data: { ids: added.map((g) => g.id) } };
}

type GiftInput = { name: string; image: string };

/** add a gift (id = null) or change one; returns its id */
export async function saveGift(id: string | null, input: GiftInput): Promise<Result<{ id: string }>> {
  const { shop } = await requireUser("menu.edit");
  const fields: Record<string, ErrorCode> = {};
  const name = typeof input?.name === "string" ? input.name.trim().slice(0, 80) : "";
  const image = typeof input?.image === "string" ? input.image : "";
  if (!name) fields.name = "required";
  if (image && !imageKey(image)) fields.image = "badImage"; // only photos uploaded here
  if (Object.keys(fields).length) return { ok: false, error: "invalid", fields };

  const data = { name, imageUrl: image || null };
  if (id === null) {
    const gift = await prisma.gift.create({ data: { ...data, shopId: shop.id }, select: { id: true } });
    revalidatePath("/admin", "layout");
    return { ok: true, data: gift };
  }
  const old = UUID.test(String(id)) ? await prisma.gift.findFirst({ where: { id, shopId: shop.id, itemId: null }, select: { imageUrl: true } }) : null; // a product is changed in Menu
  if (!old) return { ok: false, error: "notFound" };
  const { count } = await prisma.gift.updateMany({ where: { id, shopId: shop.id, itemId: null }, data });
  if (!count) return { ok: false, error: "notFound" };
  if (old.imageUrl !== data.imageUrl) await deleteImageIfUnused(old.imageUrl);
  revalidatePath("/admin", "layout");
  return { ok: true, data: { id } };
}

/** delete, unless a price rule still gives it */
export async function deleteGift(id: string): Promise<Result> {
  const { shop } = await requireUser("menu.edit");
  const gift = UUID.test(String(id)) ? await prisma.gift.findFirst({ where: { id, shopId: shop.id }, select: { imageUrl: true } }) : null;
  if (!gift) return { ok: false, error: "notFound" };
  if ((await usedGifts(shop.id)).has(id)) return { ok: false, error: "giftInUse" };
  await prisma.gift.deleteMany({ where: { id, shopId: shop.id } });
  await deleteImageIfUnused(gift.imageUrl);
  revalidatePath("/admin", "layout");
  return { ok: true };
}
