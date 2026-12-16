"use client";

import { ArrowLeft, ImageOff, Loader2, Minus, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { Opt, Req } from "@/components/FieldMark";
import { Img } from "@/components/Img";
import { QtyInput } from "@/components/QtyInput";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toCents } from "@/lib/money";
import { MAX_QTY } from "@/lib/orders";
import { PROVINCES } from "@/lib/provinces";
import type { ErrorCode } from "@/lib/result";
import { pick, type Product, thumbUrl, unitPrice, variantName } from "@/lib/shop";
import { cn } from "@/lib/utils";
import { editProducts, updateOrder } from "../../order-edit-actions";
import type { AdminOrder, OrderEditInput } from "../../order-types";
import { localPhone, money } from "../../order-ui";

/** one row of the form: a line already in the order (`id`), or a product added now (`slug` + photo + size) */
type Line = {
  key: string;
  id?: string;
  slug?: string;
  image?: string;
  size?: string;
  name: string;
  variant: string | null;
  imageUrl: string | null;
  qty: number;
  /** unit price in dollars as typed */
  price: string;
  /** added lines: the price was typed by hand (else it follows the shop price for the quantity) */
  typed?: boolean;
  /** lines already in the order: the unit price it was saved with (cents) */
  savedCents?: number;
};

const dollars = (cents: number) => (cents / 100).toFixed(2);

/**
 * Edit order (Admin → Orders → an order → Edit order): items (quantity, unit price, remove, add a product),
 * customer, delivery address, delivery fee, discount and payment method — with the totals worked out live.
 * Closing with unsaved changes asks first. The server checks everything again (order-edit-actions.ts).
 */
