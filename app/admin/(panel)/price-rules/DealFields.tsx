"use client";

import { ChevronDown, Plus, Settings, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Req } from "@/components/FieldMark";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { PriceRuleType } from "@/lib/generated/prisma/enums";
import { MAX_BUNDLE, MAX_QTY_STEPS } from "@/lib/price-rules";
import { PROVINCES } from "@/lib/provinces";
import type { ErrorCode } from "@/lib/result";
import { formatPrice, pick } from "@/lib/shop";
import { cn, latinDigits } from "@/lib/utils";
import { GiftDialog } from "../gifts/GiftDialog";
import { ProductsField } from "./ProductsField";
import { type ProductRow, ProductSelect } from "./ProductSelect";
import { type DealInput, dealQty, EMPTY_STEP, type SetInput, type StepInput, type TargetItem, type Targets } from "./types";

const UNIT = "relative h-6.5 min-w-9 px-2.5 text-xs text-muted-foreground after:absolute after:-inset-y-2.5 after:inset-x-0 hover:bg-transparent data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm";

type Field = "value" | "buy" | "get" | "ids" | "amount" | "gift" | "steps" | "set" | "provinces" | "frees";

function StepFields({ steps, spend, errors, onChange }: { spend?: boolean; steps: StepInput[]; errors: Record<string, ErrorCode>; onChange: (steps: StepInput[]) => void }) {
  const t = useTranslations("admin.priceRules");
  const te = useTranslations("errors");
  const set = (i: number, patch: Partial<StepInput>) => onChange(steps.map((s, n) => (n === i ? { ...s, ...patch } : s)));
  const row = "grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_2.25rem] items-start gap-2 sm:gap-3";
  const error = (key: string) => errors[key] && <p id={`rule-${key}-error`} role="alert" className="text-xs text-destructive">{te(errors[key])}</p>;
  return (
    <div role="group" aria-label={t(spend ? "spendSteps" : "steps")} className="flex flex-col gap-2">
      <p className="text-sm font-medium">{t(spend ? "spendSteps" : "steps")} <Req /></p>
      <div className="flex flex-col gap-2 rounded-xl border p-3">
        <div className={cn(row, "text-xs text-muted-foreground")} aria-hidden>
          <span>{t(spend ? "orderFrom" : "stepFrom")} <Req /></span>
          <span>{t("discount")} <Req /></span>
        </div>
        {steps.map((s, i) => (
          <div key={i} className={row}>
            <div className="flex min-w-0 flex-col gap-1">
              <InputGroup>
                <InputGroupInput
                  inputMode={spend ? "decimal" : "numeric"}
                  value={s.from}
                  onChange={(e) => set(i, { from: latinDigits(e.target.value) })}
                  placeholder={t("enter")}
                  maxLength={spend ? 9 : 7}
                  aria-label={t(spend ? "orderFromN" : "stepFromN", { n: i + 1 })}
                  aria-required
                  aria-invalid={!!errors[`steps.${i}.from`] || undefined}
                  aria-describedby={errors[`steps.${i}.from`] && `rule-steps.${i}.from-error`}
                />
                {spend && <InputGroupAddon align="inline-end" aria-hidden>$</InputGroupAddon>}
              </InputGroup>
              {error(`steps.${i}.from`)}
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <InputGroup>
                <InputGroupInput
                  inputMode="decimal"
                  value={s.value}
                  onChange={(e) => set(i, { value: latinDigits(e.target.value) })}
                  placeholder={t("enter")}
                  maxLength={9}
                  aria-label={t("stepDiscountN", { n: i + 1 })}
                  aria-required
                  aria-invalid={!!errors[`steps.${i}.value`] || undefined}
                  aria-describedby={errors[`steps.${i}.value`] && `rule-steps.${i}.value-error`}
                />
                <InputGroupAddon align="inline-end" className="py-0 pr-1">
                  <ToggleGroup type="single" spacing={1} value={s.mode} onValueChange={(v) => v && set(i, { mode: v as StepInput["mode"] })} aria-label={t("discountType")} className="rounded-full bg-muted p-0.5">
                    <ToggleGroupItem value="percent" className={UNIT} aria-label={t("percentOff")}>%</ToggleGroupItem>
                    <ToggleGroupItem value="amount" className={UNIT} aria-label={t("amountOff")}>$</ToggleGroupItem>
                  </ToggleGroup>
                </InputGroupAddon>
              </InputGroup>
              {error(`steps.${i}.value`)}
            </div>
            {/* at least one step */}
            <Button type="button" variant="ghost" size="icon" className="relative rounded-md text-muted-foreground after:absolute after:-inset-1 hover:text-destructive" disabled={steps.length === 1} onClick={() => onChange(steps.filter((_, n) => n !== i))} aria-label={t("removeStep", { n: i + 1 })} title={t("removeStep", { n: i + 1 })}>
              <X aria-hidden />
            </Button>
          </div>
        ))}
        {steps.length < MAX_QTY_STEPS && (
          <Button type="button" variant="outline" size="sm" className="relative self-start after:absolute after:-inset-y-1.5 after:inset-x-0" onClick={() => onChange([...steps, { ...EMPTY_STEP, mode: steps[steps.length - 1]?.mode ?? "percent" }])}>
            <Plus aria-hidden />
            {t("addStep")}
          </Button>
        )}
      </div>
      {error("steps")}
    </div>
  );
}

