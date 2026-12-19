"use client";

import { useShopPath } from "@/lib/shop-path";
import { Ban, Flame, ImageOff, Star } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { DiscountBadge } from "@/components/DiscountBadge";
import { OfferTag } from "@/components/Offers";
import { Img } from "@/components/Img";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { discountPercent, formatPrice, type Product, pick, thumbUrl } from "@/lib/shop";
import Link from "next/link";
import { ViewTransition } from "react";
import { NAV_FORWARD } from "@/components/PageTransition";
import { cn } from "@/lib/utils";
import { markFromList } from "./products/[slug]/BackButton";

export function ProductCard({ product: p, priority, morph }: {
  product: Product;
  /** first row of the page: load eagerly, it is the LCP image */
  priority?: boolean;
  /** its photo flies into the product page's photo when tapped (only one card per product on a page: a name must be unique) */
  morph?: boolean;
}) {
  const path = useShopPath();
  const lang = useLocale();
  const t = useTranslations("product");
  const off = discountPercent(p);
  const soldOut = !p.inStock;
  const tag = p.badges?.find((b) => b !== "sale");

  const PILL = "absolute top-2.5 left-2.5 h-6 gap-1 border-0 px-2.5 text-[11px] font-semibold shadow-sm [&>svg]:size-3!";

  return (
    <Link href={path(`/products/${p.slug}`)} transitionTypes={NAV_FORWARD} onClick={markFromList} className="glass-panel group block rounded-[1.75rem] p-1.5 pb-3 outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 motion-safe:active:scale-[0.98]">
      {/* the glass card is the link around it; overflow-visible: the rounded corner would cut the offer tag's icon (bottom-left) */}
      <Card className={cn("gap-2 overflow-visible bg-transparent py-0 ring-0", soldOut && "opacity-60")}>
        <div className="relative">
          <MorphPhoto name={morph ? productPhotoName(p.slug) : undefined}>
            <Img
              src={thumbUrl(p.image)}
              alt={pick(p.name, lang)}
              sizes="(min-width: 1024px) 220px, (min-width: 768px) 30vw, 50vw"
              priority={priority}
              className="aspect-[1/1.05] rounded-[1.375rem]"
              fallback={
                <ImageOff className="absolute inset-0 m-auto size-8 text-muted-foreground/40" aria-hidden />
              }
            />
          </MorphPhoto>
          {/* photo's top-left: "Out of stock" (dark glass, reads on any photo), or else the product's tag with its icon */}
          {soldOut ? (
            <Badge className={cn(PILL, "bg-foreground/70 text-background backdrop-blur-sm")}>
              <Ban aria-hidden />
              {t("outOfStock")}
            </Badge>
          ) : (
            tag && (
              // best seller: the flame icon alone in a round badge (its name for screen readers and on hover)
              <Badge className={cn(PILL, tag === "best" && "w-6 bg-best px-0 text-best-foreground [&>svg]:size-3.5!")} title={tag === "best" ? t(tag) : undefined}>
                {tag === "best" ? <Flame aria-hidden /> : <Star className="fill-current" aria-hidden />}
                <span className={cn(tag === "best" && "sr-only")}>{t(tag)}</span>
              </Badge>
            )
          )}
        </div>

        <div className="px-1.5">
          {/* above the name, side by side: the discount (solid rose) and the best price rule offer it is in (light rose, "+1") */}
          <div className="mb-1 flex flex-wrap gap-1 empty:hidden">
            <DiscountBadge off={off} className="h-5 px-2" />
            <OfferTag product={p} />
          </div>
          <h3 className="line-clamp-2 text-[15px] leading-snug group-hover:underline">
            {pick(p.name, lang)}
          </h3>
          {/* old + new price on one row */}
          <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5"> 
            {p.oldPrice && (
              <span className="text-xs text-destructive line-through">
                {formatPrice(p.oldPrice)}
              </span>
            )}
            <span className="text-base font-bold">{formatPrice(p.price)}</span>
          </p>
        </div>
      </Card>
    </Link>
  );
}

/** the shared name of a product's photo on the list and on its page (they morph into each other) */
export const productPhotoName = (slug: string) => `product-photo-${slug}`;

/** a photo that morphs between pages under `name` (no name → just the photo). default="none": it doesn't fade on
 *  unrelated page changes; share="morph": the CSS class of the fly (globals.css) */
export function MorphPhoto({ name, children }: { name?: string; children: React.ReactNode }) {
  if (!name) return children;
  return (
    <ViewTransition name={name} share="morph" default="none">
      {children}
    </ViewTransition>
  );
}
