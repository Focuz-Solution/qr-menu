"use server";

import { randomUUID } from "node:crypto";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { revalidateShop } from "@/lib/revalidate-shop";
import { prisma } from "@/lib/db";
import { toCents, type DiscountType, salePrice } from "@/lib/money";
import { Badge } from "@/lib/generated/prisma/enums";
import type { ErrorCode, Result } from "@/lib/result";
import { deleteImageIfUnused, imageKey } from "@/lib/r2";
import { cleanRichInput } from "@/lib/rich-text";
import { variantIdAt, tiersById } from "@/lib/variants";
import { youtubeId } from "@/lib/youtube";
import type { ItemInput } from "./types";

// Menu admin (plan/api.md → Menu, plan/business-rules.md 1–11). Owner/admin + staff only; every query is limited to the current shop.

// refreshes the admin list and this shop's pages (they read the menu from the database); other shops stay cached
const changed = async () => revalidateShop((await requireUser()).shop.id);

/** "Lash lift kit (small)" → "lash-lift-kit-small"; Khmer-only names give "" → caller falls back */
function slugify(text: string) {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
}

/** slug from the name, made unique with -2, -3 … (rule 5: never changes after creation) */
async function uniqueSlug(name: string, fallback: string, taken: (slug: string) => Promise<unknown>) {
  const root = slugify(name) || `${fallback}-${crypto.randomUUID().slice(0, 6)}`;
  for (let n = 1; ; n++) {
    const slug = n === 1 ? root : `${root}-${n}`;
    if (!(await taken(slug))) return slug;
  }
}

// ---------- categories ----------

/** New category named "ប្រភេទថ្មី" / "New category" (admin's language); the admin renames it afterwards. Hidden until shown (rule 2). */
export async function createCategory(): Promise<Result<{ id: string }>> {
  const { shop } = await requireUser("menu.edit");
  const name = (await getTranslations("admin.menu"))("newCategoryName");
  // "New category" in the admin's language goes in that language's name
  const en = (await getLocale()) === "en";
  const slug = await uniqueSlug(name, "cat", (s) => prisma.category.findUnique({ where: { shopId_slug: { shopId: shop.id, slug: s } } }));
  const last = await prisma.category.aggregate({ where: { shopId: shop.id }, _max: { sortOrder: true } });
  const { id } = await prisma.category.create({
    data: { shopId: shop.id, slug, name: en ? "" : name, nameEn: en ? name : "", isVisible: false, sortOrder: (last._max.sortOrder ?? -1) + 1 },
  });
  await changed();
  return { ok: true, data: { id } };
}

/** rename (Khmer + English name, sent together: either may be empty, not both) and/or show or hide */
export async function updateCategory(id: string, patch: { name?: string; nameEn?: string; isVisible?: boolean }): Promise<Result> {
  const { shop } = await requireUser("menu.edit");
  const renaming = patch.name !== undefined || patch.nameEn !== undefined;
  const name = renaming ? String(patch.name ?? "").trim() : undefined;
  const nameEn = renaming ? String(patch.nameEn ?? "").trim() : undefined;
  if (renaming && (!(name || nameEn) || name!.length > 80 || nameEn!.length > 80)) return { ok: false, error: "invalid", fields: { name: "required" } };
  const isVisible = patch.isVisible === undefined ? undefined : patch.isVisible === true;

  const { count } = await prisma.category.updateMany({
    where: { id, shopId: shop.id },
    data: { name, nameEn, isVisible },
  });
  if (!count) return { ok: false, error: "notFound" };
  await changed();
  return { ok: true };
}

