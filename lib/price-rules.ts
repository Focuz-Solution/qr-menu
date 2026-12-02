import type { PriceRuleType } from "@/lib/generated/prisma/enums";

// Price rules (Admin → Menu → Price rules). Pure functions shared by the admin page, the shop (lib/menu.ts) and
// order lines (lib/order-lines.ts), so every place works a price out the same way. Which types are built: BUILT_TYPES.

export const RULE_STATUSES = ["running", "soon", "paused", "ended"] as const;
export type RuleStatus = (typeof RULE_STATUSES)[number];

/** today in Cambodia, "YYYY-MM-DD" */
export const cambodiaToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Phnom_Penh" });

/** a plain date from the database → "YYYY-MM-DD", "" = none */
export const dayText = (d: Date | null) => d?.toISOString().slice(0, 10) ?? "";

/** an ended rule stays ended even when paused; both days are included */
export function ruleStatus(r: { isActive: boolean; startsOn: string; endsOn: string }, today: string): RuleStatus {
  if (r.endsOn && r.endsOn < today) return "ended";
  if (!r.isActive) return "paused";
  return r.startsOn > today ? "soon" : "running";
}

/** Sale price: `percent` off, `cents` off, or `newCents` = the price itself, for the products or the categories in `ids` (PriceRule.config) */
export type Sale = { percent?: number; cents?: number; newCents?: number; scope: "items" | "categories"; ids: string[] };

/** a saved config as a sale, or null when it isn't a finished one */
export function parseSale(raw: unknown): Sale | null {
  const { percent, cents, newCents, scope, ids } = (raw ?? {}) as Record<string, unknown>;
  if (scope !== "items" && scope !== "categories") return null;
  if (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== "string")) return null;
  if (typeof percent === "number" && percent > 0 && percent < 100) return { percent, scope, ids };
  if (typeof cents === "number" && Number.isInteger(cents) && cents > 0) return { cents, scope, ids };
  if (typeof newCents === "number" && Number.isInteger(newCents) && newCents > 0) return { newCents, scope, ids };
  return null;
}

/** the rule types that really change what customers pay; the others are only listed */
export const BUILT_TYPES: readonly PriceRuleType[] = ["sale_price", "buy_x_get_y", "buy_x_next_percent", "spend_save", "quantity_discount", "set_price", "bundle_price", "free_gift", "free_delivery"];

/** percent 100 = Buy X get Y: free items on top of every `buy` bought (freeItems): the products of `free` (address name, normal
 *  price, how many each; `get` = their total) or, without it (older rules), `get` more of the product bought. endsOn = its last day, "" = none. Else: of every `buy` + `get` items, the `get` cheapest are `percent` off */
export type Deal = { id: string; buy: number; get: number; percent: number; endsOn?: string; free?: { slug: string; cents: number; qty: number }[] };
/** most items a deal can ask for / give */
export const MAX_DEAL_QTY = 100;

/** a saved config as a deal (with the products it is for), or null when it isn't a finished one */
export function parseDeal(type: PriceRuleType, raw: unknown): (Pick<Deal, "buy" | "get" | "percent"> & Pick<Sale, "scope" | "ids"> & { frees?: { id: string; qty: number }[] }) | null {
  if (type !== "buy_x_get_y" && type !== "buy_x_next_percent") return null;
  const { buy, get, percent: off, scope, ids } = (raw ?? {}) as Record<string, unknown>;
  const qty = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= MAX_DEAL_QTY;
  const percent = type === "buy_x_get_y" ? 100 : off;
  if (!qty(buy) || !qty(get) || typeof percent !== "number" || !(percent > 0 && percent <= 100)) return null;
  if (scope !== "items" && scope !== "categories") return null;
  if (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== "string")) return null;
  // Buy X get Y: the products given free (and how many of each). Older rules: one product (`freeId`, `get` of it), or none = the same product
  const { freeItems, freeId } = raw as { freeItems?: unknown; freeId?: unknown };
  const list = Array.isArray(freeItems) ? (freeItems as { id?: unknown; qty?: unknown }[]) : [];
  const frees = list.length && list.every((f) => typeof f?.id === "string" && qty(f.qty)) ? list.map((f) => ({ id: f.id as string, qty: f.qty as number })) : typeof freeId === "string" ? [{ id: freeId, qty: get }] : null;
  return { buy, get, percent, scope, ids, ...(percent === 100 && frees && { frees }) };
}