/** product rows with "× how many" and ✕, then "Add product": the products of a Bundle (`set`) or the free products of Buy X get Y (`frees`) */
function ProductRows({ field, label, items, list, errors, onChange, className }: {
  field: "set" | "frees";
  className?: string;
  label: string;
  items: TargetItem[];
  list: SetInput[];
  errors: Record<string, ErrorCode>;
  onChange: (patch: Partial<DealInput>, field: Field) => void;
}) {
  const t = useTranslations("admin.priceRules");
  const te = useTranslations("errors");
  const rows = useMemo(() => items.map((i): ProductRow => ({ id: i.id, name: i.name, note: i.category, image: i.image, price: formatPrice(i.priceCents / 100) })), [items]);
  const change = (next: SetInput[]) => onChange({ [field]: next }, field);
  const set = (i: number, patch: Partial<SetInput>) => change(list.map((x, n) => (n === i ? { ...x, ...patch } : x)));
  const error = (key: string) => errors[key] && <p id={`rule-${key}-error`} role="alert" className="text-xs text-destructive">{te(errors[key])}</p>;
  return (
    <div role="group" aria-label={label} className={cn("flex flex-col gap-1.5", className)}>
      {/* same metrics as <Label> so the rows line up with fields beside it (Buy) */}
      <p className="text-sm leading-none font-medium">{label} <Req /></p>
      {list.map((x, i) => {
        const others = new Set(list.filter((_, n) => n !== i).map((y) => y.id));
        return (
          <div key={i} className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <ProductSelect
                  id={`rule-${field}-${i}`}
                  label={t("setProductN", { n: i + 1 })}
                  // a product is in the list once: the other rows' products are left out
                  rows={rows.filter((y) => !others.has(y.id))}
                  value={x.id}
                  placeholder={t("chooseProduct")}
                  onChange={(id) => set(i, { id })}
                  invalid={!!errors[`${field}.${i}.id`]}
                  describedBy={errors[`${field}.${i}.id`] && `rule-${field}.${i}.id-error`}
                />
              </div>
              <InputGroup className="w-20 shrink-0">
                <InputGroupAddon aria-hidden>x</InputGroupAddon>
                <InputGroupInput
                  inputMode="numeric"
                  value={x.qty}
                  onChange={(e) => set(i, { qty: latinDigits(e.target.value) })}
                  maxLength={3}
                  aria-label={t("setQtyN", { n: i + 1 })}
                  aria-required
                  aria-invalid={!!errors[`${field}.${i}.qty`] || undefined}
                  aria-describedby={errors[`${field}.${i}.qty`] && `rule-${field}.${i}.qty-error`}
                />
              </InputGroup>
              <Button type="button" variant="outline" size="icon" className="relative shrink-0 rounded-md after:absolute after:-inset-1" onClick={() => change(list.filter((_, n) => n !== i))} aria-label={t("removeSetN", { n: i + 1 })} title={t("removeSetN", { n: i + 1 })}>
                <X aria-hidden />
              </Button>
            </div>
            {error(`${field}.${i}.id`)}
            {error(`${field}.${i}.qty`)}
          </div>
        );
      })}
      {error(field)}
      {list.length < MAX_BUNDLE && (
        <Button type="button" variant="outline" size="xs" className="relative self-start after:absolute after:-inset-y-2.5 after:inset-x-0" onClick={() => change([...list, { id: "", qty: "1" }])}>
          <Plus aria-hidden />
          {t("addProduct")}
        </Button>
      )}
    </div>
  );
}

