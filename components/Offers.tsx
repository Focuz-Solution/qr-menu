"use client";

import { Gift, Layers, type LucideIcon, Package, Tags } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRules } from "@/components/MenuProvider";
import { PROVINCES } from "@/lib/provinces";
import type { QtyStep } from "@/lib/price-rules";
import { formatPrice, type Product } from "@/lib/shop";
import { cn } from "@/lib/utils";

// The price rules a customer can't see in a price (deals, quantity discounts, sets, bundles, gifts, free delivery) as short
// texts: one tag on each product card; the product page lists them all (OfferBox). In the discount colour (rose,
// like the sale price and −% badge) so every deal looks the same.

/** what a step takes off: "10%" or "$5.00" */
export const offText = (s: { percent: number } | { cents: number }) => ("percent" in s ? `${s.percent}%` : formatPrice(s.cents / 100));

/** one unit at a Quantity discount step (0 = the step would make it free: not applied) */
export const qtyStepCents = (normalCents: number, s: QtyStep) => Math.max(0, "percent" in s ? Math.round((normalCents * (100 - s.percent)) / 100) : normalCents - s.cents);

/** "Buy X, next Y % off" as one group: buy 1 next 1 at 20% → "Buy 2, get 20% off" (text dealPercent; the cheaper one gets it) */
export const nextOff = (d: { buy: number; get: number; percent: number }) => ({ count: d.buy + d.get, percent: d.percent });

/** "2026-12-31" → "31/12/2026" */
export const dayShown = (day: string) => day.split("-").reverse().join("/");

/** the product's offers as short tags, best kind first. On sale: the free items / gifts aren't promised (it earns none). */
export function useOfferTags(p: Product) {
  const t = useTranslations("product");
  const { gifts } = useRules();
  const onSale = p.full != null;
  const normal = Math.round((p.full ?? p.price) * 100);
  const tags: { key: string; Icon: LucideIcon; text: string }[] = [];
  for (const d of p.deals ?? []) {
    if (onSale && d.percent === 100) continue;
    tags.push({ key: d.id, Icon: d.percent === 100 ? Gift : Tags, text: d.percent === 100 ? t("dealFree", { buy: d.buy, get: d.get }) : t("dealPercent", nextOff(d)) });
  }
  for (const c of p.combos ?? []) {
    if (c.kind === "qty") {
      // the first step that is cheaper than what it costs now (a sale may be lower already)
      const step = c.steps.find((s) => qtyStepCents(normal, s) > 0 && qtyStepCents(normal, s) < Math.round(p.price * 100));
      if (step) tags.push({ key: c.id, Icon: Layers, text: t("offerQty", { from: step.from, off: offText(step) }) });
    } else if (c.kind === "set") tags.push({ key: c.id, Icon: Package, text: t("offerSet", { buy: c.buy, price: formatPrice(c.cents / 100) }) });
    else tags.push({ key: c.id, Icon: Package, text: t("offerBundle") });
  }
  if (!onSale) for (const id of p.gifts ?? []) if (gifts.some((g) => g.id === id)) tags.push({ key: id, Icon: Gift, text: t("offerGift") });
  return tags;
}

/** product card: the best offer as a small badge, "+2" when there are more */
export function OfferTag({ product, className }: { product: Product; className?: string }) {
  const t = useTranslations("product");
  const [first, ...more] = useOfferTags(product);
  if (!first) return null;
  return (
    // a badge shaped like the discount badge, in light rose (the discount badge is the solid one)
    <span className={cn("inline-flex h-5 max-w-full min-w-0 items-center gap-1 rounded-md bg-destructive/10 px-2 text-[11px] font-semibold text-destructive", className)}>
      <first.Icon className="size-3 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">{first.text}</span>
      {more.length > 0 && <span className="shrink-0 tabular-nums opacity-70">{t("offerMore", { count: more.length })}</span>}
    </span>
  );
}

/** the running Free delivery rules: "from $300 up" / "from 3 items up", and where ("" = every province) */
export function useShipOffers() {
  const t = useTranslations("product");
  const lang = useLocale();
  const { delivery } = useRules();
  return delivery.map((r, i) => ({
    key: `ship${i}`,
    from: r.has === "amount" ? t("spendFrom", { amount: formatPrice(r.cents / 100) }) : t("spendFromItems", { count: r.buy }),
    where:
      r.provinces.length >= PROVINCES.length
        ? ""
        : r.provinces.length <= 2
          ? r.provinces.map((code) => PROVINCES.find((p) => p.code === code)?.[lang === "en" ? "en" : "km"]).join(", ")
          : t("offerProvinces", { count: r.provinces.length }),
  }));
}
