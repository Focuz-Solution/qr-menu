"use client";

import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useMemo } from "react";
import { BUILT_TYPES } from "@/lib/price-rules";
import { useRuleDates } from "./rule-ui";
import type { OtherRule, RuleInput, TargetItem } from "./types";

/** overlaps shown; the rest is a number */
const MAX = 5;

/** which of these products a rule is for (older rules are for categories) */
const inRule = (r: OtherRule, items: TargetItem[]) => {
  const ids = new Set(r.ids);
  return items.filter((i) => ids.has(r.scope === "items" ? i.id : i.categoryId));
};

/** warns (never blocks) when another rule that hasn't ended is for the same products — or, Spend & save, for the same orders — on the same days */
export function RuleOverlap({ form, items, others }: { form: RuleInput; items: TargetItem[]; others: OtherRule[] }) {
  const t = useTranslations("admin.priceRules");
  const dates = useRuleDates();
  const { type, startsOn, endsOn } = form;
  const { ids, set } = form.deal;

  const overlaps = useMemo(() => {
    if (!type || type === "free_gift" || type === "free_delivery") return []; // they change no price
    const own = new Set(type === "bundle_price" ? set.map((x) => x.id) : ids);
    const mine = items.filter((i) => own.has(i.id));
    return others.flatMap((rule) => {
      // days: "" = open (not chosen yet, or an older rule without a date); both ends are included
      const sameDays = (!startsOn || !rule.endsOn || startsOn <= rule.endsOn) && (!endsOn || !rule.startsOn || rule.startsOn <= endsOn);
      if (!sameDays) return [];
      if (type === "spend_save" || rule.type === "spend_save") return type === rule.type ? [{ rule, both: [] as TargetItem[] }] : [];
      const both = inRule(rule, mine);
      return both.length ? [{ rule, both }] : [];
    });
  }, [type, startsOn, endsOn, ids, set, items, others]);

  if (!overlaps.length) return null;
  return (
    <div role="status" className="flex gap-3 rounded-xl border border-warn-foreground/20 bg-warn px-3 py-2.5 text-xs">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn-foreground" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="text-sm font-medium">{t("overlap")}</p>
        <ul className="flex flex-col gap-1.5">
          {overlaps.slice(0, MAX).map(({ rule, both }) => (
            <li key={rule.id} className="min-w-0">
              {/* new tab: what was typed here stays */}
              <Link href={`/admin/price-rules/${rule.id}`} target="_blank" className="font-medium underline underline-offset-2">{rule.name}</Link>
              <span className="text-foreground/70">
                {" "}· {dates(rule)}
                {!rule.isActive && ` · ${t("statuses.paused")}`}
                {!BUILT_TYPES.includes(rule.type) && ` · ${t("notApplied")}`}
              </span>
              <span className="block truncate" title={both.slice(0, 20).map((i) => i.name).join(", ")}>
                {both.length ? `${t("overlapProducts", { count: both.length })}: ${both.slice(0, 3).map((i) => i.name).join(", ")}${both.length > 3 ? "…" : ""}` : t("overlapOrders")}
              </span>
            </li>
          ))}
        </ul>
        {overlaps.length > MAX && <p className="text-foreground/70">{t("overlapMore", { count: overlaps.length - MAX })}</p>}
        <p className="text-foreground/70">{t("overlapHint")}</p>
      </div>
    </div>
  );
}
