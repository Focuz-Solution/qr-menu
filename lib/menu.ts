import "server-only";
import { cache } from "react";
import { categoryText, type Product, type ShopCategory, type Variant } from "@/lib/shop";
import { cleanTiers, type Tiers } from "@/lib/wholesale";
import { prisma } from "@/lib/db";
import { originalCents, rulesFor, saleCents } from "@/lib/price-rules";
import { runningRules } from "@/lib/running-rules";
import { tiersByPhoto } from "@/lib/variants";

/** `{ [key]: list }`, or nothing for an empty list (fewer bytes per product) */
const withList = <K extends string, V>(key: K, list: V[]) => (list.length ? ({ [key]: list } as Record<K, V[]>) : {});

const BADGE = { new: "new", best_seller: "best", sale: "sale" } as const;

/**
 * What the shop `shopId` shows: visible categories (admin order) and their visible, not-deleted products,
 * mapped to the shop's `Product` shape. Read when a page is built/regenerated; Menu saves refresh the shop.
 */
export const getMenu = cache(async (shopId: string | null): Promise<{ categories: ShopCategory[]; products: Product[] }> => {
  try {
    if (!shopId) return { categories: [], products: [] };
    const rows = await prisma.category.findMany({
      where: { shopId, isVisible: true },
      orderBy: { sortOrder: "asc" },
      select: {
        slug: true,
        name: true,
        nameEn: true,
        items: {
          where: { isVisible: true, deletedAt: null },
          orderBy: { sortOrder: "asc" },
          include: {
            images: { orderBy: { sortOrder: "asc" }, select: { url: true } },
            sizes: { orderBy: { size: { sortOrder: "asc" } }, select: { priceCents: true, size: { select: { id: true, name: true, sortOrder: true } } } },
            wholesale: { select: { isActive: true, tiers: true } },
          },
        },
      },
    });
    // products also shown in another (shown) category: item id → those categories' slugs, in the shop's order
    const [running, extras] = await Promise.all([
      runningRules(shopId),
      prisma.itemCategory.findMany({
        where: { category: { shopId, isVisible: true } },
        orderBy: { category: { sortOrder: "asc" } },
        select: { itemId: true, category: { select: { slug: true } } },
      }),
    ]);
    const also = new Map<string, string[]>();
    for (const x of extras) also.set(x.itemId, [...(also.get(x.itemId) ?? []), x.category.slug]);
    const products = rows.flatMap((c) =>
      c.items.map((i): Product => {
        // one name/description for both languages (admin types Khmer or English): kept once, as km —
        // pick() falls back to it, so the text isn't sent to the browser twice
        const one = (s: string) => ({ km: s, en: "" });
        const [image = "", ...images] = i.images.map((x) => x.url);
        // wholesale steps only when turned on; rows without steps are left out
        const tiers = i.wholesale?.isActive
          ? Object.entries(tiersByPhoto(i.wholesale.tiers, (Array.isArray(i.variants) ? i.variants : []) as { id?: string; image?: string }[])).flatMap(([k, v]) => {
              const steps = cleanTiers(v);
              return steps.length ? [[k, steps] as const] : [];
            })
          : [];
        const variants = (Array.isArray(i.variants) ? i.variants : []) as { label: string; hex?: string; image?: string; priceCents?: number }[];
        // Sale price rules running today: the price customers pay, and the one before (`full`) when a rule lowers it
        const sales = rulesFor(i, running.sales);
        const deals = rulesFor(i, running.deals).map(({ id, buy, get, percent, endsOn, free }) => ({ id, buy, get, percent, endsOn, free }));
        const priced = (cents: number, from = cents) => {
          const low = Math.min(cents, saleCents(from, sales));
          return { price: low / 100, full: low < cents ? cents / 100 : undefined };
        };
        const own = priced(i.priceCents, originalCents(i));
        return {
          slug: i.slug,
          name: one(i.name),
          brand: i.brand ?? undefined,
          category: c.slug,
          ...withList("also", also.get(i.id) ?? []),
          ...own,
          // in a Buy X deal: its own Discount price (Menu) isn't shown as a discount, it would look like the deal's;
          // a Sale price rule on it still is. Only what is shown: the price stays the same
          oldPrice: own.full != null ? originalCents(i) / 100 : i.compareAtCents != null && !deals.length ? i.compareAtCents / 100 : undefined,
          image,
          images,
          variants: variants.map((v): Variant => ({ label: v.label, hex: v.hex, image: v.image, ...(v.priceCents != null && priced(v.priceCents)) })),
          sizes: i.sizes.map((s) => ({ id: s.size.id, name: s.size.name, order: s.size.sortOrder, ...(s.priceCents != null && priced(s.priceCents)) })),
          youtube: i.youtubeId ?? undefined,
          description: one(i.description),
          badges: i.badge ? [BADGE[i.badge]] : [],
          inStock: i.isAvailable,
          deals: deals.length ? deals : undefined,
          ...withList("combos", rulesFor(i, running.combos).map((r) => r.combo)),
          ...withList("gifts", rulesFor(i, running.giftTargets).map((r) => r.id)),
          wholesale: tiers.length ? (Object.fromEntries(tiers) as Tiers) : undefined,
        };
      }),
    );
    return { categories: rows.map((c) => ({ slug: c.slug, name: categoryText(c) })), products };
  } catch (cause) {
    // no database configured (build without DATABASE_URL) → empty shop instead of a failed build.
    // With a database, a failed read throws: Next keeps serving the last good page instead of caching an empty shop.
    if (process.env.DATABASE_URL) throw cause;
    return { categories: [], products: [] };
  }
});

const NO_TEXT = { km: "", en: "" };

/**
 * The menu for pages that list products (home grid, cart, checkout): the same products WITHOUT their descriptions,
 * which only the product page shows. Every shop page carries this list, so long descriptions would otherwise be
 * downloaded on every page. One array per request: the layout and the page share it (sent once).
 */
export const getMenuList = cache(async (shopId: string | null) => {
  const { categories, products } = await getMenu(shopId);
  return { categories, products: products.map((p) => ({ ...p, description: NO_TEXT })) };
});