/**
 * Free gift: `get` pieces of `giftId` (a shop product, or a gift of Admin → Gifts), for buying `buy` of the picked products (by items)
 * or for an order of at least `cents` (by amount): added to the order at $0 (orderDiscount).
 */
export type Gift = { get: number; giftFrom: "product" | "gift"; giftId: string } & ({ by: "items"; buy: number; scope: Sale["scope"]; ids: string[] } | { by: "amount"; cents: number });

/** a saved config as a gift, or null when it isn't a finished one */
export function parseGift(type: PriceRuleType, raw: unknown): Gift | null {
  if (type !== "free_gift") return null;
  const { by, buy, cents, get, giftId, scope, ids } = (raw ?? {}) as Record<string, unknown>;
  const qty = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= MAX_DEAL_QTY;
  if (!qty(get) || typeof giftId !== "string") return null;
  const giftFrom = (raw as { giftFrom?: unknown }).giftFrom === "gift" ? "gift" : "product";
  if (by === "amount") return Number.isInteger(cents) && (cents as number) > 0 ? { by, cents: cents as number, get, giftFrom, giftId } : null;
  if (by !== "items" || !qty(buy) || (scope !== "items" && scope !== "categories")) return null;
  if (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== "string")) return null;
  return { by, buy, get, giftFrom, giftId, scope, ids };
}

/** Quantity discount: from `from` items, each is `percent` or `cents` cheaper (withQtySteps) */
export type QtyStep = { from: number } & ({ percent: number } | { cents: number });
export const MAX_QTY_STEPS = 10;

/** a saved config as quantity steps (lowest quantity first, with the products they are for), or null when it isn't a finished one */
export function parseSteps(type: PriceRuleType, raw: unknown): ({ steps: QtyStep[] } & Pick<Sale, "scope" | "ids">) | null {
  if (type !== "quantity_discount") return null;
  const { steps, scope, ids } = (raw ?? {}) as Record<string, unknown>;
  if (!Array.isArray(steps) || !steps.length || (scope !== "items" && scope !== "categories")) return null;
  if (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== "string")) return null;
  const list: QtyStep[] = [];
  for (const { from, percent, cents } of steps as Record<string, unknown>[]) {
    if (typeof from !== "number" || !Number.isInteger(from) || from < 2) return null;
    if (typeof percent === "number" && percent > 0 && percent < 100) list.push({ from, percent });
    else if (typeof cents === "number" && Number.isInteger(cents) && cents > 0) list.push({ from, cents });
    else return null;
  }
  return { steps: list.sort((a, b) => a.from - b.from), scope, ids };
}

/** Spend & save: orders from `fromCents` are `percent` or `cents` cheaper */
export type SpendStep = { fromCents: number } & ({ percent: number } | { cents: number });

/** a saved config as spend steps (lowest amount first), or null when it isn't a finished one */
export function parseSpend(type: PriceRuleType, raw: unknown): SpendStep[] | null {
  const { steps } = (raw ?? {}) as Record<string, unknown>;
  if (type !== "spend_save" || !Array.isArray(steps) || !steps.length) return null;
  const list: SpendStep[] = [];
  for (const { fromCents, percent, cents } of steps as Record<string, unknown>[]) {
    if (typeof fromCents !== "number" || !Number.isInteger(fromCents) || fromCents <= 0) return null;
    if (typeof percent === "number" && percent > 0 && percent < 100) list.push({ fromCents, percent });
    else if (typeof cents === "number" && Number.isInteger(cents) && cents > 0 && cents < fromCents) list.push({ fromCents, cents });
    else return null;
  }
  return list.sort((a, b) => a.fromCents - b.fromCents);
}