function SetFields({ deal, items, errors, onChange }: { deal: DealInput; items: TargetItem[]; errors: Record<string, ErrorCode>; onChange: (patch: Partial<DealInput>, field: Field) => void }) {
  const t = useTranslations("admin.priceRules");
  const te = useTranslations("errors");
  const error = (key: string) => errors[key] && <p id={`rule-${key}-error`} role="alert" className="text-xs text-destructive">{te(errors[key])}</p>;
  const full = deal.set.reduce((n, x) => n + (items.find((i) => i.id === x.id)?.priceCents ?? 0) * (dealQty(x.qty) ?? 0), 0);
  return (
    <>
      <ProductRows field="set" label={t("setProducts")} items={items} list={deal.set} errors={errors} onChange={onChange} />

      <div className="flex max-w-xs flex-col gap-1.5">
        <Label htmlFor="rule-amount">{t("setPrice")} <Req /></Label>
        <InputGroup>
          <InputGroupInput
            id="rule-amount"
            inputMode="decimal"
            value={deal.amount}
            onChange={(e) => onChange({ amount: latinDigits(e.target.value) }, "amount")}
            placeholder={t("enter")}
            maxLength={9}
            aria-required
            aria-invalid={!!errors.amount || undefined}
            aria-describedby={errors.amount && "rule-amount-error"}
          />
          <InputGroupAddon align="inline-end" aria-hidden>$</InputGroupAddon>
        </InputGroup>
        {error("amount")}
        {full > 0 && <p className="text-xs text-muted-foreground tabular-nums">{t("setFull", { price: formatPrice(full / 100) })}</p>}
      </div>
    </>
  );
}

const ALL = [...PROVINCES.filter((p) => p.code === "12"), ...PROVINCES.filter((p) => p.code !== "12")];

