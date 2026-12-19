"use client";

import { useShopPath } from "@/lib/shop-path";
import { ShoppingBag } from "lucide-react";
import { useTranslations } from "next-intl";
import { NAV_FORWARD } from "@/components/PageTransition";
import Link from "next/link";
import { useCart } from "@/lib/cart";
import { cn } from "@/lib/utils";

// Bag icon → /checkout/ (cart + order on one page), with the item count in a pulsing badge (home header + product detail top bar)
export function CartLink({ className }: { className?: string }) {
  const path = useShopPath();
  const t = useTranslations("home");
  const { count } = useCart();
  return (
    <Link
      href={path("/checkout")}
      transitionTypes={NAV_FORWARD}
      aria-label={t("cart")}
      className={cn("relative grid size-11 shrink-0 place-items-center rounded-full text-foreground hover:bg-secondary", className)}
    >
      <ShoppingBag className="size-6" strokeWidth={1.75} aria-hidden />
      {count > 0 && (
        // pulses while there is something to check out; key = count → bounces again when an item is added / removed
        <span key={count} className="animate-cart-badge absolute top-0.5 right-0.5 grid min-w-5 place-items-center rounded-full bg-primary px-1 text-xs text-primary-foreground">
          {count}
        </span>
      )}
    </Link>
  );
}
