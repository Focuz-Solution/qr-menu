"use client";

import { productPhotoName } from "../../ProductCard";
import { Tag } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Img } from "@/components/Img";
import { DiscountBadge } from "@/components/DiscountBadge";
import { discountPercent, formatPrice, priceFor, type Product, pick, sizeOf, thumbUrl, unitPrice, variantAt, wholesaleSteps } from "@/lib/shop";
import { cn } from "@/lib/utils";
import { Gallery, VideoThumb } from "./Gallery";
import { OfferBox } from "./OfferBox";

// Photo on top, then a white sheet with the price. `header` and `details` are static parts rendered on the server.
// Variant buttons (name only) pick a variant and jump the gallery to its photo (swiping to a variant's photo picks it too).
// The page opens on the main photo with no variant picked; with variants, add-to-cart (`footer`) needs one picked and
// puts that one in the cart; without variants it puts the photo showing (off while the video slide shows).
export function Variants({
  product: p,
  header,
  details,
  footer,
  video,
}: {
  product: Product;
  header: React.ReactNode;
  details: React.ReactNode;
  /** gets the picked variant's photo (else the photo showing) and the size picked; undefined = a variant must be
   *  picked first, then add-to-cart calls `askPick` (shows "choose an option" at the buttons) instead of adding;
   *  null = no photo showing (the video slide, product without variants) → add-to-cart is off */
  footer?: (image: string | undefined | null, sizeId: string | undefined, askPick: () => void) => React.ReactNode;
  /** the product's YouTube video id: the last slide of the photo gallery */
  video?: string;
}) {
  const lang = useLocale();
  const t = useTranslations("product");
  // main photo, variant photos, then the extra photos last — each once
  const images = [...new Set([p.image, ...(p.variants ?? []).flatMap((x) => (x.image ? [x.image] : [])), ...(p.images ?? [])])];
  // photo = the last photo shown (what add-to-cart uses, also while the video slide shows); slide = what the gallery shows
  const [photo, setPhoto] = useState(0);
  const [slide, setSlide] = useState(0);
  // variants with a photo (a variant is its photo); none picked until the customer taps one (or swipes to its photo)
  const variants = (p.variants ?? []).filter((v) => v.image && images.includes(v.image));
  const [picked, setPicked] = useState<string>();
  // "Add to bag" tapped before picking: the option row shows a red hint until one is picked, and shakes on each tap
  // (`asked` counts the taps: it re-mounts the row so the shake plays again; 0 = not asked)
  const [asked, setAsked] = useState(0);
  const needPick = asked > 0;
  const setNeedPick = (v: false) => v === false && setAsked(0);
  const askPick = () => {
    setAsked((n) => n + 1);
    document.getElementById("product-options")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const onSlide = (i: number) => {
    setSlide(i);
    if (i < images.length) setPhoto(i);
    // swiping to a variant's photo picks that variant; other photos (cover, extras) keep the one picked
    if (variants.some((v) => v.image === images[i])) {
      setPicked(images[i]);
      setNeedPick(false);
    }
  };
  const [jump, setJump] = useState<{ i: number }>();
  // the size picked (the first until the customer taps another) and the variant showing (if the photo is one);
  // the size's own price, else the variant's, replaces the product price (crossed out: only a Sale price rule on it)
  const [sizeId, setSizeId] = useState(p.sizes?.[0]?.id);
  const size = sizeOf(p, sizeId);
  const current = variants.length ? variantAt(p, picked ?? "") : undefined;
  const own = size?.price ?? current?.price;
  const was = own == null ? p.oldPrice : size?.price != null ? size.full : current?.full;
  // wholesale steps of the variant picked (with variants: none until one is picked), else of the product
  const steps = variants.length && !picked ? [] : wholesaleSteps(p, picked ?? p.image);
  // each step's unit price and saving vs the normal price of this variant + size
  const normal = priceFor(p, picked ?? p.image, size?.id);
  const stepRows = steps.map((s) => {
    const each = unitPrice(p, picked ?? p.image, size?.id, s.minQty);
    return { qty: s.minQty, each, percent: Math.round((1 - each / normal) * 100) };
  }).filter((r) => r.each < normal); // a step that isn't cheaper than the sale price has nothing to offer
  // quantities with thousands separators (3,000), like the cart
  const format = useFormatter();
  const num = (n: number) => format.number(n);
  // a variant without a name shows as "Option 2" (its place in the list)
  const nameOf = (v: { label: string; image?: string }) => v.label || t("optionN", { n: variants.findIndex((x) => x.image === v.image) + 1 });
  // the photo add-to-cart uses (see `footer`)
  const toCart = variants.length ? picked : slide < images.length ? images[photo] : null;
  const stripRef = useRef<HTMLDivElement>(null);

  // keep the current thumbnail in view inside the strip (scrolls the strip only, not the page)
  useEffect(() => {
    const strip = stripRef.current;
    const el = strip?.children[slide] as HTMLElement | undefined;
    if (strip && el) strip.scrollTo({ left: el.offsetLeft - (strip.clientWidth - el.clientWidth) / 2, behavior: "smooth" });
  }, [slide]);

  return (
    // minmax(0,…): columns never grow past the screen to fit long text / the carousel (that looked like auto zoom-in)
    <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] md:items-start md:gap-8">
      {/* phones: full-width photo under the floating top bar; desktop: left column */}
      <div className="-mx-4 md:sticky md:top-4 md:mx-0">
        <Gallery images={images} alt={pick(p.name, lang)} onIndexChange={onSlide} jump={jump} video={video} morph={images[0] === p.image ? productPhotoName(p.slug) : undefined} />
      </div>

      {/* phones: frosted white sheet with rounded top overlapping the photo (see-through, no blur: it is tall); desktop: right column */}
      <div className="relative -mx-4 -mt-6 flex flex-col gap-3 rounded-t-3xl bg-background/85 px-4 pt-6 shadow-[inset_0_1px_0_rgb(255_255_255/0.95),0_-10px_30px_-16px_rgb(0_0_0/0.2)] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.1),0_-10px_30px_-16px_rgb(0_0_0/0.6)] md:mx-0 md:mt-0 md:rounded-none md:bg-transparent md:px-0 md:pt-0 md:shadow-none">
        {/* phones: the photo thumbnails on their own row above the name, from the left (desktop has the column) */}
        {images.length + (video ? 1 : 0) > 1 && (
          <div
            ref={stripRef}
            className="relative flex gap-1.5 overflow-x-auto scrollbar-none md:hidden [&::-webkit-scrollbar]:hidden"
          >
            {images.map((src, i) => (
              <button
                key={src}
                type="button"
                aria-label={`${i + 1} / ${images.length}`}
                aria-current={i === slide}
                onClick={() => setJump({ i })}
                className={cn(
                  "size-11 shrink-0 overflow-hidden rounded-lg border-2 transition-colors",
                  i === slide ? "border-primary" : "border-transparent opacity-70",
                )}
              >
                <Img src={thumbUrl(src)} alt="" sizes="44px" className="size-full" />
              </button>
            ))}
            {video && (
              <button
                type="button"
                aria-label={t("video")}
                aria-current={slide === images.length}
                onClick={() => setJump({ i: images.length })}
                className={cn(
                  "size-11 shrink-0 overflow-hidden rounded-lg border-2 transition-colors",
                  slide === images.length ? "border-primary" : "border-transparent opacity-70",
                )}
              >
                <VideoThumb id={video} sizes="44px" />
              </button>
            )}
          </div>
        )}
        {/* title row: name (+ discount badge) and price */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            {/* the discount of the variant / size picked, as a small rose tag above the name */}
            <DiscountBadge off={discountPercent({ price: own ?? p.price, oldPrice: was })} className="mb-1.5" />
            {header}
            <p className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
              {/* the price before and now (of the variant / size picked) */}
              {was != null && <span className="text-sm text-destructive line-through">{formatPrice(was)}</span>}
              <span className="text-xl font-bold">{formatPrice(own ?? p.price)}</span>
            </p>
          </div>
        </div>

        {/* the running price rules: Buy X deals ("add 1 more to get 1 free"), quantity steps, sets, bundles, gifts */}
        <OfferBox product={p} image={toCart} sizeId={size?.id} onSale={was != null} />

        {/* wholesale (Admin → Wholesale): "Buy more, save more" — the normal price for small quantities, then one row per
            step (quantity range · price each · saving). With variants: the picked one's steps; none picked yet → a hint */}
        {stepRows.length > 0 ? (
          <section aria-label={t("wholesaleTitle")} className="rounded-2xl border border-primary/25 bg-primary/5 p-3">
            <p className="mb-2 flex items-center gap-1.5 px-1 text-sm font-semibold text-primary">
              <Tag className="size-4" aria-hidden />
              {t("wholesaleTitle")}
            </p>
            <div className="mb-1 flex justify-between px-3 text-xs text-muted-foreground" aria-hidden>
              <span>{t("wholesaleQty")}</span>
              <span>{t("wholesaleEach")}</span>
            </div>
            <ul className="flex flex-col gap-1.5">
              {/* below the first step: the normal price */}
              <li className="flex items-center justify-between gap-3 rounded-xl px-3 py-1.5 text-sm text-muted-foreground">
                <span className="tabular-nums">{stepRows[0].qty > 2 ? `1 – ${num(stepRows[0].qty - 1)}` : "1"}</span>
                <span className="tabular-nums">{formatPrice(normal)}</span>
              </li>
              {stepRows.map((r, i) => {
                const next = stepRows[i + 1]?.qty;
                return (
                  <li key={r.qty} className="flex items-center justify-between gap-3 rounded-xl bg-background px-3 py-2 text-sm shadow-xs">
                    <span className="font-medium tabular-nums">{next ? (next - 1 > r.qty ? `${num(r.qty)} – ${num(next - 1)}` : num(r.qty)) : `${num(r.qty)}+`}</span>
                    <span className="flex items-center gap-2">
                      {r.percent > 0 && (
                        <span className="rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-foreground tabular-nums">−{r.percent}%</span>
                      )}
                      <span className="font-semibold tabular-nums">{formatPrice(r.each)}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : (
          variants.length > 0 &&
          !picked &&
          variants.some((v) => wholesaleSteps(p, v.image!).length) && (
            <p className="flex items-center gap-1.5 text-sm text-primary">
              <Tag className="size-4 shrink-0" aria-hidden />
              {t("wholesalePick")}
            </p>
          )
        )}

        {/* variants: "Option" title + one name button per variant; tapping shows its photo and price */}
        {variants.length > 0 && (
          <div id="product-options" className="space-y-2 pt-1">
            {/* title only: the chosen variant is the highlighted button; red hint when add-to-cart needs one */}
            <p className="text-sm text-muted-foreground">{t("option")}</p>
            <div
              key={asked}
              role="radiogroup"
              aria-label={t("option")}
              aria-describedby={needPick ? "product-options-hint" : undefined}
              className={cn("flex flex-wrap gap-2", needPick && "animate-attention")}
            >
              {variants.map((v) => {
                const i = images.indexOf(v.image!);
                const on = v.image === picked;
                return (
                  <button
                    key={v.image}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      setPicked(v.image);
                      setNeedPick(false);
                      setJump({ i });
                    }}
                    className={cn(
                      // 36px pill; the invisible after: edge keeps a 44px tap area
                      "glass-button relative flex h-9 items-center rounded-full px-3.5 text-sm transition-colors outline-none after:absolute after:-inset-y-1 after:inset-x-0 focus-visible:ring-3 focus-visible:ring-ring/50",
                      on ? "font-medium ring-2 ring-primary" : needPick ? "ring-1 ring-destructive/60" : "hover:bg-background/85",
                    )}
                  >
                    {nameOf(v)}
                  </button>
                );
              })}
            </div>
            {needPick && (
              <p id="product-options-hint" role="alert" className="text-sm text-destructive">
                {t("chooseOption")}
              </p>
            )}
          </div>
        )}

        {/* sizes (Admin → Sizes): "Size" title + one button per size; tapping changes the price */}
        {!!p.sizes?.length && (
          <div className="space-y-2 pt-1">
            <p className="text-sm text-muted-foreground">{t("size")}</p>
            <div role="radiogroup" aria-label={t("size")} className="flex flex-wrap gap-2">
              {p.sizes.map((s) => {
                const on = s.id === size?.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setSizeId(s.id)}
                    className={cn(
                      "glass-button relative flex h-9 items-center rounded-full px-3.5 text-sm transition-colors outline-none after:absolute after:-inset-y-1 after:inset-x-0 focus-visible:ring-3 focus-visible:ring-ring/50",
                      on ? "font-medium ring-2 ring-primary" : "hover:bg-background/85",
                    )}
                  >
                    {s.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {details}
        {footer?.(toCart, size?.id, askPick)}
      </div>
    </div>
  );
}