export function OrderEditor({ order: o, open, onClose }: { order: AdminOrder; open: boolean; onClose: () => void }) {
  const t = useTranslations("admin.orderEdit");
  // the shop's products for "Add product": loaded the first time the editor opens (null = still loading)
  const [products, setProducts] = useState<Product[] | null>(null);
  useEffect(() => {
    if (!open || products) return;
    let live = true;
    editProducts().then((r) => live && setProducts(r.ok ? r.data! : []));
    return () => {
      live = false;
    };
  }, [open, products]);
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState(false);
  const close = () => (dirty ? setAsking(true) : onClose());
  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !next && close()}>
        <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
          {/* a new form each time it opens: it starts from the order as it is now */}
          {open && <EditForm order={o} products={products} onDirty={setDirty} onClose={close} onSaved={() => { setDirty(false); onClose(); }} />}
        </DialogContent>
      </Dialog>

      {/* unsaved changes: keep editing (default) or throw them away */}
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent className="sm:max-w-sm" overlayClassName="bg-black/30 supports-backdrop-filter:backdrop-blur-none">
          <DialogHeader>
            <DialogTitle>{t("discardTitle")}</DialogTitle>
            <DialogDescription>{t("discardText")}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-row justify-end">
            <Button variant="outline" size="sm" onClick={() => setAsking(false)} autoFocus>
              {t("keepEditing")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="text-destructive"
              onClick={() => {
                setAsking(false);
                setDirty(false);
                onClose();
              }}
            >
              {t("discard")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function EditForm({ order: o, products, onDirty, onClose, onSaved }: {
  order: AdminOrder;
  products: Product[] | null;
  onDirty: (dirty: boolean) => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("admin.orderEdit");
  const ta = useTranslations("admin.orders");
  const te = useTranslations("errors");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();

  // ---- the form, starting from the order ----
  const start0 = {
    name: o.customerName,
    phone: localPhone(o.customerPhone),
    provinceCode: o.provinceCode,
    address: o.addressLine,
    landmark: o.landmark ?? "",
    mapUrl: o.mapUrl ?? "",
    note: o.note ?? "",
    payment: o.paymentMethod,
    deliveryFee: o.deliveryPayDriver ? "" : dollars(o.deliveryFeeCents),
    payDriver: o.deliveryPayDriver,
    discount: o.discountCents ? dollars(o.discountCents) : "",
  };
  const [form, setForm] = useState(start0);
  const [lines, setLines] = useState<Line[]>(() =>
    o.items.map((i) => ({ key: i.id, id: i.id, name: i.name, variant: i.variant, imageUrl: i.imageUrl, qty: i.quantity, price: dollars(i.unitPriceCents), savedCents: i.unitPriceCents })),
  );
  const [fields, setFields] = useState<Record<string, ErrorCode>>({});
  const [error, setError] = useState<ErrorCode>();
  // someone else changed the order (or it was shipped meanwhile): saving is off until it is opened again
  const [stale, setStale] = useState(false);

  // a field's server error goes away once it is changed
  const clearField = (k: string) =>
    setFields((f) => {
      const next = { ...f };
      delete next[k];
      return next;
    });
  const touch = () => {
    onDirty(true);
    setError(undefined);
  };
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    clearField(k === "provinceCode" ? "province" : k);
    touch();
  };
  const product = (slug?: string) => products?.find((p) => p.slug === slug);
  // an added line's shop price for its quantity (variant, size and wholesale step, like checkout)
  const shopCents = (l: Line) => {
    const p = product(l.slug);
    return p ? Math.round(unitPrice(p, l.image ?? p.image, l.size, l.qty) * 100) : null;
  };
  const priceOf = (l: Line) => (l.slug && !l.typed ? dollars(shopCents(l) ?? 0) : l.price);
  const setLine = (key: string, patch: Partial<Line>) => {
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    clearField("lines");
    touch();
  };
  const removeLine = (key: string) => {
    setLines((all) => all.filter((l) => l.key !== key));
    touch();
  };
  function addProduct(p: Product, image: string, size?: string) {
    // the same product + option + size already added → one more of it
    const same = lines.find((l) => l.slug === p.slug && l.image === image && l.size === size);
    if (same) return setLine(same.key, { qty: Math.min(same.qty + 1, MAX_QTY) });
    const v = variantName(p, image);
    const sizeName = p.sizes?.find((z) => z.id === size)?.name;
    setLines((all) => [
      ...all,
      {
        key: crypto.randomUUID(),
        slug: p.slug,
        image,
        size,
        name: pick(p.name, locale),
        variant: [v && (v.label || t("option") + " " + v.n), sizeName].filter(Boolean).join(" · ") || null,
        imageUrl: image || p.image || null,
        qty: 1,
        price: "",
      },
    ]);
    touch();
  }

  // ---- totals, live ----
  const lineCents = lines.map((l) => {
    const c = toCents(priceOf(l));
    return c === null || Number.isNaN(c) ? null : c * l.qty;
  });
  const subtotal = lineCents.reduce<number>((n, c) => n + (c ?? 0), 0);
  const feeCents = form.payDriver ? 0 : (toCents(form.deliveryFee) ?? 0);
  const discountCents = toCents(form.discount) ?? 0;
  const valid = !lineCents.includes(null) && !Number.isNaN(feeCents) && !Number.isNaN(discountCents);
  const total = subtotal + feeCents - discountCents;

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!lines.length) return setError("noItems");
    const input: OrderEditInput = {
      ...form,
      updatedAt: o.updatedAt,
      // added lines: "" = the server works out the shop price (same rules); typed prices are sent as typed
      lines: lines.map((l) => (l.id ? { id: l.id, qty: l.qty, price: l.price } : { slug: l.slug!, image: l.image ?? "", size: l.size, qty: l.qty, price: l.typed ? l.price : "" })),
    };
    start(async () => {
      const r = await updateOrder(o.id, input);
      if (r.ok) return onSaved();
      setFields(r.fields ?? {});
      setError(r.fields ? undefined : r.error);
      if (r.error === "orderChanged" || r.error === "orderLocked") {
        setStale(true);
        router.refresh();
      }
    });
  }

  const err = (k: string) => fields[k] && <p className="text-xs text-destructive">{te(fields[k])}</p>;
  const lineError = (l: Line, i: number) => lineCents[i] === null && <p className="text-xs text-destructive">{te("badPrice")}</p>;
  const changedTotal = total !== o.totalCents;

  return (
    <form onSubmit={save} noValidate className="flex min-h-0 flex-1 flex-col">
      <DialogHeader className="border-b px-6 pt-6 pb-4">
        <DialogTitle className="text-lg">{t("title", { order: o.orderNo })}</DialogTitle>
        <DialogDescription>{t("intro")}</DialogDescription>
      </DialogHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 py-5">
        {/* ---- items ---- */}
        <Section title={t("sectionItems")} action={<AddProduct products={products} onAdd={addProduct} />}>
          {lines.length ? (
            <ul className="flex flex-col divide-y rounded-xl border">
              {lines.map((l, i) => {
                const shop = l.slug ? shopCents(l) : null;
                return (
                  <li key={l.key} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      {l.imageUrl ? (
                        <Img src={thumbUrl(l.imageUrl)} alt="" sizes="48px" className="size-12 shrink-0 rounded-lg" />
                      ) : (
                        <div className="relative size-12 shrink-0 rounded-lg bg-foreground/5">
                          <ImageOff className="absolute inset-0 m-auto size-5 text-muted-foreground/40" aria-hidden />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-medium">
                          {l.name}
                          {!l.id && <span className="ml-1.5 rounded-full bg-info px-1.5 py-0.5 align-middle text-[11px] font-semibold text-info-foreground">{t("newLine")}</span>}
                        </p>
                        {l.variant && <p className="truncate text-xs text-muted-foreground">{l.variant}</p>}
                      </div>
                      <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 rounded-md text-muted-foreground hover:text-destructive sm:hidden" onClick={() => removeLine(l.key)} aria-label={t("remove", { name: l.name })}>
                        <Trash2 aria-hidden />
                      </Button>
                    </div>

                    <div className="flex items-start gap-3 sm:items-center">
                      {/* quantity: − number ＋ (the number can be typed) */}
                      <div className="flex h-11 shrink-0 items-center rounded-full border">
                        <Button type="button" variant="ghost" size="icon" className="h-10 w-9 rounded-full" disabled={l.qty <= 1} onClick={() => setLine(l.key, { qty: l.qty - 1 })} aria-label={t("less")}>
                          <Minus className="size-4" aria-hidden />
                        </Button>
                        <QtyInput value={l.qty} onChange={(qty) => setLine(l.key, { qty })} label={t("quantity", { name: l.name })} className="min-w-6 text-sm" />
                        <Button type="button" variant="ghost" size="icon" className="h-10 w-9 rounded-full" disabled={l.qty >= MAX_QTY} onClick={() => setLine(l.key, { qty: l.qty + 1 })} aria-label={t("more")}>
                          <Plus className="size-4" aria-hidden />
                        </Button>
                      </div>
                      {/* unit price: added lines follow the shop price until one is typed */}
                      <div className="flex w-28 flex-col gap-1">
                        <Input
                          inputMode="decimal"
                          value={priceOf(l)}
                          onChange={(e) => setLine(l.key, { price: e.target.value.replace(/[^\d.]/g, "").slice(0, 12), typed: true })}
                          aria-label={t("unitPriceOf", { name: l.name })}
                          aria-invalid={lineCents[i] === null || undefined}
                          className="h-11 text-right tabular-nums"
                        />
                        {lineError(l, i)}
                        {/* what changed: the saved price, or the shop price with a way back to it */}
                        {l.savedCents !== undefined && toCents(l.price) !== l.savedCents && (
                          <p className="text-right text-xs text-muted-foreground tabular-nums">{t("was", { price: money(l.savedCents) })}</p>
                        )}
                        {l.slug && l.typed && shop !== null && toCents(l.price) !== shop && (
                          <button type="button" className="text-right text-xs text-primary underline-offset-2 hover:underline" onClick={() => setLine(l.key, { typed: false, price: "" })}>
                            {t("useShopPrice")} ({money(shop)})
                          </button>
                        )}
                      </div>
                      <p className="ml-auto min-w-20 pt-2.5 text-right text-sm font-semibold tabular-nums sm:pt-0">{lineCents[i] === null ? "—" : money(lineCents[i]!)}</p>
                      <Button type="button" variant="ghost" size="icon" className="hidden size-11 shrink-0 rounded-md text-muted-foreground hover:text-destructive sm:inline-flex" onClick={() => removeLine(l.key)} aria-label={t("remove", { name: l.name })}>
                        <Trash2 aria-hidden />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">{t("noItems")}</p>
          )}
          {err("lines")}
        </Section>

        {/* ---- customer ---- */}
        <Section title={t("sectionCustomer")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="oe-name" label={t("name")} required error={err("name")}>
              <Input id="oe-name" value={form.name} onChange={(e) => set("name", e.target.value)} maxLength={80} aria-required aria-invalid={!!fields.name || undefined} className="h-11" />
            </Field>
            <Field id="oe-phone" label={t("phone")} required error={err("phone")}>
              <Input id="oe-phone" type="tel" inputMode="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} maxLength={30} aria-required aria-invalid={!!fields.phone || undefined} className="h-11" />
            </Field>
          </div>
        </Section>

        {/* ---- delivery address ---- */}
        <Section title={t("sectionDelivery")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="oe-province" label={t("province")} required error={err("province")}>
              <Select value={form.provinceCode} onValueChange={(v) => set("provinceCode", v)}>
                <SelectTrigger id="oe-province" aria-required aria-invalid={!!fields.province || undefined} className="h-11! w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROVINCES.map((p) => (
                    <SelectItem key={p.code} value={p.code}>{locale === "en" ? p.en : p.km}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field id="oe-landmark" label={t("landmark")} error={err("landmark")}>
              <Input id="oe-landmark" value={form.landmark} onChange={(e) => set("landmark", e.target.value)} maxLength={200} className="h-11" />
            </Field>
            <Field id="oe-address" label={t("address")} required error={err("address")} className="sm:col-span-2">
              <Textarea id="oe-address" value={form.address} onChange={(e) => set("address", e.target.value)} maxLength={300} rows={2} aria-required aria-invalid={!!fields.address || undefined} />
            </Field>
            <Field id="oe-map" label={t("mapUrl")} error={err("mapUrl")} className="sm:col-span-2">
              <Input id="oe-map" type="url" inputMode="url" value={form.mapUrl} onChange={(e) => set("mapUrl", e.target.value.trim())} maxLength={500} placeholder="https://maps.app.goo.gl/…" aria-invalid={!!fields.mapUrl || undefined} className="h-11" />
            </Field>
            <Field id="oe-note" label={t("note")} error={err("note")} className="sm:col-span-2">
              <Textarea id="oe-note" value={form.note} onChange={(e) => set("note", e.target.value)} maxLength={500} rows={2} />
            </Field>
          </div>
        </Section>

        {/* ---- fees + payment ---- */}
        <Section title={t("sectionTotals")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-3">
              <Field id="oe-fee" label={t("deliveryFee")} error={err("deliveryFee")}>
                <Input
                  id="oe-fee"
                  inputMode="decimal"
                  value={form.payDriver ? "" : form.deliveryFee}
                  disabled={form.payDriver}
                  onChange={(e) => set("deliveryFee", e.target.value.replace(/[^\d.]/g, "").slice(0, 12))}
                  placeholder="0.00"
                  aria-invalid={!!fields.deliveryFee || Number.isNaN(feeCents) || undefined}
                  className="h-11 tabular-nums"
                />
                <p className="text-xs text-muted-foreground">{o.deliveryZoneName}</p>
              </Field>
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <Switch checked={form.payDriver} onCheckedChange={(v) => set("payDriver", v)} />
                <span>
                  {t("payDriver")}
                  {form.payDriver && <span className="block text-xs text-muted-foreground">{t("payDriverHint")}</span>}
                </span>
              </label>
            </div>
            <div className="flex flex-col gap-3">
              <Field id="oe-discount" label={t("discount")} error={err("discount")}>
                <Input
                  id="oe-discount"
                  inputMode="decimal"
                  value={form.discount}
                  onChange={(e) => set("discount", e.target.value.replace(/[^\d.]/g, "").slice(0, 12))}
                  placeholder="0.00"
                  aria-invalid={!!fields.discount || Number.isNaN(discountCents) || undefined}
                  className="h-11 tabular-nums"
                />
              </Field>
              <div className="flex flex-col gap-1.5">
                <Label id="oe-payment">{t("paymentMethod")} <Req /></Label>
                {/* a KHQR order stays KHQR (its online payment is tied to it): shown, not changeable */}
                <RadioGroup aria-labelledby="oe-payment" value={form.payment} onValueChange={(v) => set("payment", v as typeof form.payment)} disabled={o.paymentMethod === "khqr"} className="flex flex-wrap gap-x-5 gap-y-1">
                  {(o.paymentMethod === "khqr" ? (["khqr"] as const) : (["cod", "bank_transfer"] as const)).map((m) => (
                    <label key={m} className="flex min-h-11 items-center gap-2 text-sm">
                      <RadioGroupItem value={m} />
                      {ta(`paymentMethods.${m}`)}
                    </label>
                  ))}
                </RadioGroup>
              </div>
            </div>
          </div>
        </Section>

        {error && <p role="alert" className="text-sm text-destructive">{te(error)}</p>}
      </div>

      {/* totals stay in view while editing; then Cancel / Save */}
      <div className="border-t bg-muted/40 px-6 py-3">
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm tabular-nums">
          <dt className="text-muted-foreground">{t("subtotal")}</dt>
          <dd className="text-right">{money(subtotal)}</dd>
          <dt className="text-muted-foreground">{ta("delivery")}</dt>
          <dd className="text-right">{form.payDriver ? ta("payDriver") : Number.isNaN(feeCents) ? "—" : feeCents ? money(feeCents) : ta("free")}</dd>
          {discountCents > 0 && (
            <>
              <dt className="text-muted-foreground">{ta("discount")}</dt>
              <dd className="text-right text-ok-foreground">−{money(discountCents)}</dd>
            </>
          )}
          <dt className="font-semibold">{t("total")}</dt>
          <dd className="text-right text-base font-semibold">
            {valid ? money(total) : "—"}
            {valid && changedTotal && <span className="ml-2 text-xs font-normal text-muted-foreground">{t("was", { price: money(o.totalCents) })}</span>}
          </dd>
        </dl>
      </div>
      <DialogFooter className="flex-row border-t px-6 py-4">
        <Button type="button" variant="outline" className="h-11 flex-1" onClick={onClose}>{t("cancel")}</Button>
        <Button type="submit" className="h-11 flex-1" disabled={pending || stale || !valid || !lines.length}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          {t("save")}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex min-h-8 items-center gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {children}
    </section>
  );
}

function Field({ id, label, required, error, className, children }: { id: string; label: string; required?: boolean; error?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id}>
        {label} {required ? <Req /> : <Opt />}
      </Label>
      {children}
      {error}
    </div>
  );
}

/**
 * "Add product": search the shop's products; a product with options / sizes asks which one first.
 * Its price is the shop's (with the wholesale step for the quantity) until a price is typed on the line.
 */
function AddProduct({ products, onAdd }: { products: Product[] | null; onAdd: (p: Product, image: string, size?: string) => void }) {
  const t = useTranslations("admin.orderEdit");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<Product | null>(null);
  const [image, setImage] = useState<string>();
  const [size, setSize] = useState<string>();
  const variants = (chosen?.variants ?? []).filter((v) => v.image);
  const reset = () => {
    setChosen(null);
    setImage(undefined);
    setSize(undefined);
  };
  const add = (p: Product, img: string, sz?: string) => {
    onAdd(p, img, sz);
    setOpen(false);
    reset();
  };
  const choose = (p: Product) => {
    const vs = (p.variants ?? []).filter((v) => v.image);
    // nothing to choose → added at once
    if (!vs.length && (p.sizes?.length ?? 0) <= 1) return add(p, p.image, p.sizes?.[0]?.id);
    setChosen(p);
    setImage(vs.length ? undefined : p.image);
    setSize(p.sizes?.[0]?.id);
  };

  return (
    <Popover open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }} modal>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={!products}>
          {products ? <Plus aria-hidden /> : <Loader2 className="animate-spin" aria-hidden />}
          {t("addProduct")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] p-0">
        {!chosen ? (
          <Command>
            <CommandInput placeholder={t("searchProduct")} />
            <CommandList className="max-h-72">
              <CommandEmpty>{t("noProduct")}</CommandEmpty>
              {(products ?? []).map((p) => (
                <CommandItem key={p.slug} value={`${pick(p.name, locale)} ${p.brand ?? ""} ${p.slug}`} onSelect={() => choose(p)} className="gap-3 py-2">
                  {p.image ? <Img src={thumbUrl(p.image)} alt="" sizes="36px" className="size-9 shrink-0 rounded-md" /> : <div className="size-9 shrink-0 rounded-md bg-foreground/5" />}
                  <span className="min-w-0 flex-1 truncate">{pick(p.name, locale)}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{money(Math.round(p.price * 100))}</span>
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        ) : (
          // the product has options / sizes: pick them, then add
          <div className="flex flex-col gap-3 p-3">
            {/* back to the product list */}
            <button type="button" className="flex min-h-11 min-w-0 items-center gap-2 text-left text-sm font-medium hover:underline" onClick={reset}>
              <ArrowLeft className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="truncate">{pick(chosen.name, locale)}</span>
            </button>
            {variants.length > 0 && (
              <Choices label={t("option")} value={image} onChange={setImage} items={variants.map((v, i) => ({ value: v.image!, label: v.label || `${t("option")} ${i + 1}` }))} />
            )}
            {(chosen.sizes?.length ?? 0) > 1 && <Choices label={t("size")} value={size} onChange={setSize} items={chosen.sizes!.map((z) => ({ value: z.id, label: z.name }))} />}
            <Button type="button" size="sm" disabled={image === undefined} onClick={() => add(chosen, image!, size)}>
              <Plus aria-hidden />
              {t("addToOrder")}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function Choices({ label, value, onChange, items }: { label: string; value?: string; onChange: (v: string) => void; items: { value: string; label: string }[] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {items.map((x, i) => (
          <button
            key={`${x.value}-${i}`}
            type="button"
            role="radio"
            aria-checked={value === x.value}
            onClick={() => onChange(x.value)}
            className={cn(
              "relative h-8 rounded-full border px-3 text-sm transition-colors outline-none after:absolute after:-inset-1.5 focus-visible:ring-3 focus-visible:ring-ring/50",
              value === x.value ? "border-primary bg-primary/10 font-medium text-primary" : "hover:bg-muted",
            )}
          >
            {x.label}
          </button>
        ))}
      </div>
    </div>
  );
}
