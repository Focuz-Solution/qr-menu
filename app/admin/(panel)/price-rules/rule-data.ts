import "server-only";
import { getLocale } from "next-intl/server";
import { prisma } from "@/lib/db";
import { categoryText, pick } from "@/lib/shop";
import { cambodiaToday, dayText, parseBundle, parseDeal, parseFreeDelivery, parseGift, parseSale, parseSetPrice, parseSpend, parseSteps, type QtyStep, type SpendStep } from "@/lib/price-rules";
import { EMPTY_STEP, type OtherRule, type RuleInput, type StepInput, type Targets } from "./types";

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** the shop's products a rule can be for, and its gifts */
export async function ruleTargets(shopId: string): Promise<Targets> {
  const [items, gifts, giftRules] = await Promise.all([
    prisma.item.findMany({
      where: { shopId, deletedAt: null },
      orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }],
      select: {
        id: true, name: true, categoryId: true, priceCents: true, compareAtCents: true,
        category: { select: { name: true, nameEn: true } },
        images: { orderBy: { sortOrder: "asc" }, take: 1, select: { url: true } },
      },
    }),
    // a deleted product is no gift any more
    prisma.gift.findMany({
      where: { shopId, OR: [{ itemId: null }, { item: { deletedAt: null } }] },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, name: true, imageUrl: true, itemId: true },
    }),
    prisma.priceRule.findMany({ where: { shopId, type: "free_gift" }, select: { type: true, config: true } }),
  ]);
  // the category's name in the admin's language (an empty one → the other language's)
  const lang = await getLocale();
  const list = items.map(({ images, category, ...i }) => ({ ...i, category: pick(categoryText(category), lang), image: images[0]?.url ?? "" }));
  const byId = new Map(list.map((i) => [i.id, i]));
  const used = new Map<string, number>();
  for (const r of giftRules) {
    const id = parseGift(r.type, r.config)?.giftId;
    if (id) used.set(id, (used.get(id) ?? 0) + 1);
  }
  return {
    items: list,
    gifts: gifts.map((g) => {
      const item = byId.get(g.itemId ?? "");
      return { id: g.id, name: item?.name ?? g.name, image: item ? item.image : (g.imageUrl ?? ""), itemId: g.itemId ?? "", category: item?.category ?? "", rules: used.get(g.id) ?? 0 };
    }),
  };
}

/** this shop's other running (not paused) rules that change a price and haven't ended, for the overlap warning (RuleOverlap) */
export async function otherRules(shopId: string, exceptId?: string): Promise<OtherRule[]> {
  const rules = await prisma.priceRule.findMany({
    where: {
      shopId,
      ...(exceptId && { id: { not: exceptId } }),
      isActive: true, // a paused rule gives nothing, so it can't clash
      type: { in: ["sale_price", "buy_x_get_y", "buy_x_next_percent", "quantity_discount", "set_price", "bundle_price", "spend_save"] },
      OR: [{ endsOn: null }, { endsOn: { gte: new Date(cambodiaToday()) } }],
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, type: true, isActive: true, startsOn: true, endsOn: true, config: true },
  });
  return rules.flatMap(({ config, ...r }): OtherRule[] => {
    const rule = { ...r, startsOn: dayText(r.startsOn), endsOn: dayText(r.endsOn) };
    if (r.type === "spend_save") return parseSpend(r.type, config) ? [{ ...rule, scope: "items", ids: [] }] : [];
    const bundle = parseBundle(r.type, config);
    if (bundle) return [{ ...rule, scope: "items", ids: bundle.set.map((x) => x.id) }];
    const target = (r.type === "sale_price" ? parseSale(config) : null) ?? parseDeal(r.type, config) ?? parseSteps(r.type, config) ?? parseSetPrice(r.type, config);
    return target ? [{ ...rule, scope: target.scope, ids: target.ids }] : [];
  });
}

/** one rule of this shop as the form edits it, or null */
export async function shopRule(shopId: string, id: string): Promise<(RuleInput & { id: string }) | null> {
  if (!UUID.test(id)) return null;
  const rule = await prisma.priceRule.findFirst({
    where: { id, shopId },
    select: { id: true, name: true, type: true, isActive: true, startsOn: true, endsOn: true, config: true },
  });
  if (!rule) return null;
  const { config, ...r } = rule;
  const sale = r.type === "sale_price" ? parseSale(config) : null;
  const deal = parseDeal(r.type, config);
  const gift = parseGift(r.type, config);
  const qty = parseSteps(r.type, config);
  const steps: (QtyStep | SpendStep)[] | undefined = qty?.steps ?? parseSpend(r.type, config) ?? undefined;
  const set = parseSetPrice(r.type, config);
  const delivery = parseFreeDelivery(r.type, config);
  const bundle = parseBundle(r.type, config);
  const target = sale ?? deal ?? (gift?.by === "items" ? gift : null) ?? qty ?? set;
  // a rule saved for categories (older): the form shows the products in them now; it keeps working as saved until it is saved again
  const ids =
    target?.scope === "categories"
      ? (await prisma.item.findMany({ where: { shopId, deletedAt: null, categoryId: { in: target.ids } }, select: { id: true } })).map((x) => x.id)
      : (target?.ids ?? []);
  return {
    ...r,
    startsOn: dayText(r.startsOn),
    endsOn: dayText(r.endsOn),
    deal: {
      mode: sale?.newCents != null ? "price" : sale?.cents != null ? "amount" : "percent",
      value: sale ? String(sale.percent ?? (sale.newCents ?? sale.cents!) / 100) : deal && deal.percent < 100 ? String(deal.percent) : "",
      buy: deal ? String(deal.buy) : gift?.by === "items" ? String(gift.buy) : set ? String(set.buy) : delivery?.has === "items" ? String(delivery.buy) : "",
      get: deal || gift ? String((deal ?? gift)!.get) : "",
      by: gift?.by ?? "items",
      amount: gift?.by === "amount" ? String(gift.cents / 100) : set || bundle ? String((set ?? bundle)!.cents / 100) : delivery?.has === "amount" ? String(delivery.cents / 100) : "",
      giftFrom: gift?.giftFrom ?? "gift",
      gift: gift?.giftId ?? "",
      steps:
        steps?.map(
          (s): StepInput => ({
            from: String("from" in s ? s.from : s.fromCents / 100),
            ...("percent" in s ? { value: String(s.percent), mode: "percent" } : { value: String(s.cents / 100), mode: "amount" }),
          }),
        ) ?? [EMPTY_STEP],
      set: bundle?.set.map((x) => ({ id: x.id, qty: String(x.qty) })) ?? [],
      frees: deal?.frees?.map((f) => ({ id: f.id, qty: String(f.qty) })) ?? [{ id: "", qty: "1" }],
      has: delivery?.has ?? "amount",
      provinces: delivery?.provinces ?? [],
      ids,
    },
  };
}
