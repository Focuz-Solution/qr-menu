import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageTransition } from "@/components/PageTransition";
import { prisma } from "@/lib/db";
import { deliveryZones } from "@/lib/delivery";
import type { Zone } from "@/lib/orders";
import { shopSettings } from "@/lib/shop-settings";
import { shopBySlug } from "@/lib/shops";
import { payluyReady } from "@/lib/payluy";
import { botId } from "@/lib/telegram";
import { Checkout } from "./checkout/Checkout";

// Shared by app.com/<shop>/… and the main address (see views.tsx).

// ---------- checkout ----------

export async function checkoutMetadata(shop: string): Promise<Metadata> {
  const t = await getTranslations({ locale: (await shopSettings(await shopBySlug(shop))).language, namespace: "checkout" });
  return { title: t("title"), robots: { index: false } };
}

/** delivery zones + ordering rules for the page (the server checks them again when the order is sent) */
async function rules(shopId: string): Promise<{ zones: Zone[]; minOrderCents: number; orderingEnabled: boolean; khqr: boolean }> {
  try {
    const [zones, s] = await Promise.all([
      deliveryZones(shopId, { activeOnly: true }),
      prisma.shopSettings.findUnique({ where: { shopId }, select: { minOrderCents: true, orderingEnabled: true, khqrEnabled: true, payluyMerchant: true } }),
    ]);
    // only what checkout needs: provinces + carriers
    return { zones: zones.map(({ id, provinceCodes, carriers }) => ({ id, provinceCodes, carriers })), minOrderCents: s?.minOrderCents ?? 0, orderingEnabled: s?.orderingEnabled ?? true,
      // "KHQR" payment choice: the shop turned it on (with its Payluy merchant) and the server has the Payluy keys
      khqr: !!(s?.khqrEnabled && s.payluyMerchant && payluyReady()) };
  } catch (cause) {
    // no database at build → server decides on send; with one, throw so Next keeps the last good page (not "no delivery")
    if (process.env.DATABASE_URL) throw cause;
    return { zones: [], minOrderCents: 0, orderingEnabled: true, khqr: false };
  }
}

export async function ShopCheckout({ shop }: { shop: string }) {
  const shopId = await shopBySlug(shop);
  if (!shopId) notFound();
  setRequestLocale((await shopSettings(shopId)).language);
  return (
    <PageTransition>
      <Checkout {...await rules(shopId)} telegramBotId={botId()} />
    </PageTransition>
  );
}