/** full new order of all categories (rule 1) */
export async function reorderCategories(ids: string[]): Promise<Result> {
  const { shop } = await requireUser("menu.edit");
  // every id must be one of this shop's categories (so the updates below can't touch another shop)
  const all = await prisma.category.findMany({ where: { shopId: shop.id }, select: { id: true } });
  if (ids.length !== all.length || new Set(ids).size !== ids.length || !all.every((c) => ids.includes(c.id))) {
    return { ok: false, error: "invalid" };
  }
  await prisma.$transaction(ids.map((id, i) => prisma.category.update({ where: { id }, data: { sortOrder: i } })));
  await changed();
  return { ok: true };
}

/** only when it has no products (rule 3); deleted products still pointing at it are removed for good */
/** deletes the category and all its products (rule 3); old orders keep their own copy of names/prices */
export async function deleteCategory(id: string): Promise<Result> {
  const { shop } = await requireUser("menu.edit");
  const [, { count }] = await prisma.$transaction([
    prisma.item.deleteMany({ where: { categoryId: id, shopId: shop.id } }),
    prisma.category.deleteMany({ where: { id, shopId: shop.id } }),
  ]);
  if (!count) return { ok: false, error: "notFound" };
  await changed();
  return { ok: true };
}

// ---------- products ----------

