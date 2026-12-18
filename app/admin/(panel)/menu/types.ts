import type { Badge } from "@/lib/generated/prisma/enums";

// What the Menu page sends to the browser (prices in cents).
/** name = Khmer name, nameEn = English name (either may be empty, not both); show with categoryText + pick */
export type AdminCategory = { id: string; slug: string; name: string; nameEn: string; isVisible: boolean };

export type AdminItem = {
  id: string;
  slug: string;
  /** main category (where it is listed here and its place in the order) */
  categoryId: string;
  /** more categories it also shows under in the shop (after their own products) */
  extraCategoryIds: string[];
  name: string;
  brand: string | null;
  description: string;
  priceCents: number;
  compareAtCents: number | null;
  badge: Badge | null;
  isAvailable: boolean;
  isVisible: boolean;
  image: string | null;
  images: string[];
  /** as saved: price in cents, none = the product price; `id` = its own id (lib/variants.ts, always set here) */
  variants: { id: string; label: string; image: string; priceCents?: number; code?: string }[];
  /** YouTube video id, null = none */
  youtubeId: string | null;
  /** sizes it comes in (Admin → Sizes): own price in cents, null = the product price */
  sizes: { sizeId: string; priceCents: number | null }[];
};

/** a size of the shop (Admin → Sizes) */
export type AdminSize = { id: string; name: string };

/** a style of the product (shade, size…): its own photo + name; the photo is also one of the product's image rows */
export type VariantInput = {
  /** its id as loaded (kept on save, so its wholesale steps follow it), "" = a new variant */
  id: string;
  label: string;
  image: string;
  /** own price in dollars as typed, "" = the product price */
  price: string;
  /** the shop's own code for it (SKU), "" = none */
  code: string;
};

/** product form as typed by the admin (prices in dollars, empty string = not set) */
export type ItemInput = {
  name: string;
  brand: string;
  categoryId: string;
  /** more categories it also shows under (ids; the main one is left out on save) */
  extraCategoryIds: string[];
  price: string;
  /** discount as typed: "10" (% off) or "1.50" ($ off), "" = no discount */
  discount: string;
  /** "percent" | "amount" */
  discountType: string;
  badge: string;
  isAvailable: boolean;
  isVisible: boolean;
  description: string;
  /** main photo ("" = none) */
  image: string;
  /** more photos of the product (not tied to a variant), in order */
  gallery: string[];
  variants: VariantInput[];
  /** YouTube link as pasted ("" = no video) */
  youtube: string;
  /** ticked sizes: own price in dollars as typed, "" = the product price */
  sizes: { sizeId: string; price: string }[];
};
