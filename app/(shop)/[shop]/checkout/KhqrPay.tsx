"use client";

import { CheckCircle2, Loader2, QrCode, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { PayStart } from "@/lib/payluy";
import type { ErrorCode } from "@/lib/result";
import { useShopSlug } from "@/lib/shop-path";
import { payOrder } from "./actions";

// KHQR on the receipt: Payluy's own payment box (KHQR code, countdown, "scanned" / "received" / "expired" panels,
// opening the banking app on a phone). We only mount it, then ask OUR server whether the order is paid
// (the webhook marks it) — the box's own status is never trusted. Expired is not final: a late payment still counts.

const EMBED = "https://payluy-backend.up.railway.app/pay/embed.js";

type Payluy = { mount: (target: string, checkoutUrl: string, options?: { onStatus?: (status: string) => void; onDone?: (r: { status: string; redirect_url?: string }) => void }) => void };
declare global {
  interface Window {
    Payluy?: Payluy;
  }
}

/** loads Payluy's embed.js once per page */
let loading: Promise<Payluy> | null = null;
function loadPayluy() {
  loading ??= new Promise<Payluy>((resolve, reject) => {
    if (window.Payluy) return resolve(window.Payluy);
    const s = document.createElement("script");
    s.src = EMBED;
    s.async = true;
    s.onload = () => (window.Payluy ? resolve(window.Payluy) : reject(new Error("Payluy missing")));
    s.onerror = () => {
      loading = null; // a later "Try again" loads it again
      reject(new Error("Payluy script failed"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

type State = { kind: "box"; url: string } | { kind: "checking" } | { kind: "paid" } | { kind: "expired" } | { kind: "error"; error: ErrorCode };

const fromStart = (p?: PayStart): State =>
  !p ? { kind: "error", error: "paymentFailed" } : p.paid ? { kind: "paid" } : "checkoutUrl" in p ? { kind: "box", url: p.checkoutUrl } : { kind: "error", error: p.error };

/** `payKey` = this device's checkout key for the order (finds it again on the server); `start` = what checkout returned */
export function KhqrPay({ payKey, start }: { payKey: string; start?: PayStart }) {
  const t = useTranslations("checkout");
  const te = useTranslations("errors");
  const shop = useShopSlug();
  const [state, setState] = useState<State>(() => fromStart(start));
  const [busy, setBusy] = useState(false);
  const boxId = `payluy-${useId().replace(/:/g, "")}`;
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);

  // "is it paid?" — our database (the webhook), a few times over ~30 s: the bank's confirmation can take a moment
  const check = useCallback(
    async (then: State) => {
      setState({ kind: "checking" });
      for (let i = 0; i < 10 && alive.current; i++) {
        const r = await payOrder(shop, payKey, true);
        if (r.ok && r.data?.paid) return setState({ kind: "paid" });
        await new Promise((ok) => setTimeout(ok, 3000));
      }
      if (alive.current) setState(then);
    },
    [shop, payKey],
  );

  // show the box: Payluy runs the whole payment screen inside our page
  useEffect(() => {
    if (state.kind !== "box") return;
    let cancelled = false;
    loadPayluy()
      .then((payluy) => {
        if (cancelled) return;
        payluy.mount(`#${boxId}`, state.url, {
          // paid / expired / failed: stay on this page (no redirect) and ask our server
          onDone: ({ status }) => check(status === "paid" ? { kind: "paid" } : { kind: "expired" }),
        });
      })
      .catch(() => !cancelled && setState({ kind: "error", error: "paymentFailed" }));
    return () => {
      cancelled = true;
    };
  }, [state, boxId, check]);

  // a new code (expired) or another try (couldn't start)
  async function again() {
    setBusy(true);
    const r = await payOrder(shop, payKey);
    setBusy(false);
    setState(r.ok ? fromStart(r.data) : { kind: "error", error: r.error });
  }

  return (
    <section className="glass-panel flex flex-col gap-3 rounded-3xl p-4" aria-live="polite">
      <h2 className="flex items-center gap-2 font-semibold">
        <QrCode className="size-5 text-primary" aria-hidden />
        {t("payNowTitle")}
      </h2>

      {state.kind === "box" && (
        <>
          <p className="text-sm text-muted-foreground">{t("payNowHint")}</p>
          {/* Payluy's box goes here */}
          <div id={boxId} className="min-h-80" />
        </>
      )}

      {state.kind === "checking" && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          {t("payChecking")}
        </p>
      )}

      {state.kind === "paid" && (
        <div className="flex flex-col items-center gap-1 py-2 text-center">
          <CheckCircle2 className="size-9 text-ok-foreground" aria-hidden />
          <p className="font-semibold">{t("paidTitle")}</p>
          <p className="text-sm text-muted-foreground">{t("paidText")}</p>
        </div>
      )}

      {(state.kind === "expired" || state.kind === "error") && (
        <>
          <p className="text-sm">{state.kind === "expired" ? t("payExpired") : te(state.error)}</p>
          <Button type="button" className="h-11 rounded-full" disabled={busy} onClick={again}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
            {t("payRetry")}
          </Button>
        </>
      )}
    </section>
  );
}
