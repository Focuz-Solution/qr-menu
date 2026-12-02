"use client";

import { Tag } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

// small rose tag (the discount colour) shown above a product's name
export function DiscountBadge({ off, className }: { off: number; className?: string }) {
  const t = useTranslations("product");
  if (off <= 0) return null;
  return (
    <Badge
      className={cn("h-6 shrink-0 gap-1 rounded-md border-0 bg-destructive px-2.5 text-[11px] font-semibold text-background tabular-nums [&>svg]:size-3!", className)}
    >
      <Tag aria-hidden />
      {t("saleOff", { off })}
    </Badge>
  );
}
