"use client";

import { useShopPath, useShopSlug } from "@/lib/shop-path";
import { Banknote, CheckCircle2, Gift, Landmark, Loader2, LocateFixed, Minus, Plus, QrCode, Send, Tag, Trash2, Truck, X } from "lucide-react";
import dynamic from "next/dynamic";
import { NAV_BACK } from "@/components/PageTransition";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { Opt, Req } from "@/components/FieldMark";
import { TelegramCircleIcon } from "@/components/icons";
import { Img } from "@/components/Img";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { clearCart, setQty, useCart } from "@/lib/cart";
import { QtyInput } from "@/components/QtyInput";
import { feeFor, mapCoords, MAX_QTY, nextStep, optionsFor, type Zone } from "@/lib/orders";
import { provinceAt } from "@/lib/province-at";
import { PROVINCES } from "@/lib/provinces";
import type { ErrorCode } from "@/lib/result";
import { DealBanner } from "@/components/DealBanner";
import { useRules } from "@/components/MenuProvider";
import { freeDelivery, type FreeDelivery } from "@/lib/price-rules";
import { offText } from "@/components/Offers";
import { formatPrice, type Lang, pick, thumbUrl, unitPrice, wholesaleSteps } from "@/lib/shop";
import { cn } from "@/lib/utils";
import { BackButton } from "../products/[slug]/BackButton";
import { connectTelegram, createOrder } from "./actions";
import type { PayStart } from "@/lib/payluy";
import { ProvincePicker } from "./ProvincePicker";

// the map (Leaflet) only loads in the browser
const MapPicker = dynamic(() => import("./MapPicker").then((m) => m.MapPicker), { ssr: false });
// the KHQR payment box: only downloaded after a KHQR order (shops without online payment never load it)
const KhqrPay = dynamic(() => import("./KhqrPay").then((m) => m.KhqrPay), { ssr: false });
import type { CheckoutInput, TelegramUser } from "./types";

type Details = Omit<CheckoutInput, "lines" | "subtotalCents" | "discountCents" | "key" | "shop">;
const EMPTY: Details = { name: "", phone: "", provinceCode: "", deliveryZoneId: "", address: "", landmark: "", mapUrl: "", note: "", payment: "cod", payDriver: false, telegram: null };
const SAVED = "checkout-details"; // ponytail: details were remembered before; now only removed (old phones)
const money = (cents: number) => formatPrice(cents / 100);

type Receipt = {
  orderNo: string;
  details: Details;
  lines: { key: string; name: string; image: string; qty: number; cents: number }[];
  subtotalCents: number;
  discountCents: number;
  deliveryFeeCents: number;
  deliveryPayDriver: boolean;
  deliveryZoneName: string;
  totalCents: number;
  /** KHQR: this device's checkout key (finds the order again for "Try again") + the payment box checkout started */
  payKey: string;
  pay?: PayStart;
};

/** `khqr` = this shop offers "KHQR" (pay online now) at checkout */
export function Checkout({ zones, minOrderCents, orderingEnabled, khqr, telegramBotId }: { zones: Zone[]; minOrderCents: number; orderingEnabled: boolean; khqr: boolean; telegramBotId: string | null }) {
  const path = useShopPath();
  const t = useTranslations("checkout");
  const { items } = useCart();
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  return (
    <div className="space-y-4 py-3">
      <div className="flex items-center gap-2">
        <BackButton label={t("back")} />
        <h1 className="text-xl font-medium">{receipt ? t("doneTitle") : t("title")}</h1>
      </div>

      {receipt ? (
        <ReceiptView receipt={receipt} />
      ) : items.length === 0 ? (
        <div className="space-y-4 py-16 text-center">
          <p className="text-muted-foreground">{t("empty")}</p>
          <Button asChild variant="outline" className="h-11 rounded-full">
            <Link href={path()} transitionTypes={NAV_BACK}>{t("browse")}</Link>
          </Button>
        </div>
      ) : !orderingEnabled ? (
        <p className="glass-panel rounded-3xl p-4 text-sm">{t("closed")}</p>
      ) : (
        <CheckoutForm zones={zones} minOrderCents={minOrderCents} khqr={khqr} telegramBotId={telegramBotId} onDone={setReceipt} />
      )}
    </div>
  );
}