/** X for a set price: any `buy` items of the products together cost `cents` (setGain) */
export function parseSetPrice(type: PriceRuleType, raw: unknown): ({ buy: number; cents: number } & Pick<Sale, "scope" | "ids">) | null {
  if (type !== "set_price") return null;
  const { buy, cents, scope, ids } = (raw ?? {}) as Record<string, unknown>;
  if (typeof buy !== "number" || !Number.isInteger(buy) || buy < 2 || typeof cents !== "number" || !Number.isInteger(cents) || cents <= 0) return null;
  if ((scope !== "items" && scope !== "categories") || !Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== "string")) return null;
  return { buy, cents, scope, ids };
}

/** Bundle price: the products of `set` (each `qty` times) together cost `cents` (bundleGain) */
export type BundleItem = { id: string; qty: number };
export const MIN_BUNDLE = 2;
export const MAX_BUNDLE = 10;
export function parseBundle(type: PriceRuleType, raw: unknown): { cents: number; set: BundleItem[] } | null {
  if (type !== "bundle_price") return null;
  const { cents, set } = (raw ?? {}) as Record<string, unknown>;
  if (typeof cents !== "number" || !Number.isInteger(cents) || cents <= 0 || !Array.isArray(set) || set.length < MIN_BUNDLE) return null;
  const items = set as Record<string, unknown>[];
  if (items.some((x) => typeof x?.id !== "string" || !Number.isInteger(x.qty) || (x.qty as number) < 1)) return null;
  return { cents, set: items.map((x) => ({ id: x.id as string, qty: x.qty as number })) };
}

/** Free delivery: to the provinces of `provinces` (codes), for orders of at least `cents`, or of at least `buy` items (freeDelivery) */
export type FreeDelivery = { provinces: string[] } & ({ has: "amount"; cents: number } | { has: "items"; buy: number });

/** a saved config as a free delivery, or null when it isn't a finished one */
export function parseFreeDelivery(type: PriceRuleType, raw: unknown): FreeDelivery | null {
  if (type !== "free_delivery") return null;
  const { has, cents, buy, provinces } = (raw ?? {}) as Record<string, unknown>;
  if (!Array.isArray(provinces) || !provinces.length || provinces.some((code) => typeof code !== "string")) return null;
  if (has === "amount") return typeof cents === "number" && Number.isInteger(cents) && cents > 0 ? { has, cents, provinces } : null;
  return has === "items" && typeof buy === "number" && Number.isInteger(buy) && buy >= 1 ? { has, buy, provinces } : null;
}

/** does this rule change what customers pay? (a built type, filled in) */
export const isApplied = (type: PriceRuleType, config: unknown) =>
  !!(type === "sale_price" ? parseSale(config) : (parseSpend(type, config) ?? parseDeal(type, config) ?? parseSteps(type, config) ?? parseSetPrice(type, config) ?? parseBundle(type, config) ?? parseGift(type, config) ?? parseFreeDelivery(type, config)));

/** a running Quantity discount (a unit price, withQtySteps), X for a set price or Bundle price (the bundle's products by address name) */
export type Combo = { id: string; /** its last day, "" = none */ endsOn?: string } & ({ kind: "qty"; steps: QtyStep[] } | { kind: "set"; buy: number; cents: number } | { kind: "bundle"; /** the price rule's name, the bundle's title in the shop */ name: string; cents: number; set: { slug: string; qty: number }[] });

/** a running Free gift, ready to give: what (a product of the shop: `itemId`, else a gift of its own), and for what */
export type GiftRule = { id: string; endsOn?: string; get: number; gift: { name: string; image: string; itemId?: string } } & ({ by: "items"; buy: number } | { by: "amount"; cents: number });

/** a running Free delivery reached: to this province, for this amount to pay (after discounts) or these many items bought */
export const freeDelivery = (rules: FreeDelivery[], province: string, netCents: number, count: number) =>
  rules.some((r) => r.provinces.includes(province) && (r.has === "amount" ? netCents >= r.cents : count >= r.buy));

/** the rules this product is part of */
export const rulesFor = <R extends Pick<Sale, "scope" | "ids">>(item: { id: string; categoryId: string }, rules: R[]) =>
  rules.filter((r) => r.ids.includes(r.scope === "items" ? item.id : item.categoryId));

