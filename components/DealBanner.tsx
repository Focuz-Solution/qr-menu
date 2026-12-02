"use client";

import { Gift, Tags } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { nextOff } from "@/components/Offers";
import type { Deal } from "@/lib/price-rules";
import { formatPrice } from "@/lib/shop";
import { cn } from "@/lib/utils";

/** Checkout: a green strip for a Buy X deal the cart is on the way to — what to add and what for, the deal and its last day */
export function DealBanner({ deal, more, free, savedCents, className }: {
  deal: Deal;
  more: number;
  /** free items it gives; 0 = a % off deal, taking `savedCents` off */
  free: number;
  savedCents: number;
  className?: string;
}) {
  const t = useTranslations("product");
  const format = useFormatter();
  const Icon = free ? Gift : Tags;
  const n = format.number(more);
  return (
    <div role="status" className={cn("flex items-center gap-2.5 bg-ok px-4 py-2.5", className)}>
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-background text-primary">
        <Icon className="size-3" strokeWidth={2.5} aria-hidden />
      </span>
      <div className="min-w-0 flex-1 tabular-nums">
        <p className="text-[13px] leading-snug font-semibold">
          {!free ? t("moreToSave", { more: n, amount: formatPrice(savedCents / 100) }) : t("moreToGet", { more: n, get: free })}
        </p>
        <p className="text-[11px] leading-snug text-foreground/70">
          {deal.percent === 100 ? t("dealFree", { buy: deal.buy, get: deal.get }) : t("dealPercent", nextOff(deal))}
          {deal.endsOn && ` — ${t("dealUntil", { date: deal.endsOn.split("-").reverse().join("/") })}`}
        </p>
      </div>
    </div>
  );
}
