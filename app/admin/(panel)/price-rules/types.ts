import type { PriceRuleType } from "@/lib/generated/prisma/enums";
import { toCents } from "@/lib/money";
import { MAX_QTY } from "@/lib/orders";
import { type FreeDelivery, type Gift, MAX_DEAL_QTY, type QtyStep, type RuleStatus, type Sale, type SpendStep } from "@/lib/price-rules";

export const RULE_TYPES = [
  "buy_x_get_y", "buy_x_next_percent", "free_gift",
  "quantity_discount", "set_price", "bundle_price",
  "spend_save", "free_delivery", "sale_price",
] as const satisfies readonly PriceRuleType[];

/** a step of a Quantity discount (from = items) or Spend & save (from = dollars) as typed */
export type StepInput = { from: string; value: string; mode: "percent" | "amount" };
export const EMPTY_STEP: StepInput = { from: "", value: "", mode: "percent" };

/** a product of a Bundle price as typed */
export type SetInput = { id: string; qty: string };

/** the Deal section as typed, every type in one: value = percent ("20") or, Sale price only, dollars off / the new price ("1.50");
 *  buy / get = how many items (the two Buy X types); ids = the products.
 *  Buy X get Y: the free products (id + how many each); the "get" is their total.
 *  X for a set price: `buy` items for `amount` dollars.
 *  Bundle price: the products of `set` for `amount` dollars.
 *  Free delivery: to `provinces` (codes), for an order that `has` at least `amount` dollars / `buy` items.
 *  Free gift: by = what the customer has to reach (`buy` of those products, or an order of `amount` dollars), get = how many of `gift` (an id; giftFrom = a shop product or one of Admin → Gifts) */
export type DealInput = { mode: "percent" | "amount" | "price"; value: string; buy: string; get: string; ids: string[]; by: Gift["by"]; amount: string; giftFrom: Gift["giftFrom"]; gift: string; steps: StepInput[]; set: SetInput[]; has: FreeDelivery["has"]; provinces: string[]; frees: SetInput[] };
/** what the form sends; days are "YYYY-MM-DD", "" = no limit; the Deal fields of the other types are ignored */
export type RuleInput = { name: string; type: PriceRuleType | ""; isActive: boolean; startsOn: string; endsOn: string; deal: DealInput };
/** a row of the list; `applied`: it changes prices while running */
export type AdminRule = Omit<RuleInput, "deal"> & { id: string; type: PriceRuleType; status: RuleStatus; applied: boolean };

/** a gift of Admin → Gifts. itemId = the product it is ("" = a thing of its own), `rules` = how many price rules give it */
export type GiftRow = { id: string; name: string; image: string; itemId: string; category: string; rules: number };

/** what a rule can be for: the shop's products (prices + photo for the preview) and its gifts */
export type TargetItem = { id: string; name: string; categoryId: string; category: string; image: string; priceCents: number; compareAtCents: number | null };
export type Targets = { items: TargetItem[]; gifts: GiftRow[] };

/** another rule that hasn't ended, to warn about the same products on the same days (ids: products, older rules: categories) */
export type OtherRule = { id: string; name: string; type: PriceRuleType; isActive: boolean; startsOn: string; endsOn: string; scope: Sale["scope"]; ids: string[] };

/** the typed discount, or null while it isn't valid (the form's preview and saveRule use the same check) */
export function saleValue(mode: "percent" | "amount", value: string): { percent: number } | { cents: number } | null {
  const v = value.trim();
  if (mode === "percent") return /^\d+(\.\d{1,2})?$/.test(v) && Number(v) > 0 && Number(v) < 100 ? { percent: Number(v) } : null;
  const cents = toCents(v);
  return cents && cents > 0 && cents <= 100_000_00 ? { cents } : null;
}

/** the typed Sale price (% off, $ off or the new price), or null while it isn't valid */
export function typedSale(mode: DealInput["mode"], value: string): { percent: number } | { cents: number } | { newCents: number } | null {
  if (mode !== "price") return saleValue(mode, value);
  const price = saleValue("amount", value);
  return price && "cents" in price ? { newCents: price.cents } : null;
}

/** the typed "buy" / "get" number, or null while it isn't valid */
export const dealQty = (v: string) => (/^\d{1,3}$/.test(v.trim()) && Number(v) >= 1 && Number(v) <= MAX_DEAL_QTY ? Number(v) : null);

/** the typed "from" quantity of a step (or the items of a set price), or null while it isn't valid */
export const stepFrom = (v: string) => (/^\d{1,7}$/.test(v.trim()) && Number(v) >= 2 && Number(v) <= MAX_QTY ? Number(v) : null);

/** a typed step, or null while it isn't valid */
export function typedStep(s: StepInput): QtyStep | null {
  const from = stepFrom(s.from);
  const value = saleValue(s.mode, s.value);
  return from && value ? { from, ...value } : null;
}

/** a typed Spend & save step, or null while it isn't valid (dollars off must be less than the order) */
export function typedSpend(s: StepInput): SpendStep | null {
  const from = saleValue("amount", s.from);
  const value = saleValue(s.mode, s.value);
  if (!from || !("cents" in from) || !value || ("cents" in value && value.cents >= from.cents)) return null;
  return { fromCents: from.cents, ...value };
}

/** the Deal section as a deal (the two Buy X types), or null while it isn't valid */
export function typedDeal(type: PriceRuleType, d: DealInput) {
  const buy = dealQty(d.buy);
  // Buy X get Y: as many as the free products together
  const get = type === "buy_x_get_y" ? (d.frees.length ? d.frees.reduce<number | null>((n, f) => (n === null || !dealQty(f.qty) ? null : n + dealQty(f.qty)!), 0) : null) : dealQty(d.get);
  const off = saleValue("percent", d.value);
  const percent = type === "buy_x_get_y" ? 100 : off && "percent" in off ? off.percent : null;
  return buy && get && percent ? { buy, get, percent } : null;
}

/** summary cards about now */
export type RuleStats = { total: number; running: number };
/** summary cards of one month ("YYYY-MM"): orders that used a rule, and the money taken off them */
export type RuleMonth = { value: string; name: string; orders: number; discountCents: number };