/** a cart line: its price without rules / wholesale (`normalCents`) and what it costs now (`unitCents`) */
export type DealLine = {
  /** its product (address name) */
  product: string;
  deals: Deal[];
  /** the Quantity discounts, sets and bundles its product is in */
  combos?: Combo[];
  /** the Free gifts by items its product counts for (rule ids) */
  gifts?: string[];
  normalCents: number;
  unitCents: number;
  qty: number;
};

/**
 * Quantity discount: every line's unit price with the step reached (all the rule's items in the cart count together), taken off
 * its normal price like wholesale. The lowest price wins, never two discounts. Returns the lines with `unitCents` changed.
 */
export function withQtySteps(lines: DealLine[]) {
  const counts = new Map<string, number>();
  for (const l of lines) for (const c of l.combos ?? []) if (c.kind === "qty") counts.set(c.id, (counts.get(c.id) ?? 0) + l.qty);
  return lines.map((l) => {
    const prices = (l.combos ?? []).flatMap((c) => {
      const step = c.kind === "qty" ? c.steps.filter((s) => counts.get(c.id)! >= s.from).at(-1) : undefined;
      const cents = !step ? 0 : "percent" in step ? Math.round((l.normalCents * (100 - step.percent)) / 100) : l.normalCents - step.cents;
      return cents > 0 ? [cents] : []; // $5 off a $4 product: not applied (like a sale)
    });
    const unitCents = Math.min(l.unitCents, ...prices);
    return unitCents === l.unitCents ? l : { ...l, unitCents };
  });
}

/** X for a set price: of the items dearest first, every full `buy` costs `cents`, while that is cheaper than they are */
function setGain(mine: DealLine[], buy: number, cents: number) {
  let gain = 0;
  let n = 0; // items in the set being filled, and their price
  let sum = 0;
  for (const l of mine) {
    let left = l.qty;
    while (left > 0) {
      if (!n && left >= buy) {
        // whole sets of this line at once (wholesale quantities)
        if (buy * l.normalCents <= cents) return gain;
        const sets = Math.floor(left / buy);
        gain += sets * (buy * l.normalCents - cents);
        left -= sets * buy;
        continue;
      }
      const take = Math.min(left, buy - n);
      n += take;
      sum += take * l.normalCents;
      left -= take;
      if (n < buy) continue;
      if (sum <= cents) return gain; // the next sets are cheaper still
      gain += sum - cents;
      n = sum = 0;
    }
  }
  return gain;
}

/**
 * Bundle price: as many full sets as the cart has, each `cents` (each product's dearest items first).
 * ponytail: all sets or none; with variants at very different prices, fewer sets could save more
 */
function bundleGain(mine: DealLine[], set: { slug: string; qty: number }[], cents: number) {
  const of = (slug: string) => mine.filter((l) => l.product === slug);
  const sets = Math.min(...set.map((s) => Math.floor(of(s.slug).reduce((n, l) => n + l.qty, 0) / s.qty)));
  if (!sets) return 0;
  let sum = 0;
  for (const s of set) {
    let need = sets * s.qty;
    for (const l of of(s.slug)) {
      const take = Math.min(need, l.qty);
      sum += take * l.normalCents;
      need -= take;
    }
  }
  return Math.max(0, sum - sets * cents);
}

/** what one offer takes off its lines (dearest first) at their normal prices */
function offerGain(offer: Deal | Combo, mine: DealLine[]) {
  if ("kind" in offer) return offer.kind === "set" ? setGain(mine, offer.buy, offer.cents) : offer.kind === "bundle" ? bundleGain(mine, offer.set, offer.cents) : 0;
  let before = 0;
  let gain = 0;
  for (const l of mine) {
    const count = offCount(before + l.qty, offer) - offCount(before, offer);
    gain += count * (l.normalCents - Math.round((l.normalCents * (100 - offer.percent)) / 100));
    before += l.qty;
  }
  return gain;
}

/** how many of the first `n` items (dearest first) a deal takes money off: the last `get` of every `buy` + `get` */
const offCount = (n: number, { buy, get }: Deal) => Math.floor(n / (buy + get)) * get + Math.max(0, (n % (buy + get)) - buy);

/**
 * Money a cart's "Buy X, next Y % off" deals, sets (X for a set price) and bundles take off, in cents. The items of a deal's products count together, and the cheapest are the
 * free / cheaper ones. Never on top of a sale or wholesale price: the deal is worked out on the normal prices and
 * only counts for what it makes cheaper than the lines already are. A line is in one deal (the best one first).
 */
