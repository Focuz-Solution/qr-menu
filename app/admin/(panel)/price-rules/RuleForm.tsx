"use client";

import { ArrowLeft, CalendarDays, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Req } from "@/components/FieldMark";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ruleStatus } from "@/lib/price-rules";
import type { ErrorCode } from "@/lib/result";
import { DateField } from "../DateField";
import { saveRule } from "./actions";
import { DealFields } from "./DealFields";
import { RULE_ICONS, RuleStatusPill, useRuleDates } from "./rule-ui";
import { RuleOverlap } from "./RuleOverlap";
import { RulePreview } from "./RulePreview";
import { EMPTY_STEP, type OtherRule, RULE_TYPES, type RuleInput, type Targets } from "./types";

const EMPTY: RuleInput = { name: "", type: "", isActive: true, startsOn: "", endsOn: "", deal: { mode: "percent", value: "", buy: "", get: "", ids: [], by: "items", amount: "", giftFrom: "gift", gift: "", steps: [EMPTY_STEP], set: [], has: "amount", provinces: [], frees: [{ id: "", qty: "1" }] } };

/** a card with a title row (title + one-line help, something short on the right) */
function Section({ title, hint, aside, children }: { title: string; hint?: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="gap-0 py-0">
      <div className="flex items-center gap-3 border-b px-4 py-3 md:px-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">{title}</h2>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
        {aside}
      </div>
      <div className="flex flex-col gap-4 p-4 md:p-5">{children}</div>
    </Card>
  );
}