/** create (id = null) or edit a product (rules 5–8) */
export async function saveItem(id: string | null, input: ItemInput): Promise<Result<{ id: string }>> {
  const { shop } = await requireUser("menu.edit");
  const fields: Record<string, ErrorCode> = {};
  const name = input.name.trim();
  const originalCents = toCents(input.price);
  const discountType: DiscountType = input.discountType === "amount" ? "amount" : "percent";
  // "sale" is no longer a badge choice — the discount itself shows the Sale pill
  const badge = Object.hasOwn(Badge, input.badge) && input.badge !== "sale" ? (input.badge as Badge) : null;
  // up to 30 variants; own price optional, else the product price applies (rule 8). The product discount is not applied to it.
  // `asked`: the id the form loaded it with (checked against the saved variants below, else it gets a new one)
  const asked = (Array.isArray(input.variants) ? input.variants : []).slice(0, 30).map((v) => String(v?.id ?? "").slice(0, 64));
  const typed = (Array.isArray(input.variants) ? input.variants : []).slice(0, 30).map((v) => ({
    label: String(v?.label ?? "").trim().slice(0, 80),
    image: String(v?.image ?? "").trim(),
    priceCents: toCents(String(v?.price ?? "")) ?? undefined,
    code: String(v?.code ?? "").trim().slice(0, 40) || undefined,
  }));
  // ticked sizes (Admin → Sizes): own price optional, else the product price; checked against this shop's sizes below
  const sizes = (Array.isArray(input.sizes) ? input.sizes : []).slice(0, 30).map((x) => ({
    sizeId: String(x?.sizeId ?? ""),
    priceCents: toCents(String(x?.price ?? "")),
  }));
  if (sizes.some((x) => Number.isNaN(x.priceCents))) fields.sizes = "badPrice";
  // more photos (not tied to a variant): up to 10, kept with or without variants
  const gallery = (Array.isArray(input.gallery) ? input.gallery : []).slice(0, 10).map((u) => String(u ?? "").trim());
  if (typed.some((v) => !v.image)) fields.variants = "variantPhoto";
  else if (typed.some((v) => Number.isNaN(v.priceCents))) fields.variants = "badPrice";
  // image rows: main photo first, then the variant photos, then the more photos last (cart, checkout and photo clean-up read these rows)
  const images = [...new Set([String(input.image ?? "").trim(), ...typed.map((v) => v.image), ...gallery].filter(Boolean))];

  if (!name || name.length > 200) fields.name = "required";
  // description: the editor's JSON, cleaned to what the shop can show (lib/rich-text.ts); plain text is kept as is
  const description = cleanRichInput(String(input.description ?? ""));
  if (description.length > 20000) fields.description = "invalid";
  // a YouTube link (or nothing): only its video id is kept
  const youtube = String(input.youtube ?? "").trim().slice(0, 300);
  const video = youtube ? youtubeId(youtube) : null;
  if (youtube && !video) fields.youtube = "badYoutube";
  // the product being edited, the chosen category and the ticked sizes (all of this shop), in one round trip
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  // more categories it also shows under: each once, never the main one, at most 30
  const extraIds = [...new Set((Array.isArray(input.extraCategoryIds) ? input.extraCategoryIds : []).map((x) => String(x ?? "")))]
    .filter((x) => x !== input.categoryId)
    .slice(0, 30);
  const [current, category, okSizes, okExtras] = await Promise.all([
    id ? prisma.item.findFirst({
      where: { id, shopId: shop.id, deletedAt: null },
      select: { categoryId: true, variants: true, images: { orderBy: { sortOrder: "asc" }, select: { url: true } } },
    }) : null,
    // not a uuid (e.g. no category picked) → "required", not a database error
    uuid.test(input.categoryId)
      ? prisma.category.findFirst({ where: { id: input.categoryId, shopId: shop.id }, select: { id: true } })
      : null,
    prisma.size.count({ where: { shopId: shop.id, id: { in: sizes.map((x) => x.sizeId).filter((x) => uuid.test(x)) } } }),
    // every extra category must be one of this shop's
    extraIds.length ? prisma.category.count({ where: { shopId: shop.id, id: { in: extraIds.filter((x) => uuid.test(x)) } } }) : 0,
  ]);
  if (okExtras !== extraIds.length) fields.extraCategoryIds = "invalid";
  // each ticked size once, and every one is this shop's
  if (new Set(sizes.map((x) => x.sizeId)).size !== sizes.length || okSizes !== sizes.length) fields.sizes = "invalid";
  if (id && !current) return { ok: false, error: "notFound" };
  // each variant keeps the id it was loaded with when that is one of this product's saved variants (once);
  // new variants (and anything else) get a new id — wholesale steps follow the id (lib/variants.ts)
  const oldVariants = (Array.isArray(current?.variants) ? current.variants : []) as { id?: string; image?: string }[];
  const oldIds = new Set(oldVariants.map(variantIdAt));
  const used = new Set<string>();
  const variants = typed.map((v, i) => {
    const keep = oldIds.has(asked[i]) && !used.has(asked[i]);
    const vid = keep ? asked[i] : randomUUID();
    used.add(vid);
    return { id: vid, ...v };
  });
  const oldImages = current?.images.map((i) => i.url) ?? [];
  if (images.some((u) => !oldImages.includes(u) && !imageKey(u))) fields.images = "badImage";
  if (originalCents === null || Number.isNaN(originalCents)) fields.price = "badPrice";
  // the discount is re-worked out here from the price — the browser's preview is never trusted
  const sale = originalCents === null || Number.isNaN(originalCents) ? null : salePrice(originalCents, discountType, input.discount);
  if (sale === "bad") fields.discount = discountType === "percent" ? "badPercent" : "badPrice";
  else if (sale === "tooHigh") fields.discount = "discountTooHigh";
  const discountCents = typeof sale === "number" ? sale : null;
  if (!category) fields.categoryId = "required";
  if (Object.keys(fields).length) return { ok: false, error: "invalid", fields };

  const data = {
    name,
    brand: input.brand.trim().slice(0, 80) || null,
    categoryId: input.categoryId,
    // on sale: the customer pays the discount, the original shows crossed out (rule 6)
    priceCents: discountCents ?? originalCents!,
    compareAtCents: discountCents !== null ? originalCents : null,
    badge,
    isAvailable: input.isAvailable,
    isVisible: input.isVisible,
    description,
    variants,
    youtubeId: video,
  };
  const nextSort = async () =>
    ((await prisma.item.aggregate({ where: { shopId: shop.id, categoryId: input.categoryId }, _max: { sortOrder: true } }))._max.sortOrder ?? -1) + 1;

  if (!id) {
    const slug = await uniqueSlug(name, "item", (s) => prisma.item.findUnique({ where: { shopId_slug: { shopId: shop.id, slug: s } } }));
    const created = await prisma.item.create({
      data: {
        ...data, shopId: shop.id, slug, sortOrder: await nextSort(),
        images: { create: images.map((url, i) => ({ url, sortOrder: i })) },
        sizes: { create: sizes },
        extraCategories: { create: extraIds.map((categoryId) => ({ categoryId })) },
      },
    });
    await changed();
    return { ok: true, data: { id: created.id } };
  }

  // moved to another category → goes to the end of it (`current` above already checked it's this shop's product)
  await prisma.item.update({
    where: { id },
    data: {
      ...data,
      ...(current?.categoryId !== input.categoryId && { sortOrder: await nextSort() }),
      // photos changed (added, removed, reordered) → rewrite the rows in the new order
      ...(images.join() !== oldImages.join() && { images: { deleteMany: {}, create: images.map((url, i) => ({ url, sortOrder: i })) } }),
      sizes: { deleteMany: {}, create: sizes },
      extraCategories: { deleteMany: {}, create: extraIds.map((categoryId) => ({ categoryId })) },
    },
  });
  // wholesale steps follow the variants by id (a changed photo keeps them; a removed variant's go with it).
  // Older steps saved under a photo are moved onto the variant ids here (lib/variants.ts → tiersById).
  // (the steps are read again just now, so a Wholesale save made while this form was open isn't undone)
  const wholesale = await prisma.wholesalePrice.findUnique({ where: { itemId: id }, select: { tiers: true } });
  if (wholesale) {
    const old = tiersById(wholesale.tiers, oldVariants);
    const tiers = variants.length
      ? Object.fromEntries(variants.flatMap((v) => (Object.hasOwn(old, v.id) ? [[v.id, old[v.id]]] : [])))
      : oldVariants.length ? {} : old; // variants added / all removed: the old steps no longer fit
    await prisma.wholesalePrice.update({ where: { itemId: id }, data: { tiers: tiers as object } });
  }
  // removed photos: delete the files, unless another product / logo (any shop) or an old order still shows one
  await Promise.all(oldImages.filter((u) => !images.includes(u)).map(deleteImageIfUnused));
  await changed();
  return { ok: true, data: { id } };
}

