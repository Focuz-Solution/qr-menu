"use client";

import { Gift } from "lucide-react";
import { useTranslations } from "next-intl";
import { nextOff } from "@/components/Offers";
import type { Deal } from "@/lib/price-rules";

/** "Buy 2 get 1 free" / "Buy 1, next 1 50% off": one small line per deal a product is part of */
export function DealTags({ deals, discounted }: {
  deals?: Omit<Deal, "id">[];
  /** already on sale / at a wholesale price: it earns no free items, so that deal isn't promised */
  discounted?: boolean;
}) {
  const t = useTranslations("product");
  return deals?.filter((d) => !discounted || d.percent < 100).map((d, i) => (
    <span key={i} className="flex items-center gap-1 text-xs font-medium text-primary">
      <Gift className="size-3.5 shrink-0" aria-hidden />
      {d.percent === 100 ? t("dealFree", { buy: d.buy, get: d.get }) : t("dealPercent", nextOff(d))}
    </span>
  ));
}
