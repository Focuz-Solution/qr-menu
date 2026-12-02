"use client";

import { createContext, useContext } from "react";
import type { FreeDelivery, GiftRule, SpendStep } from "@/lib/price-rules";
import type { Product } from "@/lib/shop";

// The shop's products from the database, handed down once by the shop layout (cart, product page, QR page read it),
// and the order-wide price rules running today (the cart and checkout): Spend & save steps, Free gifts, Free delivery.
export type CartRules = { spend: SpendStep[]; gifts: GiftRule[]; delivery: FreeDelivery[] };
const MenuContext = createContext<Product[]>([]);
const RulesContext = createContext<CartRules>({ spend: [], gifts: [], delivery: [] });

export function MenuProvider({ products, rules, children }: { products: Product[]; rules: CartRules; children: React.ReactNode }) {
  return (
    <MenuContext.Provider value={products}>
      <RulesContext.Provider value={rules}>{children}</RulesContext.Provider>
    </MenuContext.Provider>
  );
}

export const useProducts = () => useContext(MenuContext);
export const useRules = () => useContext(RulesContext);
export const useSpendSteps = () => useContext(RulesContext).spend;