function CheckoutForm({ zones, minOrderCents, khqr, telegramBotId, onDone }: { zones: Zone[]; minOrderCents: number; khqr: boolean; telegramBotId: string | null; onDone: (r: Receipt) => void }) {
  const path = useShopPath();
  const shopSlug = useShopSlug(); // the order goes to this shop (also when opened at the main address)
  const t = useTranslations("checkout");
  const te = useTranslations("errors");
  const tc = useTranslations("cart");
  const tp = useTranslations("product");
  // variant name ("Option 2" when the admin left it empty, same as the product page) + size: "Rose · 100 ml"
  const vname = ({ variant: v, size }: { variant: { label: string; n: number } | null; size?: { name: string } }) =>
    [v && (v.label || tp("optionN", { n: v.n })), size?.name].filter(Boolean).join(" · ");
  const lang = useLocale() as Lang;
  const { items, gifts, presents, nextGift, hints, total, discountCents, nextSpend } = useCart();
  const { delivery: freeRules } = useRules();
  // remembered on this device, per shop: the receiver's name + phone from the last order (savedReceiver) and a connected
  // Telegram (30 days); everything else starts empty. Safe to read here: the form only renders in the browser
  // (on the server the cart is empty).
  // payment starts on KHQR when the shop accepts it (pay now), else cash on delivery
  const [d, setD] = useState<Details>(() => ({ ...EMPTY, payment: khqr ? "khqr" : "cod", ...savedReceiver(shopSlug), telegram: savedTelegram(shopSlug) }));
  // the name / phone came from the last order: a "Not you? Clear" link under them (gone once cleared)
  const [remembered, setRemembered] = useState(() => !!savedReceiver(shopSlug).name);
  const forgetReceiver = () => {
    try {
      localStorage.removeItem(RECEIVER_KEY(shopSlug));
    } catch {}
    setD((x) => ({ ...x, name: "", phone: "" }));
    setRemembered(false);
  };
  // the province guessed from the customer's network (app/api/region): pre-selected only while they haven't picked one,
  // and only when a delivery zone covers it; no guess (or an error) → they pick it themselves
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/region", { signal: ctrl.signal })
      .then((r) => r.json())
      .then(({ province }: { province: string | null }) => {
        if (province && optionsFor(zones, province).length) setD((x) => (x.provinceCode ? x : { ...x, provinceCode: province, deliveryZoneId: "", payDriver: false }));
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [zones]);
  // "Use my location" next to the province (the only GPS button): the phone's location (asks permission) → the province
  // it's in (worked out on the phone, lib/province-at) is selected and the map pin goes there.
  // Not covered by a delivery zone → the usual "we don't deliver there" message.
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<"locationError" | "locationOutside">();
  // the location found: the map below flies there and drops the pin (one button for both)
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  const pickProvince = (provinceCode: string) => {
    setD((x) => (x.provinceCode === provinceCode ? x : { ...x, provinceCode, deliveryZoneId: "", payDriver: false }));
    clear("province");
    clear("deliveryZoneId");
  };
  function locateMe() {
    setLocError(undefined);
    if (!navigator.geolocation) return setLocError("locationError"); // old browser / not https
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        const code = await provinceAt(lat, lng).catch(() => null);
        setLocating(false);
        if (code) {
          pickProvince(code);
          setHere({ lat, lng });
        } else setLocError("locationOutside");
      },
      () => {
        setLocating(false);
        setLocError("locationError");
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  }
  // a pin placed on the map by hand also picks the province — only while none is chosen yet
  // (so dragging the map around afterwards does no work)
  const provinceFromPin = (mapUrl: string) => {
    if (d.provinceCode) return;
    const [lat, lng] = (mapCoords(mapUrl) ?? "").split(",").map(Number);
    if (!mapUrl || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    provinceAt(lat, lng)
      .then((code) => code && setD((x) => (x.provinceCode ? x : { ...x, provinceCode: code, deliveryZoneId: "", payDriver: false })))
      .catch(() => {});
  };
  const setTelegram = (telegram: TelegramUser | null) => {
    setD((x) => ({ ...x, telegram }));
    try {
      if (telegram) localStorage.setItem(TG_KEY(shopSlug), JSON.stringify(telegram));
      else localStorage.removeItem(TG_KEY(shopSlug));
    } catch {}
  };
  const [fields, setFields] = useState<Record<string, ErrorCode>>({});
  const [error, setError] = useState<ErrorCode>();
  const [pending, start] = useTransition();
  const router = useRouter();
  const key = useRef(crypto.randomUUID()); // same key for retries of this order → never two orders
  // a changed field drops its old error
  const clear = (k: string) =>
    setFields((all) => {
      const rest = { ...all };
      delete rest[k];
      return rest;
    });
  const set = (k: keyof Details) => (e: { target: { value: string } }) => {
    setD((x) => ({ ...x, [k]: e.target.value }));
    clear(k);
  };

  const subtotalCents = Math.round(total * 100);
  const netCents = subtotalCents - discountCents; // after Buy X get Y deals and Spend & save
  // the carriers covering the province (Shop delivery, Grab…); one → picked for them
  const options = optionsFor(zones, d.provinceCode);
  const zone = options.length === 1 ? options[0] : options.find((option) => option.id === d.deliveryZoneId);
  // a Free delivery price rule reached: every carrier is free (createOrder checks it the same way)
  const paidCount = items.reduce((n, i) => n + i.qty, 0);
  const freeShip = freeDelivery(freeRules, d.provinceCode, netCents, paidCount);
  const feeOf = (option: Zone["carriers"][number]) => (freeShip ? 0 : feeFor(option, netCents));
  const fullFeeCents = zone ? feeOf(zone) : 0;
  // "I'll pay the driver myself": only where the shop allows it and there is a fee; then no delivery fee in the order
  const canPayDriver = !!zone?.isCourier && zone.payDriver && fullFeeCents > 0;
  const payDriver = canPayDriver && d.payDriver;
  const deliveryFeeCents = payDriver ? 0 : fullFeeCents;
  const noDelivery = !!d.provinceCode && !options.length; // province chosen, but no active delivery zone covers it
  const belowMin = minOrderCents > 0 && netCents < minOrderCents;
  const err = (k: string) => fields[k] && <p className="text-xs text-destructive">{te(fields[k])}</p>;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!zone) return;
    setError(undefined);
    setFields({});
    start(async () => {
      const r = await createOrder({ ...d, shop: shopSlug, deliveryZoneId: zone.id, payDriver, lines: items.map((i) => ({ slug: i.product.slug, image: i.image, size: i.size?.id, qty: i.qty })), key: key.current, subtotalCents, discountCents });
      if (!r.ok) {
        if (r.error === "pricesChanged") router.refresh(); // load today's prices; they check the new total and send again
        setFields(r.fields ?? {});
        if (!r.fields) setError(r.error);
        return;
      }
      try {
        localStorage.removeItem(SAVED);
        // filled in for the next order on this device (they can change or clear it then)
        localStorage.setItem(RECEIVER_KEY(shopSlug), JSON.stringify({ name: d.name.trim(), phone: d.phone.trim() }));
      } catch {}
      onDone({
        orderNo: r.data!.orderNo,
        details: d,
        deliveryZoneName: r.data!.deliveryZoneName,
        lines: [
          ...items.map((i) => ({ key: i.key, name: [pick(i.product.name, lang), vname(i)].filter(Boolean).join(" · "), image: i.image, qty: i.qty + i.free, cents: Math.round(i.price * 100) * (i.qty + i.free) })),
          ...gifts.map((g) => ({ key: g.key, name: [pick(g.product.name, lang), vname(g)].filter(Boolean).join(" · "), image: g.product.image, qty: g.count, cents: g.cents * g.count })),
          ...presents.map((g) => ({ key: g.key, name: g.name, image: g.image, qty: g.count, cents: 0 })),
        ],
        subtotalCents,
        discountCents,
        deliveryFeeCents: r.data!.deliveryFeeCents,
        deliveryPayDriver: r.data!.deliveryPayDriver,
        totalCents: r.data!.totalCents,
        payKey: key.current,
        pay: r.data!.pay,
      });
      clearCart();
    });
  }

  // min-order note, error and the send button: under the summary on desktop, after the form on phones
  const send = (
    <>
      {belowMin && <p className="text-xs text-destructive">{t("minOrder", { amount: money(minOrderCents) })}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{te(error)}</p>}
      <Button type="submit" className="h-12 rounded-full text-base" disabled={pending || belowMin || !zone}>
        {pending && <Loader2 className="animate-spin" aria-hidden />}
        {t("send")}
      </Button>
    </>
  );

  return (
    // phones: one column — summary, payment, receiver, delivery address, send button (CSS order below);
    // desktop: the form on the left, the summary sticking on the right
    <form onSubmit={submit} noValidate className="grid gap-5 md:grid-cols-[1fr_320px] md:items-start md:gap-6">
      {/* "contents" on phones: its sections join the page's column, so payment can move up under the summary */}
      <div className="contents md:flex md:min-w-0 md:flex-col md:gap-5">
        {/* who receives it */}
        <section className="glass-panel flex min-w-0 flex-col gap-4 rounded-3xl p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="font-semibold">{t("receiver")}</h2>
            {/* filled in from this device's last order: say so, and let someone else clear it */}
            {remembered && (d.name || d.phone) && (
              <p className="text-xs text-muted-foreground">
                {t("receiverRemembered")}{" "}
                <button type="button" onClick={forgetReceiver} className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-2">
                  {t("receiverClear")}
                </button>
              </p>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="name">{t("name")} <Req /></Label>
              <Input id="name" value={d.name} onChange={set("name")} aria-required autoComplete="name" maxLength={80} placeholder={t("namePlaceholder")} aria-invalid={!!fields.name || undefined} className="h-11 text-base md:text-sm" />
              {err("name")}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="phone">{t("phone")} <Req /></Label>
              <Input id="phone" value={d.phone} onChange={set("phone")} aria-required type="tel" inputMode="tel" autoComplete="tel" placeholder="012 345 678" aria-invalid={!!fields.phone || undefined} className="h-11 text-base md:text-sm" />
              {err("phone")}
            </div>
          </div>
          {/* optional: status messages on Telegram + the shop can chat with them (no button when the bot isn't set up) */}
          {telegramBotId && <TelegramConnect botId={telegramBotId} shop={shopSlug} user={d.telegram} onChange={setTelegram} />}
        </section>

        {/* where to deliver */}
        <section className="glass-panel flex min-w-0 flex-col gap-4 rounded-3xl p-4">
          <h2 className="font-semibold">{t("deliverTo")}</h2>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="province">{t("province")} <Req /></Label>
              {/* one tap: the phone's location picks the province (permission is asked only then) */}
              <Button type="button" variant="ghost" size="sm" className="glass-button relative h-9 px-3.5 text-primary after:absolute after:-inset-1 after:content-['']" disabled={locating} onClick={locateMe}>
                {locating ? <Loader2 className="animate-spin" aria-hidden /> : <LocateFixed aria-hidden />}
                {t(locating ? "locating" : "useMyLocation")}
              </Button>
            </div>
            <ProvincePicker
              id="province"
              value={d.provinceCode}
              onChange={(provinceCode) => {
                setLocError(undefined);
                pickProvince(provinceCode);
              }}
              invalid={!!fields.province || noDelivery}
            />
            {locError && <p role="alert" className="text-xs text-destructive">{t(locError)}</p>}
            {noDelivery && !fields.province && <p className="text-xs text-destructive">{t("noDelivery")}</p>}
            {err("province")}
            {!!options.length && (
              <fieldset className="mt-2 grid gap-2">
                <legend className="mb-2 text-sm font-medium">{t("deliveryService")} <Req /></legend>
                {options.map((option) => {
                  const fee = feeOf(option);
                  // the next price step: "spend $12 more for free delivery" / "… for $1.00 delivery"
                  const next = fee ? nextStep(option, netCents) : undefined;
                  return (
                    <label key={option.id} className="flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2 text-sm has-checked:border-primary">
                      <input
                        type="radio"
                        name="deliveryZoneId"
                        value={option.id}
                        checked={zone?.id === option.id}
                        onChange={() => {
                          setD((current) => ({ ...current, deliveryZoneId: option.id, payDriver: false }));
                          clear("deliveryZoneId");
                        }}
                      />
                      {option.logo && <Img src={option.logo} alt="" sizes="32px" contain className="size-8 shrink-0 rounded-md bg-background" />}
                      <span className="min-w-0 flex-1 wrap-break-word">
                        {option.name}
                        {option.eta && <span className="block text-xs text-muted-foreground">{t("eta", { eta: option.eta })}</span>}
                        {next && (
                          <span className="block text-xs text-primary">
                            {next.feeCents
                              ? t("cheaperMore", { amount: money(next.fromCents - netCents), fee: money(next.feeCents) })
                              : t("freeMore", { amount: money(next.fromCents - netCents) })}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 tabular-nums">{fee ? money(fee) : t("free")}</span>
                    </label>
                  );
                })}
                {err("deliveryZoneId")}
                {/* the shop lets this carrier's fee be paid to the driver on arrival: the customer chooses */}
                {canPayDriver && (
                  <Label className="flex min-h-11 items-start gap-3 rounded-lg bg-muted/60 px-3 py-2.5 font-normal">
                    <Checkbox className="mt-0.5" checked={d.payDriver} onCheckedChange={(on) => setD((x) => ({ ...x, payDriver: on === true }))} />
                    <span>
                      <span className="block text-sm font-medium">{t("payDriver")}</span>
                      <span className="block text-xs text-muted-foreground">{t("payDriverHint")}</span>
                    </span>
                  </Label>
                )}
              </fieldset>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="address">{t("address")} <Req /></Label>
            <Textarea id="address" value={d.address} onChange={set("address")} aria-required rows={2} maxLength={300} autoComplete="street-address" placeholder={t("addressPlaceholder")} aria-invalid={!!fields.address || undefined} className="text-base md:text-sm" />
            {err("address")}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="landmark">{t("landmark")} <Opt /></Label>
            <Input id="landmark" value={d.landmark} onChange={set("landmark")} maxLength={200} placeholder={t("landmarkPlaceholder")} className="h-11 text-base md:text-sm" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label asChild>
              <p>{t("mapUrl")} <Opt /></p>
            </Label>
            <MapPicker
              value={d.mapUrl}
              goTo={here}
              onChange={(mapUrl) => {
                set("mapUrl")({ target: { value: mapUrl } });
                provinceFromPin(mapUrl);
              }}
            />
            {err("mapUrl")}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="note">{t("note")} <Opt /></Label>
            <Textarea id="note" value={d.note} onChange={set("note")} rows={2} maxLength={500} placeholder={t("notePlaceholder")} className="text-base md:text-sm" />
          </div>
        </section>

        {/* payment: right after the summary on phones */}
        <fieldset className="glass-panel -order-1 flex min-w-0 flex-col gap-3 rounded-3xl p-4 md:order-none">
          <legend className="sr-only">{t("payment")}</legend>
          <p className="font-semibold" aria-hidden>{t("payment")}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ["cod", t("payCod"), t("payCodHint"), Banknote],
                // the shop turned KHQR on (Admin → Settings → Online payment): it takes the place of bank transfer —
                // the customer pays now with any banking app; off → bank transfer (the shop sends its account details)
                khqr ? (["khqr", t("payKhqr"), t("payKhqrHint"), QrCode] as const) : (["bank_transfer", t("payBank"), t("payBankHint"), Landmark] as const),
              ] as const
            ).map(([value, label, hint, Icon]) => {
              const on = d.payment === value;
              return (
                // liquid glass tiles: clear 3D glass; the picked one is lifted with a brand ring and its icon becomes a
                // glossy brand-colour bubble
                <label
                  key={value}
                  className={cn(
                    "glass-button flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl p-3 [--glass-press:1.02] has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                    on ? "bg-background/90 ring-2 ring-primary" : "hover:bg-background/75",
                  )}
                >
                  <input type="radio" name="payment" value={value} checked={on} onChange={() => setD((x) => ({ ...x, payment: value }))} className="sr-only" />
                  <span
                    className={cn(
                      "grid size-10 shrink-0 place-items-center rounded-full transition-colors duration-200",
                      on ? "glass-gloss bg-primary/88 text-primary-foreground" : "glass-button text-primary",
                    )}
                    aria-hidden
                  >
                    <Icon className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-sm", on ? "font-semibold" : "font-medium")}>{label}</span>
                    <span className="block text-xs text-muted-foreground">{hint}</span>
                  </span>
                </label>
              );
            })}
          </div>
          {/* KHQR picked but the shop turned it off meanwhile */}
          {err("payment")}
        </fieldset>
      </div>

      {/* phones: the send button comes after the form (the summary is at the top) */}
      <div className="flex flex-col gap-3 md:hidden">{send}</div>

      {/* order summary: first on phones (see what you're ordering before filling the form); sticks beside the form on desktop */}
      <aside className="glass-panel order-first flex flex-col gap-4 rounded-3xl p-4 md:sticky md:top-4 md:order-none">
        <h2 className="font-semibold">{t("summary")}</h2>
        <ul className="flex flex-col gap-3">
          {items.map((i) => (
            <li key={i.key} className="flex flex-col gap-2">
              <div className="flex gap-3">
              <Link href={path(`/products/${i.product.slug}`)} transitionTypes={NAV_BACK} className="shrink-0">
                <Img src={thumbUrl(i.image)} alt={pick(i.product.name, lang)} sizes="56px" className="size-14 rounded-lg" />
              </Link>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="flex items-start gap-2">
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="line-clamp-2 text-sm">{pick(i.product.name, lang)}</span>
                    {/* the picked variant: its own line, small, bold, in the shop colour */}
                    {vname(i) && <span className="text-xs font-semibold text-primary">{vname(i)}</span>}
                  </span>
                  <span className="flex flex-col items-end">
                    {/* wholesale step reached: the normal total crossed out above the lower one */}
                    {i.price < i.fullPrice && <span className="text-xs text-muted-foreground line-through tabular-nums">{formatPrice(i.fullPrice * i.qty)}</span>}
                    <span className="text-sm font-medium tabular-nums">{formatPrice(i.price * i.qty)}</span>
                    {/* the wholesale price this line gets: a small green tag under its total ("Wholesale price · …" for screen readers) */}
                    {i.price < i.fullPrice && (
                      <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-ok px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-ok-foreground tabular-nums">
                        <CheckCircle2 className="size-3" aria-hidden />
                        <span aria-hidden>{t("wholesaleEach", { price: formatPrice(i.price) })}</span>
                        <span className="sr-only">{t("wholesaleNow", { price: formatPrice(i.price) })}</span>
                      </span>
                    )}
                  </span>
                </div>
                {/* quantity: − stops at 1; the bin removes the line */}
                <div className="flex items-center justify-between">
                  <div className="flex h-8 items-center rounded-full border">
                    <Button type="button" variant="ghost" size="icon" className="size-8 rounded-full" aria-label={tc("less")} disabled={i.qty <= 1} onClick={() => setQty(i.key, Math.max(1, i.qty - 1))}>
                      <Minus className="size-3.5" aria-hidden />
                    </Button>
                    <QtyInput value={i.qty} onChange={(q) => setQty(i.key, q)} label={tc("quantity")} className="min-w-6 text-sm" />
                    <Button type="button" variant="ghost" size="icon" className="size-8 rounded-full" aria-label={tc("more")} disabled={i.qty >= MAX_QTY} onClick={() => setQty(i.key, i.qty + 1)}>
                      <Plus className="size-3.5" aria-hidden />
                    </Button>
                  </div>
                  <Button type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label={tc("remove")} onClick={() => setQty(i.key, 0)}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </div>
              </div>
              </div>
              {/* Buy X get Y reached: the free items, added by themselves; their price is taken off in the Discount row */}
              {i.free > 0 && (
                <p className="flex items-center justify-between gap-3 rounded-lg bg-ok px-3 py-2 text-xs font-semibold text-ok-foreground tabular-nums" aria-live="polite">
                  <span className="flex items-center gap-1.5">
                    <Gift className="size-3.5 shrink-0" aria-hidden />
                    {t("freeItems", { count: i.free })}
                  </span>
                  <span>{formatPrice(i.price * i.free)}</span>
                </p>
              )}
              {/* wholesale: full width under the line (the name column is too narrow for it) */}
              <WholesaleNote line={i} />
            </li>
          ))}
          {/* Buy X get Y: the free items that are another product, added by themselves */}
          {gifts.map((g) => (
            <li key={g.key} className="flex items-center gap-3 rounded-lg bg-ok p-2 pr-3" aria-live="polite">
              <Img src={thumbUrl(g.product.image)} alt="" sizes="44px" className="size-11 shrink-0 rounded-lg" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-sm">{pick(g.product.name, lang)}</span>
                {vname(g) && <span className="block text-xs font-semibold text-primary">{vname(g)}</span>}
                <span className="flex items-center gap-1.5 text-xs font-semibold text-ok-foreground tabular-nums">
                  <Gift className="size-3.5 shrink-0" aria-hidden />
                  {t("freeItems", { count: g.count })}
                </span>
              </span>
              <span className="shrink-0 text-sm font-medium tabular-nums">{money(g.cents * g.count)}</span>
            </li>
          ))}
          {/* Free gift price rules reached: added at $0 */}
          {presents.map((g) => (
            <li key={g.key} className="flex items-center gap-3 rounded-lg bg-ok p-2 pr-3" aria-live="polite">
              {g.image ? (
                <Img src={thumbUrl(g.image)} alt="" sizes="44px" className="size-11 shrink-0 rounded-lg" />
              ) : (
                <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-background text-primary">
                  <Gift className="size-5" aria-hidden />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-sm">{g.name}</span>
                <span className="flex items-center gap-1.5 text-xs font-semibold text-ok-foreground tabular-nums">
                  <Gift className="size-3.5 shrink-0" aria-hidden />
                  {t("freeItems", { count: g.count })}
                </span>
              </span>
              <span className="shrink-0 text-sm font-medium">{t("free")}</span>
            </li>
          ))}
        </ul>
        {/* Buy X deals on the way: green strips from edge to edge, between the products and the totals */}
        {hints.map((h) => (
          <DealBanner key={h.key} deal={h.deal} more={h.more} free={h.free} savedCents={h.savedCents} className="-mx-4" />
        ))}
        <FreeShipBar rules={freeRules} province={d.provinceCode} netCents={netCents} count={paidCount} />
        <Totals
          count={items.reduce((n, i) => n + i.qty + i.free, 0) + gifts.reduce((n, g) => n + g.count, 0) + presents.reduce((n, g) => n + g.count, 0)}
          subtotalCents={subtotalCents}
          discountCents={discountCents}
          service={zone?.name}
          // not known yet → a hint instead of an amount
          delivery={noDelivery ? t("notAvailable") : !zone ? t(d.provinceCode ? "chooseDeliveryService" : "chooseProvince") : null}
          payDriver={payDriver}
          deliveryFeeCents={deliveryFeeCents}
          totalCents={netCents + deliveryFeeCents}
        />
        {/* Free gift by amount / Free delivery still to reach: how much more */}
        {nextGift && (
          <p className="flex items-start gap-1.5 text-xs font-medium text-primary">
            <Gift className="mt-px size-3.5 shrink-0" aria-hidden />
            {t("giftMore", { amount: money(nextGift.moreCents), gift: nextGift.rule.gift.name })}
          </p>
        )}
        {nextSpend && (
          <p className="flex items-start gap-1.5 text-xs font-medium text-primary">
            <Tag className="mt-px size-3.5 shrink-0" aria-hidden />
            {t("spendMore", { amount: money(nextSpend.moreCents), off: offText(nextSpend.step) })}
          </p>
        )}
        {/* desktop: under the totals */}
        <div className="hidden flex-col gap-3 md:flex">{send}</div>
      </aside>
    </form>
  );
}

/**
 * Free delivery on the way: how much more (amount or items) with a bar that fills up, then a green "ships free" line once
 * reached. No province yet: only the rules for every province (it never promises what the address won't get).
 */
function FreeShipBar({ rules, province, netCents, count }: { rules: FreeDelivery[]; province: string; netCents: number; count: number }) {
  const t = useTranslations("checkout");
  const goals = rules
    .filter((r) => (province ? r.provinces.includes(province) : r.provinces.length >= PROVINCES.length))
    .map((r) => (r.has === "amount" ? { have: netCents, need: r.cents, items: false } : { have: count, need: r.buy, items: true }));
  if (!goals.length) return null;
  if (goals.some((g) => g.have >= g.need)) {
    return (
      <p role="status" className="flex items-center gap-2 rounded-xl bg-ok px-3 py-2.5 text-sm font-medium text-ok-foreground">
        <CheckCircle2 className="size-4 shrink-0" aria-hidden />
        {t("shipDone")}
      </p>
    );
  }
  // the closest one (the most already done)
  const goal = goals.reduce((a, b) => (b.have / b.need > a.have / a.need ? b : a));
  const more = goal.need - goal.have;
  const b = (chunks: React.ReactNode) => <b className="font-semibold text-foreground">{chunks}</b>;
  const text = goal.items ? t.rich("shipMoreItems", { count: more, b }) : t.rich("shipMore", { amount: money(more), b });
  return (
    <div className="flex flex-col gap-2 rounded-xl border px-3 py-2.5">
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <Truck className="mt-0.5 size-4 shrink-0 text-ok-foreground" aria-hidden />
        <span>{text}</span>
      </p>
      {/* the text above says it already: the bar is only a picture */}
      <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
        {/* a sliver shows even at the start */}
        <div className="h-full rounded-full bg-ok-foreground transition-[width] duration-500" style={{ width: `${Math.max(4, Math.round((goal.have / goal.need) * 100))}%` }} />
      </div>
    </div>
  );
}

/** after sending: order number + what was ordered + where it goes */
function ReceiptView({ receipt: r }: { receipt: Receipt }) {
  const path = useShopPath();
  const t = useTranslations("checkout");
  const lang = useLocale() as Lang;
  const province = PROVINCES.find((p) => p.code === r.details.provinceCode);
  const rows: [string, string | undefined][] = [
    [t("name"), r.details.name],
    [t("phone"), r.details.phone],
    [t("province"), province && pick(province, lang)],
    [t("deliveryService"), r.deliveryZoneName],
    [t("address"), r.details.address],
    [t("landmark"), r.details.landmark],
    [t("mapUrl"), r.details.mapUrl],
    [t("note"), r.details.note],
    [t("payment"), t(r.details.payment === "cod" ? "payCod" : r.details.payment === "khqr" ? "payKhqr" : "payBank")],
  ];

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4">
      <div className="glass-panel flex flex-col items-center gap-2 rounded-3xl p-6 text-center">
        <CheckCircle2 className="size-10 text-primary" aria-hidden />
        <p className="font-semibold">{t("doneText")}</p>
        <p className="text-sm text-muted-foreground">
          {t("orderNo")} <span className="font-mono font-semibold text-foreground">{r.orderNo}</span>
        </p>
      </div>

      {/* KHQR: pay now, right here (the order is already saved; the shop sees it as paid once the bank confirms) */}
      {r.details.payment === "khqr" && <KhqrPay payKey={r.payKey} start={r.pay} />}

      <section className="glass-panel flex flex-col gap-3 rounded-3xl p-4">
        <h2 className="font-semibold">{t("summary")}</h2>
        <ul className="flex flex-col gap-3">
          {r.lines.map((l) => (
            <li key={l.key} className="flex items-center gap-3">
              <Img src={thumbUrl(l.image)} alt="" sizes="48px" className="size-12 shrink-0 rounded-lg" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-sm">{l.name}</span>
                <span className="text-xs text-muted-foreground tabular-nums">× {l.qty}</span>
              </span>
              <span className="text-sm font-medium tabular-nums">{money(l.cents)}</span>
            </li>
          ))}
        </ul>
        <Totals
          count={r.lines.reduce((n, l) => n + l.qty, 0)}
          subtotalCents={r.subtotalCents}
          discountCents={r.discountCents}
          service={r.deliveryZoneName}
          delivery={null}
          payDriver={!!r.deliveryPayDriver}
          deliveryFeeCents={r.deliveryFeeCents}
          totalCents={r.totalCents}
        />
      </section>

      <section className="glass-panel rounded-3xl p-4">
        <h2 className="mb-2 font-semibold">{t("deliverTo")}</h2>
        <dl className="flex flex-col gap-1.5 text-sm">
          {rows
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="grid grid-cols-[120px_1fr] gap-2">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="break-words">{v}</dd>
              </div>
            ))}
        </dl>
      </section>

      <Button asChild className="h-12 rounded-full text-base">
        <Link href={path()} transitionTypes={NAV_BACK}>{t("backToShop")}</Link>
      </Button>
    </div>
  );
}

// the receiver's name + phone from the last order on this device, per shop (filled in next time; "Clear" forgets it)
const RECEIVER_KEY = (shop: string) => `receiver:${shop}`;
function savedReceiver(shop: string): { name: string; phone: string } {
  try {
    const r = JSON.parse(localStorage.getItem(RECEIVER_KEY(shop)) ?? "null") as { name?: unknown; phone?: unknown } | null;
    if (r && typeof r.name === "string" && typeof r.phone === "string") return { name: r.name.slice(0, 80), phone: r.phone.slice(0, 40) };
  } catch {}
  return { name: "", phone: "" };
}

// the connected Telegram, remembered per shop; same 30 days as the server accepts (verifyTelegramLogin in lib/telegram.ts).
// An old-style connection (before OpenID login: no "sig") is dropped → connect again.
const TG_KEY = (shop: string) => `telegram:${shop}`;
const TG_MAX_AGE = 30 * 86_400;

function savedTelegram(shop: string): TelegramUser | null {
  try {
    const user = JSON.parse(localStorage.getItem(TG_KEY(shop)) ?? "null") as TelegramUser | null;
    if (user && typeof user.sig === "string" && typeof user.id === "string" && Date.now() / 1000 - user.auth_date < TG_MAX_AGE) return user;
    localStorage.removeItem(TG_KEY(shop)); // too old (or broken): connect again
  } catch {}
  return null;
}

/**
 * Opens Log In with Telegram (OpenID Connect) in a popup; the person confirms in their Telegram app and the popup
 * posts back a signed id_token (null = closed/refused). Same request as Telegram's telegram-login.js, but with ONE
 * redirect_uri for every shop (that script uses the current page, and BotFather wants each Redirect URI exactly).
 * @BotFather → bot → Login Widget: Redirect URI `<site>/checkout`, Trusted Origin `<site>`.
 */
function telegramLogin(clientId: string, lang: string): Promise<string | null> {
  const OIDC = "https://oauth.telegram.org";
  const url = new URL(`${OIDC}/auth`);
  url.search = new URLSearchParams({
    response_type: "post_message",
    client_id: clientId,
    redirect_uri: `${location.origin}/checkout`,
    // profile = name/username/photo; bot_access = the bot may message them (no Start in the bot needed)
    scope: "openid profile telegram:bot_access",
    lang,
  }).toString();
  const w = 550, h = 650;
  const popup = window.open(url, "telegram_oidc_login", `width=${w},height=${h},left=${Math.max(0, (screen.width - w) / 2)},top=${Math.max(0, (screen.height - h) / 2)}`);
  if (!popup) return Promise.resolve(null);
  return new Promise((resolve) => {
    let done = false;
    const finish = (token: string | null) => {
      if (done) return;
      done = true;
      window.removeEventListener("message", onMessage);
      resolve(token);
    };
    function onMessage(e: MessageEvent) {
      if (e.origin !== OIDC || e.source !== popup) return;
      let data: { event?: string; result?: unknown; error?: unknown } | null = null;
      try {
        data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {}
      if (data?.event === "auth_result") finish(typeof data.result === "string" && !data.error ? data.result : null);
    }
    window.addEventListener("message", onMessage);
    const watch = setInterval(() => {
      if (popup.closed) {
        clearInterval(watch);
        // the token can arrive just before the popup closes itself
        setTimeout(() => finish(null), 300);
      }
    }, 300);
  });
}

/**
 * "Connect Telegram": Log In with Telegram (telegramLogin above); the server checks the id_token and returns our pass.
 */
function TelegramConnect({ botId, shop, user, onChange }: { botId: string; shop: string; user: TelegramUser | null; onChange: (u: TelegramUser | null) => void }) {
  const t = useTranslations("checkout");
  const lang = useLocale();
  const [busy, setBusy] = useState(false);
  const name = user?.name;

  async function connect() {
    const idToken = await telegramLogin(botId, lang);
    if (!idToken) return; // closed or refused
    setBusy(true);
    try {
      const res = await connectTelegram(shop, idToken);
      if (res.ok && res.data) onChange(res.data);
    } catch {}
    setBusy(false);
  }

  // one row under name/phone, same shape before and after connecting: icon/photo · two lines of text · button
  return (
    <div className="flex items-center gap-3 border-t pt-4">
      {user ? (
        <Avatar className="size-10">
          {user.photo_url && <AvatarImage src={user.photo_url} alt="" className="object-cover" />}
          <AvatarFallback className="text-sm font-semibold">{Array.from(name ?? "")[0]?.toUpperCase()}</AvatarFallback>
        </Avatar>
      ) : (
        <TelegramCircleIcon className="size-10 shrink-0 text-telegram" />
      )}
      <div className="min-w-0 flex-1">
        {user ? (
          <>
            <p className="truncate text-sm font-medium">{[name, user.username && `@${user.username}`].filter(Boolean).join(" · ")}</p>
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <CheckCircle2 className="size-3.5 shrink-0 text-telegram" aria-hidden />
              {t("tgConnected")}
            </p>
          </>
        ) : (
          <>
            <p className="text-sm font-medium">
              Telegram <Opt />
            </p>
            <p className="text-xs text-muted-foreground">{t("tgConnectHint")}</p>
          </>
        )}
      </div>
      {user ? (
        <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 rounded-full" aria-label={t("tgDisconnect")} onClick={() => onChange(null)}>
          <X aria-hidden />
        </Button>
      ) : (
        <Button type="button" onClick={connect} disabled={busy} className="relative h-9 shrink-0 rounded-full bg-telegram px-4 text-white after:absolute after:-inset-1 after:content-[''] hover:bg-telegram/90">
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
          {t("tgConnect")}
        </Button>
      )}
    </div>
  );
}

/**
 * under a cart line, full width: the next wholesale step — "Buy 3000+ for $10.00 each" with a "+2,900" button that
 * raises the quantity to it in one tap (the price already reached is the green tag under the line's total)
 */
function WholesaleNote({ line }: { line: ReturnType<typeof useCart>["items"][number] }) {
  const t = useTranslations("checkout");
  const format = useFormatter();
  const { key, product, image, size, qty } = line;
  const next = wholesaleSteps(product, image).find((s) => s.minQty > qty && unitPrice(product, image, size?.id, s.minQty) < line.price);
  if (!next) return null;
  return (
        <div className="flex items-center gap-2 rounded-lg bg-muted/70 py-1 pr-1 pl-3 text-xs text-muted-foreground">
          <Tag className="size-4 shrink-0 text-primary" aria-hidden />
          <span className="min-w-0 flex-1">
            {t("wholesaleNext", { qty: format.number(next.minQty), price: formatPrice(unitPrice(product, image, size?.id, next.minQty)) })}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 shrink-0 rounded-full bg-background px-3 text-xs font-semibold tabular-nums"
            aria-label={t("wholesaleAdd", { count: format.number(next.minQty - qty) })}
            onClick={() => setQty(key, next.minQty)}
          >
            +{format.number(next.minQty - qty)}
          </Button>
        </div>
  );
}

/** the money part of the summary (checkout + receipt): soft grey panel — subtotal (· items), delivery (service on a
 *  small line under it), then the total under a dashed line */
function Totals({ count, subtotalCents, discountCents, service, delivery, payDriver, deliveryFeeCents, totalCents }: {
  count: number;
  subtotalCents: number;
  /** Buy X get Y deals and Spend & save, 0 = none */
  discountCents: number;
  /** the delivery service picked (J&T Express…) */
  service?: string;
  /** a hint shown instead of the fee while it isn't known (choose a province first…), null = show the fee */
  delivery: string | null;
  payDriver: boolean;
  deliveryFeeCents: number;
  totalCents: number;
}) {
  const t = useTranslations("checkout");
  const free = delivery === null && !payDriver && !deliveryFeeCents;
  return (
    <dl className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-2.5 rounded-xl bg-muted/60 p-4 text-sm tabular-nums">
      <dt className="text-muted-foreground">
        {t("subtotal")}
        <span className="text-xs"> · {t("itemsCount", { count })}</span>
      </dt>
      <dd className="text-right">{money(subtotalCents)}</dd>
      {discountCents > 0 && (
        <>
          <dt className="text-muted-foreground">{t("discount")}</dt>
          <dd className="text-right font-medium text-ok-foreground">−{money(discountCents)}</dd>
        </>
      )}
      <dt className="text-muted-foreground">
        {t("delivery")}
        {service && delivery === null && <span className="block text-xs">{service}</span>}
      </dt>
      <dd className={cn("text-right", delivery !== null && "text-xs text-muted-foreground", free && "font-medium text-ok-foreground")}>
        {delivery ?? (payDriver ? t("payDriverShort") : deliveryFeeCents ? money(deliveryFeeCents) : t("free"))}
      </dd>
      {/* one row across both columns, so the dashed line runs unbroken */}
      <div className="col-span-2 mt-1 grid grid-cols-subgrid items-baseline border-t border-dashed pt-3">
        <dt className="text-base font-semibold">{t("total")}</dt>
        <dd className="text-right text-xl font-bold text-primary">{money(totalCents)}</dd>
      </div>
    </dl>
  );
}
