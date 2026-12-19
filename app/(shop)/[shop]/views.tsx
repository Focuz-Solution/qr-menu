import type { Metadata } from "next";
import { LiquidGlassFilter } from "@/components/LiquidGlassFilter";
import { ChristmasScene } from "@/components/themes/ChristmasScene";
import { getMessages, setRequestLocale } from "next-intl/server";
import { ShopIntl } from "@/components/ShopIntl";
import { MODE_SCRIPT } from "@/components/ColorMode";
import { GoogleAnalytics } from "@/components/GoogleAnalytics";
import { MenuProvider } from "@/components/MenuProvider";
import { getMenuList } from "@/lib/menu";
import { ShakeOnSubmit } from "@/components/ShakeOnSubmit";
import { appUrl } from "@/lib/app-url";
import { richToText } from "@/lib/rich-text";
import { brandStyles } from "@/lib/brand-colors";
import { ShopPathProvider } from "@/lib/shop-path";
import { expireWithRules, runningRules } from "@/lib/running-rules";
import { shopSettings } from "@/lib/shop-settings";
import { shopBySlug } from "@/lib/shops";
import { fontVariables } from "../../fonts";
import "../../globals.css";

// A shop's pages, shared by its own address (app.com/<shop>/…, base "/<shop>") and — for the default shop — the
// app's main address (app.com/…, base ""). The route files only work out which shop and which base.
// One file per page (views-home / views-product / views-checkout): each page then only downloads its own
// browser code — the home page doesn't load the checkout form, the checkout doesn't load the product gallery.

// ---------- layout ----------

/** title/description + link preview in the shop language */
export async function shopMetadata(slug: string, base: string): Promise<Metadata> {
  const { language: locale, name, logo, description } = await shopSettings(await shopBySlug(slug));
  return {
    ...(appUrl() && { metadataBase: new URL(appUrl()!) }),
    title: { default: name, template: `%s | ${name}` },
    // the shop's own text from Settings → Shop details; empty → no description (previews show only the name)
    // editor text → plain words on one line (previews show no formatting)
    description: richToText(description).replace(/\s+/g, " ").trim() || undefined,
    alternates: { canonical: base || "/" },
    // tab icon = the shop's logo (uploaded in Settings → Appearance, else public/logo.png)
    icons: { icon: logo, apple: logo },
    openGraph: {
      type: "website",
      siteName: name,
      locale: locale === "en" ? "en_US" : "km_KH",
      images: logo ? [logo] : [],
    },
  };
}

/** the root layout of a shop. An address that isn't a shop still gets it (default look); its pages call notFound(). */
export async function ShopShell({ slug, base, children }: { slug: string; base: string; children: React.ReactNode }) {
  const shopId = await shopBySlug(slug);
  // the shop shows the language the owner picked in Settings → Appearance (not the address)
  const { language: locale, brandColor, brandText, theme } = await shopSettings(shopId);
  setRequestLocale(locale);
  // the light list (no descriptions): the cart, checkout and every page read it
  const { products } = await getMenuList(shopId);
  const { spend, gifts, delivery } = await runningRules(shopId);
  await expireWithRules(shopId);
  // both languages: the customer can switch in the header (in the browser, the page stays pre-built).
  // Customers' browsers get the shop texts only, not the admin panel's (a third of each file).
  const shopTexts = async (lang: "km" | "en") =>
    Object.fromEntries(Object.entries(await getMessages({ locale: lang })).filter(([namespace]) => namespace !== "admin"));
  const [km, en] = await Promise.all([shopTexts("km"), shopTexts("en")]);
  // brand colour from Settings → Appearance replaces the theme's main colour (buttons, chips, prices, focus ring)
  // and tints the soft surfaces; no colour saved → the default black theme from globals.css
  const brand = brandStyles(brandColor, brandText);

  return (
    // data-shop: the cart's storage key (one cart per shop, whichever address it was opened on)
    // suppressHydrationWarning: MODE_SCRIPT adds "dark" (night mode) to <html> before React starts
    <html lang={locale} data-shop={slug} className={`${fontVariables} h-full antialiased`} style={brand} suppressHydrationWarning>
      <head>
        {/* day / night before the first paint (no white flash at night): fixed text, components/ColorMode.tsx */}
        <script dangerouslySetInnerHTML={{ __html: MODE_SCRIPT }} />
      </head>
      {/* theme-<name>: the seasonal look picked in Settings → Appearance (globals.css) */}
      <body className={`shop-backdrop min-h-full${theme !== "none" ? ` theme-${theme}` : ""}`}>
        <ShopIntl shop={slug} initial={locale} messages={{ km, en }} timeZone="Asia/Phnom_Penh">
          <ShopPathProvider slug={slug} base={base}>
            <MenuProvider products={products} rules={{ spend, gifts, delivery }}>
              <div className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col px-4">
                <main className="flex-1">{children}</main>
              </div>
            </MenuProvider>
          </ShopPathProvider>
        </ShopIntl>
        {/* seasonal drawings behind the page + falling snow in front (still pictures + CSS only, no JavaScript) */}
        {theme === "christmas" && <ChristmasScene />}
        <ShakeOnSubmit />
        {/* the "water" bend of liquid glass surfaces (.glass-liquid) */}
        <LiquidGlassFilter />
        {/* only a real shop's address as the content group (an unknown address is a 404 page, typed by anyone) */}
        <GoogleAnalytics shop={shopId ? slug : null} />
      </body>
    </html>
  );
}
