"use client";

import { Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

// Day / night for the customer shop (admin stays light). Night = the "dark" class on <html> (globals.css: night
// colours, dimmer glass, Christmas night sky). The choice is kept on this device (localStorage "shop-mode": "day" |
// "night", one for every shop); nothing saved → follows the phone's own light/dark setting, also when it changes.
// MODE_SCRIPT runs in <head> before the page is drawn, so a night page never flashes white first.

const KEY = "shop-mode";
const EVENT = "shop-mode";

/** inline in the shop's <head> (fixed text, no user input); the same rule as `apply` + `saved` below */
export const MODE_SCRIPT = `try{var m=localStorage.getItem("${KEY}"),d=m?m==="night":matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.classList.toggle("dark",d);document.documentElement.style.colorScheme=d?"dark":"light"}catch(e){}`;

function saved(): "day" | "night" | null {
  try {
    const m = localStorage.getItem(KEY);
    return m === "day" || m === "night" ? m : null;
  } catch {
    return null;
  }
}

function apply(night: boolean) {
  const html = document.documentElement;
  html.classList.toggle("dark", night);
  html.style.colorScheme = night ? "dark" : "light";
  window.dispatchEvent(new Event(EVENT));
}

const subscribe = (on: () => void) => {
  window.addEventListener(EVENT, on);
  return () => window.removeEventListener(EVENT, on);
};
const isNight = () => document.documentElement.classList.contains("dark");

/** the sun / moon button in the shop header: shows the mode it switches TO */
export function ColorModeButton() {
  const t = useTranslations("home");
  // the server doesn't know the device's mode: it draws the day button, the browser corrects it after loading
  const night = useSyncExternalStore(subscribe, isNight, () => false);

  // nothing chosen on this device: follow the phone when it switches between light and dark
  useEffect(() => {
    const phone = matchMedia("(prefers-color-scheme: dark)");
    const follow = () => {
      if (!saved()) apply(phone.matches);
    };
    phone.addEventListener("change", follow);
    return () => phone.removeEventListener("change", follow);
  }, []);

  const toggle = () => {
    const next = !isNight();
    try {
      localStorage.setItem(KEY, next ? "night" : "day");
    } catch {}
    // a soft cross-fade where the browser has it (one picture of the page fading, not every element animating)
    const swap = () => flushSync(() => apply(next));
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(swap);
    else swap();
  };

  const label = night ? t("dayMode") : t("nightMode");
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className="glass-button grid size-11 shrink-0 place-items-center rounded-full text-foreground"
    >
      {night ? <Sun className="size-5.5" strokeWidth={1.75} aria-hidden /> : <Moon className="size-5" strokeWidth={1.75} aria-hidden />}
    </button>
  );
}
