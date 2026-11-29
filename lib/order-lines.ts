import "server-only";
import { cleanTiers, tierAt, tierUnitCents } from "@/lib/wholesale";
import { tiersByPhoto } from "@/lib/variants";

// One order line at today's price, from the database: shared by the public checkout (createOrder) and
// Admin → Orders → Edit order (a product added to an order), so both price a line exactly the same way.

/** what a product row needs for pricePlainLine (use in a Prisma `select`) */
export const lineItemSelect = {
  id: true,
  name: true,
  priceCents: true,
  variants: true,
  images: { orderBy: { sortOrder: "asc" }, select: { url: true } },
  // its sizes in the shop's order (the first is used when none / an unknown one was sent, like the cart does)
  sizes: { orderBy: { size: { sortOrder: "asc" } }, select: { sizeId: true, priceCents: true, size: { select: { name: true } } } },
  wholesale: { select: { isActive: true, tiers: true } },
} as const;

type LineItem = {
  id: string;
  name: string;
  priceCents: number;
  variants: unknown;
  images: { url: string }[];
  sizes: { sizeId: string; priceCents: number | null; size: { name: string } }[];
  wholesale: { isActive: boolean; tiers: unknown } | null;
};

/**
 * The line for `qty` of this product, with the photo picked (a variant's photo = that variant) and the size picked.
 * `optionN(n)` names a variant without a name ("Option 2", in the shop's language).
 */
export function priceLine(item: LineItem, pick: { image?: unknown; size?: unknown; qty: number }, optionN: (n: number) => string) {
  // the photo picked (a style) if it is one of this product's photos, else the main photo
  const photos = item.images.map((i) => i.url);
  const image = typeof pick.image === "string" && photos.includes(pick.image) ? pick.image : (photos[0] ?? null);
  // that photo's variant name (shade, size…), if it is a variant
  const variants = Array.isArray(item.variants) ? (item.variants as { id?: string; label?: string; image?: string; priceCents?: number }[]) : [];
  const withPhoto = variants.filter((x) => x.image);
  const n = withPhoto.findIndex((x) => x.image === image);
  const v = n < 0 ? undefined : withPhoto[n];
  const size = item.sizes.find((s) => s.sizeId === pick.size) ?? item.sizes[0];
  // the size's own price, else the variant's (rule 8), else the product price — all from the database
  const normal = size?.priceCents ?? (typeof v?.priceCents === "number" && v.priceCents >= 0 ? v.priceCents : item.priceCents);
  // wholesale (Admin → Wholesale, when turned on): the step this line's quantity reaches lowers the unit price
  // (steps are saved per variant id; read here by photo, the same way the shop shows them — lib/variants.ts)
  const tiers = item.wholesale?.isActive ? tiersByPhoto(item.wholesale.tiers, variants) : {};
  const unit = tierUnitCents(normal, tierAt(cleanTiers(tiers[withPhoto.length ? (v?.image ?? "\0") : ""]), pick.qty));
  // saved as one text "Rose · 100 ml" (Admin → Orders, Telegram and receipts show it as is)
  const style = [v && (v.label || optionN(n + 1)), size?.size.name].filter(Boolean).join(" · ") || null;
  return { itemId: item.id, name: item.name, variant: style, imageUrl: image, unitPriceCents: unit, quantity: pick.qty, lineTotalCents: unit * pick.qty };
}