/** Add / edit a price rule on its own page (/admin/price-rules/new, /admin/price-rules/<id>). `today` = Cambodia's day. */
export function RuleForm({ rule, targets, others, today }: { rule?: RuleInput & { id: string }; targets: Targets; others: OtherRule[]; today: string }) {
  const t = useTranslations("admin.priceRules");
  const te = useTranslations("errors");
  const router = useRouter();
  const dates = useRuleDates();
  const [pending, start] = useTransition();
  const [form, setForm] = useState<RuleInput>(() => {
    if (!rule) return EMPTY;
    const { deal } = rule;
    // products / gifts deleted since are left out
    const gift = (deal.giftFrom === "gift" ? targets.gifts : targets.items).some((x) => x.id === deal.gift) ? deal.gift : "";
    const known = new Set(targets.items.map((x) => x.id));
    return { ...rule, deal: { ...deal, ids: deal.ids.filter((id) => known.has(id)), set: deal.set.map((x) => (known.has(x.id) ? x : { ...x, id: "" })), frees: deal.frees.map((x) => (known.has(x.id) ? x : { ...x, id: "" })), gift } };
  });
  const [fields, setFields] = useState<Record<string, ErrorCode>>({});
  const [error, setError] = useState<ErrorCode>();

  const set = (patch: Partial<RuleInput>, field?: string) => {
    setForm((f) => ({ ...f, ...patch }));
    setFields((f) => Object.fromEntries(Object.entries(f).filter(([k]) => k !== field && !k.startsWith(`${field}.`))));
    setError(undefined);
  };
  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(undefined);
    start(async () => {
      const r = await saveRule(rule?.id ?? null, form);
      if (r.ok) return router.push("/admin/price-rules");
      setFields(r.fields ?? {});
      setError(r.error);
    });
  }
  const fieldError = (k: string) => fields[k] && <p id={`rule-${k}-error`} role="alert" className="text-xs text-destructive">{te(fields[k])}</p>;

  return (
    <div>
      <Link href="/admin/price-rules" className="-ml-1 mb-2 inline-flex min-h-11 items-center gap-2 rounded-md px-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden />
        {t("title")}
      </Link>
      <h1 className="font-heading text-2xl font-medium md:text-3xl">{rule ? t("editTitle") : t("add")}</h1>
      <p className="mb-4 text-sm text-muted-foreground">{t("formIntro")}</p>

      {/* desktop: the form on the left, status + preview on the right (sticky); phones: the form first */}
      <form onSubmit={save} noValidate className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <Section title={t("details")} hint={t("detailsHint")}>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rule-name">{t("name")} <Req /></Label>
              <Input
                id="rule-name"
                value={form.name}
                onChange={(e) => set({ name: e.target.value }, "name")}
                placeholder={t("namePlaceholder")}
                maxLength={80}
                aria-required
                aria-invalid={!!fields.name || undefined}
                aria-describedby={fields.name && "rule-name-error"}
                className="h-9"
              />
              {fieldError("name")}
            </div>
            {/* one card per type: real radio buttons (hidden), so arrow keys work */}
            <fieldset role="radiogroup" aria-required aria-describedby={fields.type && "rule-type-error"} className="flex min-w-0 flex-col gap-1.5">
              <legend className="mb-1.5 text-sm font-medium">{t("type")} <Req /></legend>
              <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {RULE_TYPES.map((type) => {
                  const Icon = RULE_ICONS[type];
                  return (
                    <label
                      key={type}
                      className="group relative flex min-h-16 cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors hover:bg-muted/50 has-checked:border-foreground has-checked:ring-1 has-checked:ring-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
                    >
                      <input type="radio" name="type" value={type} checked={form.type === type} onChange={() => set({ type }, "type")} className="sr-only" />
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted group-has-checked:bg-foreground group-has-checked:text-background">
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{t(`types.${type}.name`)}</span>
                        <span className="block text-xs text-muted-foreground">{t(`types.${type}.example`)}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
              {fieldError("type")}
            </fieldset>
          </Section>

          <Section title={t("deal")} hint={t("dealHint")}>
            {form.type ? (
              <>
                <DealFields type={form.type} deal={form.deal} targets={targets} errors={fields} onChange={(patch, field) => set({ deal: { ...form.deal, ...patch } }, field)} />
                <RuleOverlap form={form} items={targets.items} others={others} />
              </>
            ) : (
              <p role="status" className="text-sm text-muted-foreground">{t("chooseType")}</p>
            )}
          </Section>

          <Section title={t("schedule")} hint={t("scheduleHint")}>
            {/* both days on one row (phones too), same height as the other inputs */}
            <div className="grid grid-cols-2 items-start gap-3">
              {(["startsOn", "endsOn"] as const).map((k) => {
                const label = t(k === "startsOn" ? "starts" : "ends");
                return (
                  <div key={k} className="flex min-w-0 flex-col gap-1.5">
                    <p className="text-sm leading-none font-medium">{label} <Req /></p>
                    <DateField
                      value={form[k]}
                      // the end can't be before the start; a start moved past the end clears the end
                      min={k === "endsOn" ? form.startsOn || undefined : undefined}
                      onChange={(v) => set(k === "startsOn" && form.endsOn && form.endsOn < v ? { startsOn: v, endsOn: "" } : { [k]: v }, k)}
                      label={label}
                      className="h-9 w-full justify-between"
                      invalid={!!fields[k]}
                      describedBy={fields[k] && `rule-${k}-error`}
                    />
                    {fieldError(k)}
                  </div>
                );
              })}
            </div>
            {/* what was picked, in words: the days and how many */}
            {form.startsOn && form.endsOn && (
              <p role="status" className="flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground tabular-nums">
                <CalendarDays className="size-4 shrink-0" aria-hidden />
                {t("runsFor", { dates: dates(form), count: Math.round((Date.parse(form.endsOn) - Date.parse(form.startsOn)) / 86_400_000) + 1 })}
              </p>
            )}
          </Section>
        </div>

        <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-4">
          {/* compact: title + pill, then the switch (no divider). The pill follows the switch and the dates, as it will be in the list */}
          <Card className="gap-1 px-4 py-3 md:px-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">{t("status")}</h2>
              <RuleStatusPill status={ruleStatus(form, today)} />
            </div>
            <Label className="flex min-h-11 items-center gap-3">
              <Switch checked={form.isActive} onCheckedChange={(isActive) => set({ isActive })} />
              <span className="min-w-0 leading-snug">
                <span className="block font-medium">{form.isActive ? t("enabled") : t("disabled")}</span>
                <span className="block text-xs font-normal text-muted-foreground">{form.isActive ? t("enabledHint") : t("disabledHint")}</span>
              </span>
            </Label>
          </Card>
          <Section title={t("previewTitle")} hint={t("previewHint")}>
            <RulePreview form={form} targets={targets} />
          </Section>
          {/* 32px buttons; the invisible after: edge keeps a 44px tap height. Phones: the end of the page */}
          <div className="flex flex-col gap-2">
            {error && <p role="alert" className="text-sm text-destructive">{te(error)}</p>}
            <div className="flex justify-end gap-2">
              <Button asChild variant="outline" size="sm" className="relative flex-1 after:absolute after:-inset-y-1.5 after:inset-x-0 lg:flex-none lg:px-4">
                <Link href="/admin/price-rules">{t("cancel")}</Link>
              </Button>
              <Button type="submit" size="sm" className="relative flex-1 after:absolute after:-inset-y-1.5 after:inset-x-0 lg:flex-none lg:px-5" disabled={pending}>
                {pending && <Loader2 className="animate-spin" aria-hidden />}
                {t("save")}
              </Button>
            </div>
          </div>
        </aside>
      </form>
    </div>
  );
}
