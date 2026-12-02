import "server-only";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { prisma } from "@/lib/db";
import { lineItemSelect, priceLine } from "@/lib/order-lines";
import {
  BUILT_TYPES, cambodiaToday, type Combo, dayText, type Deal, type FreeDelivery, type GiftRule, parseBundle, parseDeal, parseFreeDelivery,
  parseGift, parseSale, parseSetPrice, parseSpend, parseSteps, type Sale, type SpendStep,
} from "@/lib/price-rules";

const DAY = 24 * 60 * 60_000;

type For = Pick<Sale, "scope" | "ids">;
type Running = {
  sales: Sale[];
  deals: (Deal & For & { frees?: { id: string; qty: number }[] })[];
  /** Quantity discounts, sets and bundles, with the products they are for */
  combos: ({ combo: Combo } & For)[];
  /** Free gifts (the browser gets them for the cart), and the products the ones by items count */
  gifts: GiftRule[];
  giftTargets: ({ id: string } & For)[];
  delivery: FreeDelivery[];
  spend: SpendStep[];
  changesIn: number | null;
};
const NONE: Running = { sales: [], deals: [], combos: [], gifts: [], giftTargets: [], delivery: [], spend: [], changesIn: null };

/** the shop's price rules that count today (every type), and how many seconds until one starts or ends (null = none will) */
export const runningRules = cache(async (shopId: string | null): Promise<Running> => {
  try {
    if (!shopId) return NONE;
    const today = cambodiaToday();
    const rows = await prisma.priceRule.findMany({
      where: { shopId, isActive: true, type: { in: [...BUILT_TYPES] }, OR: [{ endsOn: null }, { endsOn: { gte: new Date(today) } }] },
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, type: true, config: true, startsOn: true, endsOn: true },
    });
    const midnight = (day: string) => +new Date(`${day}T00:00:00+07:00`);
    const sales: Sale[] = [];
    const deals: Running["deals"] = [];
    const spend: SpendStep[] = [];
    const combos: Running["combos"] = [];
    const bundles: { id: string; name: string; endsOn: string; cents: number; set: { id: string; qty: number }[] }[] = [];
    const gifts: (ReturnType<typeof parseGift> & {} & { id: string; endsOn: string })[] = [];
    const delivery: FreeDelivery[] = [];
    const changes: number[] = [];
    for (const r of rows) {
      const sale = r.type === "sale_price" ? parseSale(r.config) : null;
      const deal = parseDeal(r.type, r.config);
      const steps = parseSpend(r.type, r.config);
      const qtySteps = parseSteps(r.type, r.config);
      const set = parseSetPrice(r.type, r.config);
      const bundle = parseBundle(r.type, r.config);
      const gift = parseGift(r.type, r.config);
      const free = parseFreeDelivery(r.type, r.config);
      if (!sale && !deal && !steps && !qtySteps && !set && !bundle && !gift && !free) continue;
      const startsOn = dayText(r.startsOn);
      if (startsOn > today) changes.push(midnight(startsOn));
      else if (sale) sales.push(sale);
      else if (deal) deals.push({ id: r.id, ...deal, endsOn: dayText(r.endsOn) });
      else if (steps) spend.push(...steps);
      else if (qtySteps) combos.push({ combo: { id: r.id, endsOn: dayText(r.endsOn), kind: "qty", steps: qtySteps.steps }, scope: qtySteps.scope, ids: qtySteps.ids });
      else if (set) combos.push({ combo: { id: r.id, endsOn: dayText(r.endsOn), kind: "set", buy: set.buy, cents: set.cents }, scope: set.scope, ids: set.ids });
      else if (bundle) bundles.push({ id: r.id, name: r.name, endsOn: dayText(r.endsOn), ...bundle });
      else if (gift) gifts.push({ id: r.id, endsOn: dayText(r.endsOn), ...gift });
      else if (free) delivery.push(free);
      if (r.endsOn) changes.push(midnight(dayText(r.endsOn)) + DAY); // the end day is included
    }
    // the gifts of Admin → Gifts (a product turned on as a gift shows as that product)
    const ownGifts = gifts.some((g) => g.giftFrom === "gift")
      ? await prisma.gift.findMany({ where: { shopId, id: { in: gifts.flatMap((g) => (g.giftFrom === "gift" ? [g.giftId] : [])) } }, select: { id: true, name: true, imageUrl: true, itemId: true } })
      : [];
    // the products these rules give or sell together
    const ids = [
      ...deals.flatMap((d) => d.frees?.map((f) => f.id) ?? []),
      ...bundles.flatMap((b) => b.set.map((x) => x.id)),
      ...gifts.flatMap((g) => (g.giftFrom === "product" ? [g.giftId] : [])),
      ...ownGifts.flatMap((g) => (g.itemId ? [g.itemId] : [])),
    ];
    const items = ids.length
      ? await prisma.item.findMany({
          where: { shopId, id: { in: ids }, deletedAt: null },
          select: { ...lineItemSelect, slug: true, isVisible: true, isAvailable: true, category: { select: { isVisible: true } } },
        })
      : [];
    // one hidden, sold out or deleted → the rule gives nothing until it is back (a gift may be a hidden product, but not a sold-out one)
    const byId = new Map(items.map((i) => [i.id, i]));
    const buyable = (id: string) => {
      const i = byId.get(id);
      return i?.isVisible && i.isAvailable && i.category.isVisible ? i : undefined;
    };
    const given = deals.flatMap((d) =>
      !d.frees ? [d] : d.frees.every((f) => buyable(f.id)) ? [{ ...d, free: d.frees.map((f) => ({ slug: buyable(f.id)!.slug, cents: priceLine(buyable(f.id)!, { qty: 1 }, () => "", []).normalCents, qty: f.qty })) }] : [],
    );
    for (const b of bundles) {
      if (!b.set.every((x) => buyable(x.id))) continue;
      combos.push({ combo: { id: b.id, name: b.name, endsOn: b.endsOn, kind: "bundle", cents: b.cents, set: b.set.map((x) => ({ slug: buyable(x.id)!.slug, qty: x.qty })) }, scope: "items", ids: b.set.map((x) => x.id) });
    }
    const giftRules = gifts.flatMap((g): GiftRule[] => {
      const own = g.giftFrom === "gift" ? ownGifts.find((x) => x.id === g.giftId) : undefined;
      const itemId = g.giftFrom === "product" ? g.giftId : own?.itemId;
      const item = itemId ? byId.get(itemId) : undefined;
      if (g.giftFrom === "gift" ? !own || (itemId && !item?.isAvailable) : !item?.isAvailable) return [];
      const gift = item ? { name: item.name, image: item.images[0]?.url ?? "", itemId: item.id } : { name: own!.name, image: own!.imageUrl ?? "" };
      const base = { id: g.id, endsOn: g.endsOn, get: g.get, gift };
      return [g.by === "items" ? { ...base, by: "items", buy: g.buy } : { ...base, by: "amount", cents: g.cents }];
    });
    const giftTargets = gifts.flatMap((g) => (g.by === "items" && giftRules.some((r) => r.id === g.id) ? [{ id: g.id, scope: g.scope, ids: g.ids }] : []));
    return {
      sales, deals: given, combos, gifts: giftRules, giftTargets, delivery, spend,
      changesIn: changes.length ? Math.max(1, Math.ceil((Math.min(...changes) - Date.now()) / 1000)) : null,
    };
  } catch (cause) {
    if (process.env.DATABASE_URL) throw cause; // same rule as getMenu
    return NONE;
  }
});

/**
 * Shop pages are static: this makes the page being built expire when the next rule starts or ends (midnight, Cambodia).
 * A cached call's `revalidate` shortens its page's own; a shop without dated rules keeps its pages until the next save.
 */
export async function expireWithRules(shopId: string | null) {
  const { changesIn } = await runningRules(shopId);
  if (changesIn) await unstable_cache(async () => true, ["rules-change", shopId!], { revalidate: changesIn })();
}
