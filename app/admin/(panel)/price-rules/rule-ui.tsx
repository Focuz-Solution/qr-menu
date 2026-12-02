"use client";

import { Box, CopyPlus, Gift, Layers, type LucideIcon, Percent, ReceiptText, Tags, Truck, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import type { PriceRuleType } from "@/lib/generated/prisma/enums";
import type { RuleStatus } from "@/lib/price-rules";
import { cn } from "@/lib/utils";

// shared by the list and the add / edit page

export const RULE_ICONS: Record<PriceRuleType, LucideIcon> = {
  buy_x_get_y: CopyPlus, buy_x_next_percent: Percent, free_gift: Gift,
  quantity_discount: Layers, set_price: Tags, bundle_price: Box,
  spend_save: ReceiptText, free_delivery: Truck, sale_price: Zap,
};

const PILL: Record<RuleStatus, string> = {
  running: "bg-ok text-ok-foreground",
  soon: "bg-info text-info-foreground",
  paused: "bg-warn text-warn-foreground",
  ended: "bg-muted text-muted-foreground",
};

export function RuleStatusPill({ status }: { status: RuleStatus }) {
  const t = useTranslations("admin.priceRules");
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap", PILL[status])}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {t(`statuses.${status}`)}
    </span>
  );
}

const showDay = (v: string) => v.split("-").reverse().join("/");

/** "05/12/2026 – 25/12/2026", "From …", "Until …" or "No dates" */
export function useRuleDates() {
  const t = useTranslations("admin.priceRules");
  return ({ startsOn, endsOn }: { startsOn: string; endsOn: string }) =>
    startsOn && endsOn ? `${showDay(startsOn)} – ${showDay(endsOn)}`
    : startsOn ? t("since", { date: showDay(startsOn) })
    : endsOn ? t("until", { date: showDay(endsOn) })
    : t("always");
}