export const dealDiscount = (lines: DealLine[]) => applyDeals(lines).total;

/** dealDiscount, and the lines that aren't in an offer that was used */
function applyDeals(lines: DealLine[]) {
  let left = [...lines];
  let total = 0;
  const offersOf = (l: DealLine) => [...l.deals.filter((d) => d.percent < 100), ...(l.combos ?? []).filter((c) => c.kind !== "qty")];
  const offers = [...new Map(lines.flatMap((l) => offersOf(l).map((o) => [o.id, o] as const))).values()].sort((a, b) => (a.id < b.id ? -1 : 1));
  for (;;) {
    let best: { gain: number; lines: DealLine[] } = { gain: 0, lines: [] };
    for (const offer of offers) {
      const all = left.filter((l) => offersOf(l).some((o) => o.id === offer.id)).sort((a, b) => b.normalCents - a.normalCents);
      // with and without the lines that are already cheaper: a sale item in the cart must not cost a free item earned without it
      for (const mine of [all, all.filter((l) => l.unitCents === l.normalCents)]) {
        const gain = offerGain(offer, mine) - mine.reduce((n, l) => n + (l.normalCents - l.unitCents) * l.qty, 0);
        if (gain > best.gain) best = { gain, lines: mine };
      }
    }
    if (!best.gain) return { total, left };
    total += best.gain;
    left = left.filter((l) => !best.lines.includes(l));
  }
}

/**
 * Buy X get Y: what the cart gets free on top of what is bought. A deal with free products (`deal.free`): all its products
 * count together, every `buy` gives each free product's `qty` → `extras`. Without: each product by itself (its variants and sizes together) → `free`, how many more of each
 * line, of the cheapest one. A line already on sale / at a wholesale price doesn't count (never two discounts on one item).
 * A line is in one deal: the one giving most first. `used`: the lines that earned something.
 */
export function freeItems(lines: DealLine[]) {
  const free = lines.map(() => 0);
  const extras: { deal: Deal; slug: string; cents: number; count: number }[] = [];
  const used = new Set<DealLine>();
  const deals = [...new Map(lines.flatMap((l) => l.deals.filter((d) => d.percent === 100).map((d) => [d.id, d] as const))).values()].sort((a, b) => (a.id < b.id ? -1 : 1));
  for (;;) {
    let best: { value: number; give: () => void; mine: DealLine[] } | null = null;
    for (const deal of deals) {
      const all = lines.filter((l) => !used.has(l) && l.unitCents === l.normalCents && l.deals.some((d) => d.id === deal.id));
      const groups = deal.free ? [all] : [...new Set(all.map((l) => l.product))].map((p) => all.filter((l) => l.product === p));
      for (const mine of groups) {
        const sets = Math.floor(mine.reduce((n, l) => n + l.qty, 0) / deal.buy);
        if (!sets) continue;
        const cheapest = mine.reduce((a, b) => (b.normalCents < a.normalCents ? b : a));
        const gifts = deal.free;
        const value = sets * (gifts ? gifts.reduce((n, g) => n + g.cents * g.qty, 0) : deal.get * cheapest.normalCents);
        if (best && value <= best.value) continue;
        best = {
          value,
          mine,
          give: () => {
            if (gifts) for (const g of gifts) extras.push({ deal, slug: g.slug, cents: g.cents, count: sets * g.qty });
            else free[lines.indexOf(cheapest)] += sets * deal.get;
          },
        };
      }
    }
    if (!best) return { free, extras, used };
    best.give();
    for (const l of best.mine) used.add(l);
  }
}

/** what the best step reached takes off `cents`, 0 = none */
export const spendOff = (cents: number, steps: SpendStep[]) =>
  Math.max(0, ...steps.filter((s) => cents >= s.fromCents).map((s) => ("percent" in s ? Math.round((cents * s.percent) / 100) : s.cents)));

