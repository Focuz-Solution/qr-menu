"use client";

import { useSyncExternalStore } from "react";
import { useProducts, useRules } from "@/components/MenuProvider";
import { MAX_QTY } from "@/lib/orders";
import { dealDiscount, type DealLine, freeItems, orderDiscount, withQtySteps } from "@/lib/price-rules";
import { fullFor, priceFor, type Product, sizeOf, unitPrice, variantName } from "@/lib/shop";

// Cart = { "slug|photo|size": qty } in localStorage, shared by every component through useSyncExternalStore.
// The photo is the gallery image picked when adding (each photo is a style) and the size its id (Admin → Sizes),
// so one product can have several lines.
type Cart = Record<string, number>;

export const cartKey = (slug: string, image: string, sizeId?: string) => (sizeId ? `${slug}|${image}|${sizeId}` : `${slug}|${image}`);
// old carts saved just "slug" → main photo; null when the product is gone (deleted/hidden in Admin)
function parseKey(key: string, products: Product[]) {
  const [slug, image, sizeId] = key.split("|");
  const product = products.find((p) => p.slug === slug);
  if (!product) return null;
  // a photo the product no longer has → its main photo, the same one the checkout server uses
  const photo = image && [product.image, ...(product.images ?? [])].includes(image) ? image : product.image;
  // a size deleted in Admin (or none in older carts) → the product's first size, the same one the checkout server uses
  const size = sizeOf(product, sizeId);
  return { product, image: photo, size, price: priceFor(product, photo, size?.id), variant: variantName(product, photo) };
}

// one cart per shop: "cart:<shop address>". The shop layout writes the shop on <html data-shop>, so the default
// shop opened at app.com/ and at app.com/<shop> share one cart.
const storageKey = () => `cart:${document.documentElement.dataset.shop ?? location.pathname.split("/")[1] ?? ""}`;
const EMPTY: Cart = {};
const listeners = new Set<() => void>();
let cache: { raw: string | null; cart: Cart } = { raw: null, cart: EMPTY };

function read(): Cart {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(storageKey());
  } catch {}
  if (raw !== cache.raw) {
    let cart: Cart = EMPTY;
    try {
      cart = raw ? JSON.parse(raw) : EMPTY;
    } catch {}
    cart = Object.fromEntries(Object.entries(cart).filter(([, qty]) => qty > 0));
    cache = { raw, cart };
  }
  return cache.cart;
}

export function setQty(key: string, qty: number) {
  const next = { ...read() };
  // whole units, at most MAX_QTY (the checkout refuses more)
  if (qty > 0) next[key] = Math.min(Math.floor(qty), MAX_QTY);
  else delete next[key];
  try {
    localStorage.setItem(storageKey(), JSON.stringify(next));
  } catch {}
  listeners.forEach((l) => l());
}

/** after an order is sent */
export function clearCart() {
  try {
    localStorage.removeItem(storageKey());
  } catch {}
  listeners.forEach((l) => l());
}

export function addToCart(key: string) {
  setQty(key, (read()[key] ?? 0) + 1);
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange); // other tabs
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** this photo + size of a product as the price rules see it */
const dealLine = (p: Product, image: string, sizeId: string | undefined, qty: number): DealLine => ({
  product: p.slug,
  deals: p.deals ?? [],
  combos: p.combos,
  gifts: p.gifts,
  normalCents: Math.round(fullFor(p, image, sizeId) * 100),
  unitCents: Math.round(unitPrice(p, image, sizeId, qty) * 100),
  qty,
});

type CartLine = { key: string; product: Product; image: string; size?: { id: string }; qty: number };

/**
 * The fewest `more` of this photo + size that earn something from the Buy X deals: `free` more free items, else `savedCents`
 * more off; null = no number does (e.g. it would reach a wholesale price). It tries them on the real rules, so it never
 * promises what the checkout doesn't give. `key` = its cart line, null = none yet (no variant picked).
 * ponytail: ignores Spend & save, which can replace a % off deal when it takes off more
 */
