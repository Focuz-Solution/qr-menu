"use client";

import { NAV_FORWARD } from "@/components/PageTransition";
import { Boxes, Gift, Layers, type LucideIcon, Package, ReceiptText, Tags, Truck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useProducts, useRules } from "@/components/MenuProvider";
import { dayShown, nextOff, offText, qtyStepCents, useShipOffers } from "@/components/Offers";
import { usefulSteps } from "@/lib/price-rules";
import Link from "next/link";
import { Img } from "@/components/Img";
import { useShopPath } from "@/lib/shop-path";
import { formatPrice, fullFor, type Lang, pick, priceFor, type Product, thumbUrl } from "@/lib/shop";

/**
 * Product page: every price rule this product is in, under the price (no box), in the discount colour (rose, like the
 * sale price and −% badge) — one line per offer (icon, what it gives, its last day): Buy X deals, Quantity discount
 * steps, Free gifts, Spend & save and Free delivery. X for a set price and Bundle prices. No buttons: the customer adds with the page's own add-to-cart. Without any: nothing.
 * `image`: the photo add-to-cart uses (undefined = no variant picked yet, null = none). `onSale`: free items / gifts aren't promised.
 */
export function OfferBox({ product: p, image, sizeId, onSale }: { product: Product; image: string | undefined | null; sizeId?: string; onSale: boolean }) {
  const t = useTranslations("product");
  const lang = useLocale() as Lang;
  const path = useShopPath();
  const products = useProducts();
  const { gifts, spend } = useRules();
  // order-wide: Spend & save steps worth showing, Free gifts by amount
  const spendSteps = usefulSteps(spend);
  const amountGifts = onSale ? [] : gifts.filter((g) => g.by === "amount");
  const ship = useShipOffers();

  const deals = (p.deals ?? []).filter((d) => !onSale || d.percent < 100);
  const combos = p.combos ?? [];
  const giftRules = onSale ? [] : gifts.filter((g) => g.by === "items" && p.gifts?.includes(g.id));
  // the photo + size picked: its normal price (what every rule is taken from) and what it costs now
  const photo = image || p.image;
  const normal = Math.round(fullFor(p, photo, sizeId) * 100);
  const now = Math.round(priceFor(p, photo, sizeId) * 100);
  const qtyRows = combos.flatMap((c) => (c.kind === "qty" ? c.steps.filter((s) => qtyStepCents(normal, s) > 0 && qtyStepCents(normal, s) < now) : []));
  if (!deals.length && !giftRules.length && !qtyRows.length && !ship.length && !spendSteps.length && !amountGifts.length && !combos.some((c) => c.kind !== "qty")) {
    return null;
  }

  const ends = (day?: string) => (day ? t("dealUntil", { date: dayShown(day) }) : undefined);

  return (
    // one line per offer (its price rule type + what it gives)
    <section aria-label={t("dealTitle")} className="flex flex-col gap-2">
      {/* Buy X get Y / Buy X, next % off */}
      {deals.map((d) => (
        <Ticket key={d.id} type={d.percent === 100 ? "buy_x_get_y" : "buy_x_next_percent"} title={d.percent === 100 ? t("dealFree", { buy: d.buy, get: d.get }) : t("dealPercent", nextOff(d))} ends={ends(d.endsOn)} />
      ))}

      {/* Quantity discount: the same table as wholesale — the price for small quantities, then one row per step */}
      {/* Quantity discount: one line per step, "Buy 3+ save 10%" (its last day on the last one) */}
      {qtyRows.map((s, i) => (
        <Ticket key={`qty${s.from}-${i}`} type="quantity_discount" title={t("offerQty", { from: s.from, off: offText(s) })} ends={i === qtyRows.length - 1 ? ends(combos.find((c) => c.kind === "qty")?.endsOn) : undefined} />
      ))}

      {/* X for a set price: "Buy 3 for just $50.00" (any mix of its products) */}
      {combos.map((c) =>
        c.kind === "set" ? <Ticket key={c.id} type="set_price" title={t("offerSetLong", { buy: c.buy, price: formatPrice(c.cents / 100) })} ends={ends(c.endsOn)} /> : null,
      )}
      {/* Bundle price: one line, then a row of its other products' photos (each opens its page): the customer adds each one, the cart gives the bundle price */}
      {combos.map((c) => {
        if (c.kind !== "bundle") return null;
        const others = c.set.flatMap((x) => {
          const o = x.slug !== p.slug && products.find((y) => y.slug === x.slug);
          return o ? [{ product: o, qty: x.qty }] : [];
        });
        return (
          <Ticket key={c.id} type="bundle_price" title={t("offerInBundle", { name: c.name, price: formatPrice(c.cents / 100) })} ends={ends(c.endsOn)}>
            {others.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <p className="text-xs font-medium text-destructive">{t("bundleAlso")}</p>
                {/* one row of photos (swipes when many); each opens its product */}
                <div className="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {others.map(({ product: o, qty }) => (
                    <Link
                      key={o.slug}
                      href={path(`/products/${o.slug}`)}
                      transitionTypes={NAV_FORWARD}
                      aria-label={`${pick(o.name, lang)}${qty > 1 ? ` ×${qty}` : ""}`}
                      title={pick(o.name, lang)}
                      className="relative shrink-0 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <Img src={thumbUrl(o.image)} alt="" sizes="48px" className="size-12 rounded-xl ring-1 ring-border" />
                      {qty > 1 && (
                        <span className="absolute -top-1 -right-1 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-foreground px-1 text-[10px] font-semibold text-background tabular-nums">×{qty}</span>
                      )}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </Ticket>
        );
      })}

      {/* Free gifts for buying this product */}
      {giftRules.map((g) => (
        <Ticket key={g.id} type="free_gift" title={g.by === "items" ? t("offerGiftLong", { buy: g.buy, get: g.get, gift: g.gift.name }) : ""} ends={ends(g.endsOn)} />
      ))}

      {/* on the whole order, shown here too so they count while deciding: Spend & save, Free gifts by amount, Free delivery */}
      {spendSteps.map((s) => (
        <RowOffer
          key={`spend${s.fromCents}`}
          Icon={ReceiptText}
          from={t("spendFrom", { amount: formatPrice(s.fromCents / 100) })}
          get={t.rich("spendGet", { off: offText(s), b: (chunks) => <b className="font-bold tabular-nums">{chunks}</b> })}
        />
      ))}
      {amountGifts.map((g) => (
        <Ticket key={g.id} type="free_gift" title={t("giftAmountTitle", { gift: g.gift.name })} note={g.by === "amount" ? t("shipFromAmount", { amount: formatPrice(g.cents / 100) }) : undefined} ends={ends(g.endsOn)} />
      ))}
      {ship.map((x) => (
        <RowOffer key={x.key} Icon={Truck} from={x.from} get={t("shipGet")} where={x.where} />
      ))}
    </section>
  );
}

/** each price rule type's icon */
const TYPES = {
  buy_x_get_y: Gift,
  buy_x_next_percent: Tags,
  quantity_discount: Layers,
  set_price: Package,
  bundle_price: Boxes,
  free_gift: Gift,
} satisfies Record<string, LucideIcon>;

/** One offer, like RowOffer: its icon in a small rose circle, what it gives (rose, bold), then its last day; `children` (a table, product photos) under them */
function Ticket({ type, title, note, ends, children }: { type: keyof typeof TYPES; title: string; note?: string; ends?: string; children?: React.ReactNode }) {
  const Icon = TYPES[type];
  return (
    <div className="flex flex-col gap-2">
      <p className="flex items-center gap-2 text-sm">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-destructive text-background">
          <Icon className="size-3.5" aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="font-semibold text-destructive">{title}</span>
          {[note, ends].filter(Boolean).map((x) => (
            <span key={x} className="text-xs text-muted-foreground"> · {x}</span>
          ))}
        </span>
      </p>
      {children && <div className="pl-8">{children}</div>}
    </div>
  );
}

/**
 * An order-wide offer (Spend & save, Free delivery) as one row at one text size: icon in a small rose circle, what to buy
 * ("from $50.00 up"), then what you get (rose, bold) and where, if not every province.
 */
function RowOffer({ Icon, from, get, where }: { Icon: LucideIcon; from: string; get: React.ReactNode; where?: string }) {
  return (
    <p className="flex items-center gap-2 text-sm">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-destructive text-background">
        <Icon className="size-3.5" aria-hidden />
      </span>
      <span className="min-w-0">
        {from} <span className="font-semibold text-destructive">{get}</span>
        {where && <span className="text-xs text-muted-foreground"> · {where}</span>}
      </span>
    </p>
  );
}