/** the steps worth showing (of every running rule together), lowest amount first: each gives more than those before it */
export const usefulSteps = (steps: SpendStep[]) =>
  [...steps].sort((a, b) => a.fromCents - b.fromCents || spendOff(b.fromCents, [b]) - spendOff(a.fromCents, [a])).filter((s, i, all) => spendOff(s.fromCents, all.slice(0, i)) < spendOff(s.fromCents, [s]));

/**
 * Everything taken off a cart's subtotal, in cents: the free items of Buy X get Y (the subtotal includes them at their normal
 * price), and on the other lines Buy X next Y % off and Spend & save. A line never gets two of them, and Spend & save
 * is never on top of a sale / wholesale price. The best for the customer of:
 *  1. the deals, and Spend & save on the other lines at their normal price
 *  2. Spend & save instead of the deals, on every line at its normal price
 *  3. Spend & save on the whole cart at its normal prices, instead of every other discount
 * First the Quantity discounts lower the unit prices (`units`, what each line costs now). Then the Free gifts: `gifts` (at $0, on top
 * of everything; by items only the lines at their normal price count, by amount what is left to pay); `nextGift`: the closest by amount.
 * `free`: the free items of each line, on top of its qty; `extras`: the free items that are another product. `next`: the next step they can reach by adding normally priced products, and how much more that takes.
 */
export function orderDiscount(lines0: DealLine[], steps: SpendStep[], giftRules: GiftRule[] = []) {
  const all = withQtySteps(lines0);
  const { free, extras, used } = freeItems(all);
  const freeCents = all.reduce((n, l, i) => n + free[i] * l.unitCents, 0) + extras.reduce((n, x) => n + x.count * x.cents, 0);
  const lines = all.filter((l) => !used.has(l));
  const plain = (list: DealLine[]) => list.filter((l) => l.unitCents === l.normalCents);
  const full = (list: DealLine[]) => list.reduce((n, l) => n + l.normalCents * l.qty, 0);
  const cheaper = lines.reduce((n, l) => n + (l.normalCents - l.unitCents) * l.qty, 0);
  const deals = applyDeals(lines);
  const best = [
    { counted: full(plain(deals.left)), base: deals.total },
    { counted: full(plain(lines)), base: 0 },
    { counted: full(lines), base: -cheaper },
  ]
    .map((x) => ({ ...x, total: x.base + spendOff(x.counted, steps) }))
    .reduce((a, b) => (b.total > a.total ? b : a));
  const step = usefulSteps(steps).find((s) => s.fromCents > best.counted && spendOff(s.fromCents, steps) > spendOff(best.counted, steps));
  const discountCents = freeCents + best.total;
  const netCents = all.reduce((n, l, i) => n + l.unitCents * (l.qty + free[i]), 0) + extras.reduce((n, x) => n + x.count * x.cents, 0) - discountCents;
  const gifts = giftRules.flatMap((rule) => {
    const bought = all.filter((l) => l.unitCents === l.normalCents && l.gifts?.includes(rule.id)).reduce((n, l) => n + l.qty, 0);
    const sets = rule.by === "amount" ? Number(netCents >= rule.cents) : Math.floor(bought / rule.buy);
    return sets ? [{ rule, count: sets * rule.get }] : [];
  });
  const nextGift = giftRules
    .flatMap((rule) => (rule.by === "amount" && netCents < rule.cents ? [{ rule, moreCents: rule.cents - netCents }] : []))
    .sort((a, b) => a.moreCents - b.moreCents)[0];
  return { discountCents, free, extras, next: step && { step, moreCents: step.fromCents - best.counted }, units: all.map((l) => l.unitCents), gifts, nextGift };
}

/**
 * The lowest price the sales give on `cents` (the price before any discount): the best one wins, they never add up.
 * A sale that would make it free is skipped ($5 off doesn't apply to a $4 product), a new price never makes it dearer.
 */
export function saleCents(cents: number, sales: Sale[]) {
  const prices = sales.map((s) => (s.percent != null ? Math.round((cents * (100 - s.percent)) / 100) : (s.newCents ?? cents - s.cents!)));
  return Math.min(cents, ...prices.filter((p) => p > 0));
}

/** the product's own price before its Discount price (Admin → product), what a sale is taken from */
export const originalCents = (item: { priceCents: number; compareAtCents: number | null }) => Math.max(item.priceCents, item.compareAtCents ?? 0);
