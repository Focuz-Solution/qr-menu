"use client";

import { type AbstractIntlMessages, NextIntlClientProvider } from "next-intl";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { LOCALES, type Lang } from "@/lib/shop";

/**
 * The shop's texts in both languages, switched in the browser (header translate button).
 * The page is pre-built in the shop's language (Settings → Appearance); a customer who picked the other
 * language on this phone (localStorage `lang:<shop>`) gets it right after the page loads.
 */
const LangContext = createContext<{ lang: Lang; toggle: () => void } | null>(null);

const storageKey = (shop: string) => `lang:${shop}`;

export function ShopIntl({ shop, initial, messages, timeZone, children }: {
  shop: string;
  /** the shop's language: what the page was built in */
  initial: Lang;
  messages: Record<Lang, AbstractIntlMessages>;
  timeZone: string;
  children: React.ReactNode;
}) {
  // starts as the pre-built page (no hydration mismatch), then the saved choice
  const [lang, setLang] = useState<Lang>(initial);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(storageKey(shop));
    } catch {} // storage blocked (private mode): stay in the shop's language
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the saved choice is only readable in the browser, after the pre-built page
    if (saved && saved !== initial && (LOCALES as readonly string[]).includes(saved)) setLang(saved as Lang);
  }, [shop, initial]);

  // fonts (html:lang(en) → Inter) and screen readers follow the shown language
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const toggle = useCallback(() => {
    setLang((cur) => {
      const next: Lang = cur === "km" ? "en" : "km";
      try {
        // back to the shop's own language → forget the choice (a later change of the shop language applies again)
        if (next === initial) localStorage.removeItem(storageKey(shop));
        else localStorage.setItem(storageKey(shop), next);
      } catch {}
      return next;
    });
  }, [shop, initial]);

  return (
    <LangContext.Provider value={{ lang, toggle }}>
      <NextIntlClientProvider locale={lang} messages={messages[lang]} timeZone={timeZone}>
        {children}
      </NextIntlClientProvider>
    </LangContext.Provider>
  );
}

/** the shown language + switch to the other one (inside a shop page) */
export function useShopLang() {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error("useShopLang outside ShopIntl");
  return ctx;
}