/** quick switches on the card: in stock / visible on the shop */
export async function setItemFlags(id: string, patch: { isAvailable?: boolean; isVisible?: boolean }): Promise<Result> {
  const { shop } = await requireUser("menu.edit");
  const { count } = await prisma.item.updateMany({
    where: { id, shopId: shop.id, deletedAt: null },
    data: { isAvailable: patch.isAvailable, isVisible: patch.isVisible },
  });
  if (!count) return { ok: false, error: "notFound" };
  await changed();
  return { ok: true };
}

/** full new order of one category's products (= the order on the shop) */
export async function reorderItems(categoryId: string, ids: string[]): Promise<Result> {
  const { shop } = await requireUser("menu.edit");
  // every id must be one of this shop's products in that category (so the updates below can't touch anything else)
  const all = await prisma.item.findMany({ where: { shopId: shop.id, categoryId, deletedAt: null }, select: { id: true } });
  if (ids.length !== all.length || new Set(ids).size !== ids.length || !all.every((i) => ids.includes(i.id))) {
    return { ok: false, error: "invalid" };
  }
  await prisma.$transaction(ids.map((id, i) => prisma.item.update({ where: { id }, data: { sortOrder: i } })));
  await changed();
  return { ok: true };
}

/** soft delete: gone from the shop and admin, old orders keep their copy (rule 10) */
export async function deleteItem(id: string): Promise<Result> {
  const { shop } = await requireUser("menu.edit");
  const { count } = await prisma.item.updateMany({ where: { id, shopId: shop.id, deletedAt: null }, data: { deletedAt: new Date() } });
  if (!count) return { ok: false, error: "notFound" };
  await changed();
  return { ok: true };
}
