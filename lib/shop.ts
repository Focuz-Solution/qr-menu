import type { Combo, Deal } from "@/lib/price-rules";
import { type Tiers, tierAt, tiersOf, tierUnitCents } from "@/lib/wholesale";

/** UI languages (next-intl): Khmer default + English */
export const LOCALES = ["km", "en"] as const;
export type Lang = (typeof LOCALES)[number];
export type T = Record<Lang, string>;

/** text in the current language; an empty one falls back to the other language (English → Khmer, Khmer → English) */
export const pick = (t: T, lang: string) => t[lang as Lang] || t.km || t.en;

/** a category's two names (Khmer in `name`, English in `nameEn`) as one translatable text */
export const categoryText = (c: { name: string; nameEn: string }): T => ({ km: c.name, en: c.nameEn });

// size ("100 ml") or shade (hex)
// `full` (here, Size and Product): the price before a Sale price rule, only while one lowers it (`price` is then the sale price)
export type Variant = { label: string; hex?: string; price?: number; full?: number; image?: string; };

/** `order`: the size's place in Admin → Sizes (so lists merged from several products keep that order) */
export type Size = { id: string; name: string; price?: number; full?: number; order: number };

/** a category on the shop (from Admin → Menu): its slug is the anchor id, the name is shown as is */
export type ShopCategory = { slug: string; name: T };
/** category slug */
export type Category = string;

export type Product = {
  slug: string;
  name: T;
  brand?: string;
  /** main category */
  category: Category;
  /** more categories it also shows under (after their own products); only shown ones */
  also?: Category[];
  price: number;
  full?: number;
  oldPrice?: number;
  image: string;
  /** extra photos for the detail-page gallery (main `image` is always first) */
  images?: string[];
  variants?: Variant[];
  /** sizes it comes in (Admin → Sizes), in the shop's order; own price or the product price */
  sizes?: Size[];
  /** YouTube video id, shown under the description */
  youtube?: string;
  description: T;
  howToUse?: T;
  ingredients?: string;
  badges?: ("new" | "sale" | "best")[];
  inStock: boolean;
  /** wholesale steps (Admin → Wholesale), only when turned on: per variant photo, "" = the product itself */
  wholesale?: Tiers;
  /** Buy X get Y rules running today that this product is part of */
  deals?: Deal[];
  /** Quantity discounts, X for a set price and Bundle prices running today that this product is in */
  combos?: Combo[];
  /** the Free gifts by items it counts for (rule ids; the rules: useRules().gifts) */
  gifts?: string[];
};

/** defaults until the owner saves Admin → Settings (name, logo) + fixed site config (url, currency) */
/** the app itself (multi-tenant: login page, "Your shops" page) — not a shop */
export const platform = { name: "Focuz Solution", logo: "/logo.png", logoWidth: 250, logoHeight: 132 };

export const shop = {
  name: "Pipi Beauty",
  /** no logo uploaded yet → public/logo.png */
  logo: "/logo.png",
  address: {
    km: "ផ្លូវ ២៧១ ភ្នំពេញ",
    en: "Street 271, Phnom Penh",
  },
  hours: {
    km: "ម៉ោង ៩ ព្រឹក – ៩ យប់ រៀងរាល់ថ្ងៃ",
    en: "Open daily 9:00 – 21:00",
  },
  currency: "USD",
};

/** the variant shown by this photo, if it is one */
export const variantAt = (p: Product, image: string) => p.variants?.find((v) => v.image === image);
/** price of the style picked by its photo: the variant's own price, else the product price (rule 8) */
export const priceAt = (p: Product, image: string) => variantAt(p, image)?.price ?? p.price;
/** the variant shown by this photo: its name, or "" + its number (1, 2…) when it has none; null when the photo isn't a variant */
export function variantName(p: Product, image: string) {
  const list = (p.variants ?? []).filter((v) => v.image);
  const i = list.findIndex((v) => v.image === image);
  return i < 0 ? null : { label: list[i].label, n: i + 1 };
}

/** the picked size; a product with sizes always has one (unknown / none picked → the first) */
export const sizeOf = (p: Product, sizeId?: string) => p.sizes?.find((s) => s.id === sizeId) ?? p.sizes?.[0];
/** what the customer pays for this photo + size: the size's own price, else the variant's, else the product price */
export const priceFor = (p: Product, image: string, sizeId?: string) => sizeOf(p, sizeId)?.price ?? priceAt(p, image);

/** the wholesale steps of this photo (its variant), or of the product when it has no variants */
export const wholesaleSteps = (p: Product, image: string) =>
  tiersOf(p.wholesale, !!p.variants?.some((v) => v.image), variantAt(p, image)?.image);
/** like priceFor, before any Sale price rule: what wholesale steps and deals are taken from (a sale is never added on top) */
export function fullFor(p: Product, image: string, sizeId?: string) {
  const own = [sizeOf(p, sizeId), variantAt(p, image), p].find((x) => x?.price != null)!;
  return own.full ?? own.price!;
}

/** one unit when buying `qty` of this photo + size: the lowest of priceFor and the wholesale step reached */
export function unitPrice(p: Product, image: string, sizeId: string | undefined, qty: number) {
  const base = priceFor(p, image, sizeId);
  const tier = tierAt(wholesaleSteps(p, image), qty);
  return tier ? Math.min(base, tierUnitCents(Math.round(fullFor(p, image, sizeId) * 100), tier) / 100) : base;
}

export function discountPercent(p: { price: number; oldPrice?: number }) {
  return p.oldPrice && p.oldPrice > p.price
    ? Math.round((1 - p.price / p.oldPrice) * 100)
    : 0;
}

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: shop.currency });
export function formatPrice(n: number) {
  return money.format(n);
}

/** small (480 px) version of an uploaded photo for cards, cart and admin grid; other addresses are returned as is */
export const thumbUrl = (url: string) => url.replace(/^(\/api\/images\/[0-9a-f-]{36})\.webp$/, "$1-thumb.webp");