/** Free delivery: what the order has to have (dollars or items), and the provinces it is for */
function DeliveryFields({ deal, errors, onChange }: { deal: DealInput; errors: Record<string, ErrorCode>; onChange: (patch: Partial<DealInput>, field: Field) => void }) {
  const t = useTranslations("admin.priceRules");
  const te = useTranslations("errors");
  const lang = useLocale();
  const field = deal.has === "items" ? "buy" : "amount";
  const n = ALL.filter((p) => deal.provinces.includes(p.code)).length;
  const [open, setOpen] = useState(true);
  return (
    <>
      <div className="grid grid-cols-2 items-start gap-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="text-sm leading-none font-medium">{t("orderHas")} <Req /></p>
          {/* both choices on screen, sharing the width; same height as the inputs */}
          <ToggleGroup type="single" spacing={1} value={deal.has} onValueChange={(v) => v && onChange({ has: v as DealInput["has"] }, field)} aria-label={t("orderHas")} className="h-9 w-full rounded-full border bg-muted p-0.5">
            <ToggleGroupItem value="amount" className={cn(UNIT, "h-full min-w-0 flex-1 px-1 text-xs sm:text-sm")}><span className="truncate">{t("hasAmount")}</span></ToggleGroupItem>
            <ToggleGroupItem value="items" className={cn(UNIT, "h-full min-w-0 flex-1 px-1 text-xs sm:text-sm")}><span className="truncate">{t("hasItems")}</span></ToggleGroupItem>
          </ToggleGroup>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <Label htmlFor="rule-at-least">{t("atLeast")} <Req /></Label>
          <InputGroup>
            <InputGroupInput
              id="rule-at-least"
              inputMode={field === "buy" ? "numeric" : "decimal"}
              value={deal[field]}
              onChange={(e) => onChange({ [field]: latinDigits(e.target.value) }, field)}
              placeholder={t("enter")}
              maxLength={field === "buy" ? 3 : 9}
              aria-required
              aria-invalid={!!errors[field] || undefined}
              aria-describedby={errors[field] && "rule-at-least-error"}
            />
            {field === "amount" && <InputGroupAddon align="inline-end" aria-hidden>$</InputGroupAddon>}
          </InputGroup>
          {errors[field] && <p id="rule-at-least-error" role="alert" className="text-xs text-destructive">{te(errors[field])}</p>}
        </div>
      </div>

      <div role="group" aria-label={t("zones")} className="flex flex-col gap-1.5">
        <p className="flex items-center justify-between gap-3 text-sm font-medium">
          <span>{t("zones")} <Req /></span>
          <span className="text-xs font-normal text-muted-foreground tabular-nums" aria-live="polite">{t("picked", { count: deal.provinces.length })}</span>
        </p>
        <div className="overflow-hidden rounded-xl border">
          {/* every province, Phnom Penh included; or tick single ones in the list (Phnom Penh first) */}
          <div className="flex items-center bg-muted/50">
            <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 px-3 py-2">
              <Checkbox checked={n === ALL.length} onCheckedChange={(v) => onChange({ provinces: v === true ? ALL.map((p) => p.code) : [] }, "provinces")} />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{t("allProvinces")}</span>
            </label>
            <button
              type="button"
              aria-expanded={open}
              aria-label={t("showProvinces")}
              onClick={() => setOpen(!open)}
              className="flex min-h-11 items-center gap-2 px-3 text-xs text-muted-foreground tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
            >
              {n}/{ALL.length}
              <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
            </button>
          </div>
          {open && (
            // relative: a checkbox in a form has a hidden absolute input; without it those of the rows out of view make the page taller
            <ul className="relative max-h-64 divide-y overflow-y-auto border-t">
              {ALL.map((p) => (
                <li key={p.code}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/50">
                    <Checkbox
                      checked={deal.provinces.includes(p.code)}
                      onCheckedChange={(v) => onChange({ provinces: v === true ? [...deal.provinces, p.code] : deal.provinces.filter((code) => code !== p.code) }, "provinces")}
                    />
                    <span className="min-w-0 flex-1 truncate text-sm">{pick(p, lang)}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
        {errors.provinces && <p role="alert" className="text-xs text-destructive">{te(errors.provinces)}</p>}
      </div>
    </>
  );
}

/** the Deal section of a built type: how many to buy / get, how much off, and for which products */
export function DealFields({ type, deal, targets, errors, onChange }: {
  type: PriceRuleType;
  deal: DealInput;
  targets: Targets;
  errors: Record<string, ErrorCode>;
  onChange: (patch: Partial<DealInput>, field: Field) => void;
}) {
  const t = useTranslations("admin.priceRules");
  const te = useTranslations("errors");
  const [giftProducts, setGiftProducts] = useState(false);
  const isGift = type === "free_gift";
  const byAmount = isGift && deal.by === "amount";
  const buyField = byAmount ? "amount" : "buy";
  const items = targets.items.map((i) => ({ id: i.id, name: i.name, note: i.category }));
  // a rule saved before gifts had their own list gives a shop product: it stays in the dropdown until another gift is chosen
  const oldGift = deal.giftFrom === "product" ? items.find((i) => i.id === deal.gift) : undefined;
  const giftRows = [...(oldGift ? [oldGift] : []), ...targets.gifts.map((g) => ({ id: g.id, name: g.name, note: g.category }))];

  /** a "how many" input */
  const qtyField = (k: "buy" | "get", label: string) => (
    <div key={k} className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={`rule-${k}`}>{label} <Req /></Label>
      <Input
        id={`rule-${k}`}
        inputMode="numeric"
        value={deal[k]}
        onChange={(e) => onChange({ [k]: latinDigits(e.target.value) }, k)}
        placeholder={t("enter")}
        maxLength={3}
        aria-required
        aria-invalid={!!errors[k] || undefined}
        aria-describedby={errors[k] && `rule-${k}-error`}
        className="h-9"
      />
      {errors[k] && <p id={`rule-${k}-error`} role="alert" className="text-xs text-destructive">{te(errors[k])}</p>}
    </div>
  );

  // the products the deal is for (to buy)
  const products = (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="rule-products">{type === "sale_price" ? t("appliesTo") : isGift || type === "buy_x_get_y" ? t("giftBuyProducts") : t("dealProducts")} <Req /></Label>
      <ProductsField
        id="rule-products"
        products={targets.items}
        ids={deal.ids}
        onChange={(ids) => onChange({ ids }, "ids")}
        placeholder={t("chooseProducts")}
        invalid={!!errors.ids}
        describedBy={errors.ids && "rule-ids-error"}
      />
      {errors.ids && <p id="rule-ids-error" role="alert" className="text-xs text-destructive">{te(errors.ids)}</p>}
      {type === "sale_price" && <p className="text-xs text-muted-foreground">{t("saleHint")}</p>}
      {/* money: a 30 ml and a 100 ml would cost the same */}
      {type === "sale_price" && deal.mode === "price" && <p className="text-xs text-warn-foreground">{t("newPriceHint")}</p>}
    </div>
  );

  return (
    <>
      {(type === "quantity_discount" || type === "spend_save") && <StepFields spend={type === "spend_save"} steps={deal.steps} errors={errors} onChange={(steps) => onChange({ steps }, "steps")} />}

      {/* every number of the deal on one row (phones too): buy · get / next · % off */}
      <div className={cn("grid items-start gap-3 empty:hidden", type === "buy_x_next_percent" ? "grid-cols-3" : type === "set_price" ? "grid-cols-2" : isGift || type === "sale_price" ? "grid-cols-[minmax(0,3fr)_minmax(0,2fr)] sm:grid-cols-2" : "")}>
        {/* X for a set price: Items · For $ */}
        {type === "set_price" &&
          (["buy", "amount"] as const).map((k) => (
            <div key={k} className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor={`rule-${k}`}>{k === "buy" ? t("setItems") : t("setFor")} <Req /></Label>
              <InputGroup>
                <InputGroupInput
                  id={`rule-${k}`}
                  inputMode={k === "buy" ? "numeric" : "decimal"}
                  value={deal[k]}
                  onChange={(e) => onChange({ [k]: latinDigits(e.target.value) }, k)}
                  placeholder={t("enter")}
                  maxLength={k === "buy" ? 7 : 9}
                  aria-required
                  aria-invalid={!!errors[k] || undefined}
                  aria-describedby={errors[k] && `rule-${k}-error`}
                />
                {k === "amount" && <InputGroupAddon align="inline-end" aria-hidden>$</InputGroupAddon>}
              </InputGroup>
              {errors[k] && <p id={`rule-${k}-error`} role="alert" className="text-xs text-destructive">{te(errors[k])}</p>}
            </div>
          ))}

        {/* Free gift: how many items to buy, or for how many dollars — chosen inside the field, like % / $ of a Sale price */}
        {isGift && (
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="rule-gift-buy">{byAmount ? t("giftAmount") : t("buyQty")} <Req /></Label>
            <InputGroup>
              <InputGroupInput
                id="rule-gift-buy"
                inputMode={byAmount ? "decimal" : "numeric"}
                value={deal[buyField]}
                onChange={(e) => onChange({ [buyField]: latinDigits(e.target.value) }, buyField)}
                placeholder={t("enter")}
                maxLength={byAmount ? 9 : 3}
                aria-required
                aria-invalid={!!errors[buyField] || undefined}
                aria-describedby={errors[buyField] && "rule-gift-buy-error"}
              />
              <InputGroupAddon align="inline-end" className="py-0 pr-1">
                <ToggleGroup type="single" spacing={1} value={deal.by} onValueChange={(v) => v && onChange({ by: v as DealInput["by"] }, buyField)} aria-label={t("giftBy")} className="rounded-full bg-muted p-0.5">
                  <ToggleGroupItem value="items" className={UNIT} aria-label={t("giftByItems")}>{t("giftByItemsShort")}</ToggleGroupItem>
                  <ToggleGroupItem value="amount" className={UNIT} aria-label={t("giftByAmount")}>$</ToggleGroupItem>
                </ToggleGroup>
              </InputGroupAddon>
            </InputGroup>
            {errors[buyField] && <p id="rule-gift-buy-error" role="alert" className="text-xs text-destructive">{te(errors[buyField])}</p>}
          </div>
        )}
        {(isGift || type === "buy_x_next_percent") &&
          (isGift ? (["get"] as const) : (["buy", "get"] as const)).map((k) => qtyField(k, k === "buy" ? t("buyQty") : isGift ? t("giftQty") : t("getOffQty")))}

        {/* Sale price: what kind of sale, and how much */}
        {type === "sale_price" && (
          <div className="flex min-w-0 flex-col gap-1.5">
            <p className="text-sm leading-none font-medium">{t("sale")} <Req /></p>
            <ToggleGroup type="single" spacing={1} value={deal.mode} onValueChange={(v) => v && onChange({ mode: v as DealInput["mode"] }, "value")} aria-label={t("sale")} className="h-9 w-full rounded-full border bg-muted p-0.5">
              {(["percent", "amount", "price"] as const).map((m) => (
                <ToggleGroupItem key={m} value={m} className={cn(UNIT, "h-full min-w-0 flex-1 px-1 text-xs sm:text-sm")} aria-label={m === "price" ? undefined : t(m === "percent" ? "percentOff" : "amountOff")}>
                  <span className="truncate">{t(`saleModes.${m}`)}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        )}
        {(type === "sale_price" || type === "buy_x_next_percent") && (
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="rule-value">{type !== "sale_price" ? t("nextDiscount") : deal.mode === "price" ? t("saleModes.price") : t("discount")} <Req /></Label>
            <InputGroup>
              <InputGroupInput
                id="rule-value"
                inputMode="decimal"
                value={deal.value}
                onChange={(e) => onChange({ value: latinDigits(e.target.value) }, "value")}
                placeholder={t("enter")}
                maxLength={9}
                aria-required
                aria-invalid={!!errors.value || undefined}
                aria-describedby={errors.value && "rule-value-error"}
              />
              <InputGroupAddon align="inline-end" aria-hidden>{type === "sale_price" && deal.mode !== "percent" ? "$" : "%"}</InputGroupAddon>
            </InputGroup>
            {errors.value && <p id="rule-value-error" role="alert" className="text-xs text-destructive">{te(errors.value)}</p>}
          </div>
        )}
      </div>

      {isGift && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="rule-gift">{t("giftProduct")} <Req /></Label>
          {/* only the gifts of Admin → Gifts; ⚙ = which products are gifts */}
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <ProductSelect
                id="rule-gift"
                gifts
                rows={giftRows}
                placeholder={t("giftChoose")}
                value={deal.gift}
                onChange={(gift) => onChange({ giftFrom: gift === oldGift?.id ? "product" : "gift", gift }, "gift")}
                invalid={!!errors.gift}
                describedBy={errors.gift && "rule-gift-error"}
              />
            </div>
            <Button type="button" variant="outline" size="icon" className="relative shrink-0 after:absolute after:-inset-1" onClick={() => setGiftProducts(true)} aria-label={t("giftProducts")} title={t("giftProducts")}>
              <Settings aria-hidden />
            </Button>
          </div>
          {/* one product turned on while no gift is chosen: it is the gift */}
          <GiftDialog view={giftProducts ? "products" : null} products={targets.items} gifts={targets.gifts} onClose={() => setGiftProducts(false)} onSaved={(gift) => !deal.gift && onChange({ giftFrom: "gift", gift }, "gift")} />
          {errors.gift && <p id="rule-gift-error" role="alert" className="text-xs text-destructive">{te(errors.gift)}</p>}
        </div>
      )}

      {/* Buy X get Y: the products given free, each with how many */}
      {/* Buy X get Y: how many to buy, and beside it the products given free (each with how many) — one row, phones too */}
      {type === "buy_x_get_y" && (
        // ponytail: equal halves from sm; phones stack, half a phone is too narrow for the product picker
        <div className="grid grid-cols-1 items-start gap-3 -mb-2 sm:grid-cols-2">
          {qtyField("buy", t("buyQty"))}
          <ProductRows field="frees" label={t("freeProducts")} items={targets.items} list={deal.frees} errors={errors} onChange={onChange} />
        </div>
      )}

      {/* a gift by amount counts the whole order: no products to buy */}
      {type === "free_delivery" && <DeliveryFields deal={deal} errors={errors} onChange={onChange} />}
      {type === "bundle_price" && <SetFields deal={deal} items={targets.items} errors={errors} onChange={onChange} />}

      {!byAmount && type !== "bundle_price" && type !== "spend_save" && type !== "free_delivery" && products}
    </>
  );
}