export function nextDeal(items: CartLine[], p: Product, image: string, sizeId: string | undefined, key: string | null) {
  const qty = items.find((i) => i.key === key)?.qty ?? 0;
  const others = items.filter((i) => i.key !== key).map((i) => dealLine(i.product, i.image, i.size?.id, i.qty));
  const earned = (n: number) => {
    const lines = withQtySteps(n ? [...others, dealLine(p, image, sizeId, n)] : others);
    const { free, extras, used } = freeItems(lines);
    return { free: free.reduce((a, b) => a + b, 0) + extras.reduce((a, x) => a + x.count, 0), cents: dealDiscount(lines.filter((l) => !used.has(l))) };
  };
  const now = earned(qty);
  const most = Math.min(MAX_QTY - qty, Math.max(0, ...(p.deals ?? []).map((d) => d.buy + d.get)));
  for (let more = 1; more <= most; more++) {
    const then = earned(qty + more);
    if (then.free > now.free) return { more, free: then.free - now.free, savedCents: 0 };
    if (then.free === now.free && then.cents > now.cents) return { more, free: 0, savedCents: then.cents - now.cents };
  }
  return null;
}

export function useCart() {
  const cart = useSyncExternalStore(subscribe, read, () => EMPTY);
  const products = useProducts();
  const rules = useRules();
  // lines whose product no longer exists are skipped (they stay in storage, harmless)
  const bought = Object.entries(cart).flatMap(([key, qty]) => {
    const line = parseKey(key, products);
    // `price` = one unit at this quantity (wholesale step reached), `fullPrice` = the normal unit price
    return line ? [{ key, ...line, fullPrice: line.price, price: unitPrice(line.product, line.image, line.size?.id, qty), qty }] : [];
  });
  // every price rule of the cart, worked out the same way as createOrder: Quantity discounts (`units`), the free items of Buy X
  // get Y deals, what the other deals, sets, bundles and Spend & save take off, and the Free gifts
  const { discountCents, free, extras, next, units, gifts: given, nextGift } = orderDiscount(
    bought.map((i) => dealLine(i.product, i.image, i.size?.id, i.qty)),
    rules.spend,
    rules.gifts,
  );
  // `price`: with the Quantity discount reached; `free`: free items on top of `qty`; `discounted`: on sale or at a lower price (then it earns no free items)
  const items = bought.map((i, n) => ({ ...i, price: units[n] / 100, free: free[n], discounted: units[n] / 100 < fullFor(i.product, i.image, i.size?.id) }));
  // free items that are another product (its main photo, first size): an own row in the checkout
  const gifts = extras.flatMap((x) => {
    const product = products.find((p) => p.slug === x.slug);
    return product ? [{ key: `${x.deal.id}|${x.slug}`, product, variant: variantName(product, product.image), size: sizeOf(product), cents: x.cents, count: x.count }] : [];
  });
  // the Buy X deals the cart is on the way to, once per deal (and product, when each counts by itself)
  const seen = new Set<string>();
  const hints = items.flatMap((i) => {
    const deals = i.discounted ? [] : (i.product.deals ?? []);
    const key = deals.map((d) => (d.free ? d.id : `${d.id}|${i.product.slug}`)).join();
    if (!deals.length || seen.has(key)) return [];
    seen.add(key);
    const step = nextDeal(items, i.product, i.image, i.size?.id, i.key);
    const deal = step && deals.find((d) => (step.free ? d.percent === 100 : d.percent < 100));
    // only while part of it is bought: right after a free item the next one isn't asked for
    if (!deal || (step.free ? step.more >= deal.buy : step.more > deal.buy)) return [];
    return [{ key, cartKey: i.key, qty: i.qty, deal, ...step }];
  });
  return {
    items,
    gifts,
    /** Buy X deals: what to add for the next free / cheaper item */
    hints,
    /** Free gifts reached (added at $0), and the closest one by amount still to reach */
    presents: given.map((g) => ({ key: g.rule.id, ...g.rule.gift, count: g.count })),
    nextGift,
    count: items.reduce((n, i) => n + i.qty, 0),
    /** the free items are in it at their price, and in discountCents */
    total: items.reduce((n, i) => n + i.price * (i.qty + i.free), 0) + extras.reduce((n, x) => n + (x.cents * x.count) / 100, 0),
    /** taken off the total, in cents */
    discountCents,
    /** the next Spend & save step, and how much more it takes; none = no step, or the last one is reached */
    nextSpend: next,
  };
}
