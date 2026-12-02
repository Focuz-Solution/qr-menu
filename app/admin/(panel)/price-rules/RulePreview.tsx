"use client";

import { ImageOff } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { DealTags } from "@/components/DealTags";
import { DiscountBadge } from "@/components/DiscountBadge";
import { Img } from "@/components/Img";
import { dealDiscount, originalCents, saleCents } from "@/lib/price-rules";
import { PROVINCES } from "@/lib/provinces";
import { discountPercent, formatPrice, pick, thumbUrl } from "@/lib/shop";
import { dealQty, type RuleInput, saleValue, stepFrom, type Targets, typedDeal, typedSale, typedSpend, typedStep } from "./types";

/** how the deal looks to customers: the first product it is for, at the price they would pay (same maths as the shop) */
export function RulePreview({ form, targets }: { form: RuleInput; targets: Targets }) {
  const lang = useLocale();
  const t = useTranslations("admin.priceRules");
  const note = (text: string) => <p className="rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">{text}</p>;
  if (!form.type) return note(t("chooseType"));

  if (form.type === "free_gift") {
    const { by, amount, giftFrom, gift } = form.deal;
    const listed = giftFrom === "gift" ? targets.gifts.find((g) => g.id === gift) : undefined;
    const product = targets.items.find((i) => i.id === (listed ? listed.itemId : gift));
    const item = listed ?? product;
    if (!item) return note(t("pickGift"));
    const buy = dealQty(form.deal.buy);
    const get = dealQty(form.deal.get);
    const min = saleValue("amount", amount);
    const text = !get ? null : by === "items" ? buy && t("giftItemsText", { buy, get }) : min && "cents" in min && t("giftAmountText", { amount: formatPrice(min.cents / 100), get });
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <Img src={thumbUrl(item.image)} alt="" sizes="64px" className="size-16 shrink-0 rounded-xl" fallback={<ImageOff className="absolute inset-0 m-auto size-5 text-muted-foreground/40" aria-hidden />} />
          <div className="min-w-0">
            <p className="line-clamp-2 text-sm leading-snug">{item.name}{get && get > 1 ? ` × ${get}` : ""}</p>
            <p className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 tabular-nums">
              {product && <span className="text-xs text-destructive line-through">{formatPrice((product.priceCents * (get ?? 1)) / 100)}</span>}
              <span className="text-sm font-bold">{formatPrice(0)}</span>
            </p>
          </div>
        </div>
        {text && <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs">{text}</p>}
      </div>
    );
  }

  if (form.type === "quantity_discount") {
    const chosen = new Set(form.deal.ids);
    const picked = targets.items.filter((i) => chosen.has(i.id));
    const item = picked[0];
    if (!item) return note(t("pickToPreview"));
    const steps = form.deal.steps.flatMap((s) => typedStep(s) ?? []).sort((a, b) => a.from - b.from);
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <Img src={thumbUrl(item.image)} alt="" sizes="64px" className="size-16 shrink-0 rounded-xl" fallback={<ImageOff className="absolute inset-0 m-auto size-5 text-muted-foreground/40" aria-hidden />} />
          <div className="min-w-0">
            <p className="line-clamp-2 text-sm leading-snug">{item.name}</p>
            <p className="mt-0.5 text-sm font-bold tabular-nums">{formatPrice(item.priceCents / 100)}</p>
          </div>
        </div>
        {steps.length > 0 && (
          <ul className="divide-y rounded-lg bg-muted/60 px-3 text-xs tabular-nums">
            {steps.map((s, i) => {
              const cents = "percent" in s ? Math.round((item.priceCents * (100 - s.percent)) / 100) : item.priceCents - s.cents;
              return (
                <li key={i} className="flex items-center justify-between gap-3 py-2">
                  <span>{t("stepText", { from: s.from })}</span>
                  <span className="text-destructive">−{"percent" in s ? `${s.percent}%` : formatPrice(s.cents / 100)}</span>
                  {/* $5 off a $4 product: a discount never makes it free */}
                  <span className="font-medium">{cents > 0 ? t("eachPrice", { price: formatPrice(cents / 100) }) : t("stepSkipped")}</span>
                </li>
              );
            })}
          </ul>
        )}
        {picked.length > 1 && <p className="text-xs text-muted-foreground">{t("moreProducts", { count: picked.length - 1 })}</p>}
      </div>
    );
  }

  if (form.type === "set_price") {
    const chosen = new Set(form.deal.ids);
    const picked = targets.items.filter((i) => chosen.has(i.id));
    const item = picked[0];
    if (!item) return note(t("pickToPreview"));
    const buy = stepFrom(form.deal.buy);
    const price = saleValue("amount", form.deal.amount);
    const full = buy ? item.priceCents * buy : 0;
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <Img src={thumbUrl(item.image)} alt="" sizes="64px" className="size-16 shrink-0 rounded-xl" fallback={<ImageOff className="absolute inset-0 m-auto size-5 text-muted-foreground/40" aria-hidden />} />
          <div className="min-w-0">
            <p className="line-clamp-2 text-sm leading-snug">{item.name}</p>
            <p className="mt-0.5 text-sm font-bold tabular-nums">{formatPrice(item.priceCents / 100)}</p>
          </div>
        </div>
        {buy && price && "cents" in price && (
          <>
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs tabular-nums">{t("setExample", { count: buy, price: formatPrice(price.cents / 100), full: formatPrice(full / 100) })}</p>
            {/* not cheaper than buying them one by one */}
            {price.cents >= full && <p role="status" className="text-xs text-warn-foreground">{t("noChange")}</p>}
          </>
        )}
        {picked.length > 1 && <p className="text-xs text-muted-foreground">{t("moreProducts", { count: picked.length - 1 })}</p>}
      </div>
    );
  }

  if (form.type === "bundle_price") {
    const set = form.deal.set.flatMap((x) => {
      const item = targets.items.find((i) => i.id === x.id);
      const qty = dealQty(x.qty);
      return item && qty ? [{ item, qty }] : [];
    });
    if (!set.length) return note(t("pickToPreview"));
    const full = set.reduce((n, x) => n + x.item.priceCents * x.qty, 0);
    const price = saleValue("amount", form.deal.amount);
    return (
      <div className="flex flex-col gap-3">
        <ul className="flex flex-col gap-2">
          {set.map(({ item, qty }) => (
            <li key={item.id} className="flex items-center gap-3">
              <Img src={thumbUrl(item.image)} alt="" sizes="40px" className="size-10 shrink-0 rounded-lg" fallback={<ImageOff className="absolute inset-0 m-auto size-4 text-muted-foreground/40" aria-hidden />} />
              <p className="min-w-0 flex-1 truncate text-sm" title={item.name}>{item.name}{qty > 1 ? ` × ${qty}` : ""}</p>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatPrice((item.priceCents * qty) / 100)}</span>
            </li>
          ))}
        </ul>
        {price && "cents" in price && (
          <p className="flex items-baseline justify-between gap-3 rounded-lg bg-muted/60 px-3 py-2 text-sm tabular-nums">
            <span className="text-xs">{t("setPrice")}</span>
            <span>
              {price.cents < full && <span className="mr-1.5 text-xs text-destructive line-through">{formatPrice(full / 100)}</span>}
              <span className="font-bold">{formatPrice(price.cents / 100)}</span>
            </span>
          </p>
        )}
        {/* not cheaper than buying them one by one */}
        {price && "cents" in price && price.cents >= full && <p role="status" className="text-xs text-warn-foreground">{t("setNoChange")}</p>}
      </div>
    );
  }

  if (form.type === "spend_save") {
    const steps = form.deal.steps.flatMap((s) => typedSpend(s) ?? []).sort((a, b) => a.fromCents - b.fromCents);
    if (!steps.length) return note(t("stepsToPreview"));
    return (
      <div className="flex flex-col gap-3">
        <ul className="divide-y rounded-lg bg-muted/60 px-3 text-xs tabular-nums">
          {steps.map((s, i) => (
            <li key={i} className="flex items-center justify-between gap-3 py-2">
              <span>{t("spendText", { amount: formatPrice(s.fromCents / 100) })}</span>
              <span className="text-destructive">−{"percent" in s ? `${s.percent}%` : formatPrice(s.cents / 100)}</span>
              {/* what exactly that order costs */}
              <span className="font-medium">{t("spendPay", { price: formatPrice(("percent" in s ? Math.round((s.fromCents * (100 - s.percent)) / 100) : s.fromCents - s.cents) / 100) })}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (form.type === "free_delivery") {
    const { has, buy, amount } = form.deal;
    const inside = PROVINCES.filter((p) => form.deal.provinces.includes(p.code));
    const pp = inside.filter((p) => p.code === "12").map((p) => pick(p, lang));
    const others = inside.filter((p) => p.code !== "12").map((p) => pick(p, lang));
    // "All provinces" / "Other provinces" instead of all the names
    const zones = inside.length === PROVINCES.length ? [t("allProvinces")] : [...pp, ...(others.length === PROVINCES.length - 1 ? [t("otherProvinces")] : others)];
    const items = dealQty(buy);
    const min = saleValue("amount", amount);
    const text = has === "items" ? items && t("deliveryItemsText", { count: items }) : min && "cents" in min && t("spendText", { amount: formatPrice(min.cents / 100) });
    if (!text) return note(t("deliveryToPreview"));
    return (
      <div className="flex flex-col gap-3">
        <p className="flex items-center justify-between gap-3 rounded-lg bg-muted/60 px-3 py-2 text-sm">
          <span className="text-xs">{text}</span>
          <span className="shrink-0 font-bold">{t("types.free_delivery.name")}</span>
        </p>
        {zones.length > 0 && <p className="text-xs text-muted-foreground">{t("zones")}: {zones.join(", ")}</p>}
      </div>
    );
  }

  const { ids, mode, value } = form.deal;
  const chosen = new Set(ids);
  const picked = targets.items.filter((i) => chosen.has(i.id));
  if (!picked.length) return note(t("pickToPreview"));
  const item = picked[0];
  const off = form.type === "sale_price" ? typedSale(mode, value) : null;
  const deal = form.type === "sale_price" ? null : typedDeal(form.type, form.deal);
  // the price before (its own discount price, if it has one) and with this sale — lib/menu.ts does the same
  const low = Math.min(item.priceCents, saleCents(originalCents(item), off ? [{ ...off, scope: "items", ids }] : []));
  const price = low / 100;
  // Buy X: its own Discount price isn't shown as a discount (lib/menu.ts)
  const oldPrice = form.type === "sale_price" ? originalCents(item) / 100 : price;
  // a Buy X deal: what one full set (buy + get) of this product costs
  const set = deal && {
    count: deal.buy + deal.get,
    cents: item.priceCents * (deal.buy + deal.get),
    off: deal.percent === 100 ? item.priceCents * deal.get : dealDiscount([{ product: "", deals: [{ id: "", ...deal }], normalCents: item.priceCents, unitCents: item.priceCents, qty: deal.buy + deal.get }]),
  };
  // Buy X get Y: the free products chosen so far
  const gifts = form.type === "buy_x_get_y" ? form.deal.frees.flatMap((f) => { const g = targets.items.find((i) => i.id === f.id); const q = dealQty(f.qty); return g && q ? [{ ...g, qty: q }] : []; }) : [];
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Img src={thumbUrl(item.image)} alt="" sizes="300px" className="aspect-[1/1.05] rounded-3xl" fallback={<ImageOff className="absolute inset-0 m-auto size-8 text-muted-foreground/40" aria-hidden />} />
      </div>
      <div className="px-1">
        {/* same as the shop card: the discount above the name */}
        <DiscountBadge off={discountPercent({ price, oldPrice })} className="mb-1 h-5 px-2" />
        <p className="line-clamp-2 text-[15px] leading-snug">{item.name}</p>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5">
          {price < oldPrice && <span className="text-xs text-destructive line-through">{formatPrice(oldPrice)}</span>}
          <span className="text-base font-bold">{formatPrice(price)}</span>
        </p>
        {deal && <DealTags deals={[deal]} />}
        {/* what is given free for every "buy" */}
        {deal && gifts.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1.5 rounded-lg bg-ok px-3 py-2 text-xs tabular-nums">
            <li className="font-medium">{t("freeFor", { buy: deal.buy })}</li>
            {gifts.map((g) => (
              <li key={g.id} className="flex items-center gap-2">
                <Img src={thumbUrl(g.image)} alt="" sizes="28px" className="size-7 shrink-0 rounded-md" fallback={<ImageOff className="absolute inset-0 m-auto size-3.5 text-muted-foreground/40" aria-hidden />} />
                <span className="min-w-0 flex-1 truncate">{g.name} × {g.qty}</span>
                <span className="shrink-0 text-muted-foreground line-through">{formatPrice((g.priceCents * g.qty) / 100)}</span>
              </li>
            ))}
          </ul>
        )}
        {set && form.type !== "buy_x_get_y" && <p className="mt-2 rounded-lg bg-muted/60 px-3 py-2 text-xs tabular-nums">{t("setExample", { count: set.count, price: formatPrice((set.cents - set.off) / 100), full: formatPrice(set.cents / 100) })}</p>}
      </div>
      {/* its discount price is already lower, or the sale would make it free */}
      {off && low === item.priceCents && <p role="status" className="px-1 text-xs text-warn-foreground">{t("noChange")}</p>}
      {picked.length > 1 && <p className="px-1 text-xs text-muted-foreground">{t("moreProducts", { count: picked.length - 1 })}</p>}
    </div>
  );
}
