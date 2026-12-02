"use client";

import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useState, useTransition } from "react";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { Pager, paginate } from "@/components/Pager";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { RULE_STATUSES, type RuleStatus } from "@/lib/price-rules";
import type { ErrorCode } from "@/lib/result";
import { formatPrice } from "@/lib/shop";
import { underlineTab } from "@/lib/utils";
import { deleteRule, setRuleActive } from "./actions";
import { RuleStatusPill, useRuleDates } from "./rule-ui";
import type { AdminRule, RuleMonth, RuleStats } from "./types";

const PAGE_SIZE = 20;
export function PriceRules({ rules, stats, months }: {
  rules: AdminRule[];
  stats: RuleStats;
  /** this month first, then the 11 before it */
  months: RuleMonth[];
}) {
  const t = useTranslations("admin.priceRules");
  const te = useTranslations("errors");
  const [pending, start] = useTransition();
  // an older month is only for comparing: kept nowhere, so leaving or reloading the page goes back to this month
  // (null = this month, also after it changes to the next one)
  const [picked, setPicked] = useState<string | null>(null);
  const month = months.find((m) => m.value === picked) ?? months[0];
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<RuleStatus | "all">("all");
  const [page, setPage] = useState(0);
  const dates = useRuleDates();
  const [deleting, setDeleting] = useState<AdminRule | null>(null);
  const [deleteError, setDeleteError] = useState<ErrorCode>();
  const [toggleError, setToggleError] = useState<ErrorCode>();

  const needle = q.trim().toLowerCase();
  const shown = rules.filter(
    (r) => (filter === "all" || r.status === filter) && (!needle || r.name.toLowerCase().includes(needle) || t(`types.${r.type}.name`).toLowerCase().includes(needle)),
  );
  const { pages, current, rows } = paginate(shown, page, PAGE_SIZE);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="mr-auto min-w-0">
          <h1 className="font-heading text-2xl font-medium md:text-3xl">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("intro")}</p>
        </div>
        <div className="relative w-full max-w-md sm:min-w-48 sm:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder={t("searchPlaceholder")} aria-label={t("search")} className="h-11 pl-9" />
        </div>
        <Button asChild size="sm">
          <Link href="/admin/price-rules/new">
            <Plus aria-hidden />
            {t("add")}
          </Link>
        </Button>
      </div>

      {/* summary: numbers only, the filter is the tabs below */}
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {(
          [
            ["total", stats.total],
            ["running", stats.running],
            ["orders", month.orders],
            ["discount", formatPrice(month.discountCents / 100)],
          ] as const
        ).map(([k, value]) => (
          <Card key={k} className="gap-1.5 p-4">
            <p className="text-xl leading-7 font-semibold tabular-nums">{value}</p>
            {/* tall lines: Khmer marks above / below don't touch when the text wraps; month + year stay on one line */}
            <p className="text-xs leading-5 text-muted-foreground">{t(`cards.${k}`, { month: month.name })}</p>
          </Card>
        ))}
      </div>

      {/* underline tabs, same as Orders; right: the month (phones: on its own line above, so the tabs keep the width) */}
      <div className="mb-3 flex flex-col-reverse shadow-[inset_0_-1px_0_var(--border)] sm:flex-row sm:items-center sm:gap-2">
        <div className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <ToggleGroup
            type="single"
            value={filter}
            // "" = the active tab was tapped again: keep it
            onValueChange={(v) => { if (v) { setFilter(v as RuleStatus | "all"); setPage(0); } }}
            aria-label={t("filter")}
            className="w-max"
          >
            {(["all", ...RULE_STATUSES] as const).map((s) => (
              <ToggleGroupItem key={s} value={s} className={underlineTab}>
                {t(`statuses.${s}`)}
                <span className="rounded-full bg-muted px-1.5 text-xs font-medium text-muted-foreground tabular-nums">
                  {s === "all" ? rules.length : rules.filter((r) => r.status === s).length}
                </span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        {/* month of the two order cards (the other cards, tabs and table are about now) */}
        <Select
          value={month.value}
          onValueChange={(m) => setPicked(m === months[0].value ? null : m)}
        >
          <SelectTrigger size="sm" className="shrink-0 self-end sm:self-center" aria-label={t("month")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            {months.map((m) => (
              <SelectItem key={m.value} value={m.value}>{m.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {toggleError && <p role="alert" className="mb-2 text-sm text-destructive">{te(toggleError)}</p>}
      <Card className="gap-0 overflow-hidden py-0">
        <Table>
          <TableHeader className="bg-muted/50 [&_th]:h-11 [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground">
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4">{t("name")}</TableHead>
              <TableHead className="hidden md:table-cell">{t("type")}</TableHead>
              <TableHead className="hidden lg:table-cell">{t("dates")}</TableHead>
              <TableHead>{t("status")}</TableHead>
              <TableHead className="w-px">{t("enabled")}</TableHead>
              <TableHead className="w-px pr-4 text-right">{t("actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id} className="h-14">
                <TableCell className="max-w-40 truncate pl-4 font-medium">{r.name}</TableCell>
                <TableCell className="hidden text-muted-foreground md:table-cell">
                  {t(`types.${r.type}.name`)}
                  {/* the types that aren't built yet (and a Sale price without products) change nothing */}
                  {!r.applied && <span className="block text-xs text-warn-foreground">{t("notApplied")}</span>}
                </TableCell>
                <TableCell className="hidden text-muted-foreground tabular-nums lg:table-cell">{dates(r)}</TableCell>
                <TableCell>
                  <RuleStatusPill status={r.status} />
                </TableCell>
                <TableCell>
                  <Switch
                    checked={r.isActive}
                    disabled={pending}
                    aria-label={t("toggle", { name: r.name })}
                    onCheckedChange={(v) =>
                      start(async () => {
                        const res = await setRuleActive(r.id, v);
                        setToggleError(res.ok ? undefined : res.error);
                      })
                    }
                  />
                </TableCell>
                <TableCell className="pr-4">
                  <div className="flex items-center justify-end">
                    <Button asChild variant="ghost" size="icon-sm" className="size-11 rounded-md text-muted-foreground hover:text-foreground">
                      <Link href={`/admin/price-rules/${r.id}`} aria-label={t("edit", { name: r.name })}>
                        <Pencil aria-hidden />
                      </Link>
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="size-11 rounded-md text-destructive/80 hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => { setDeleteError(undefined); setDeleting(r); }}
                      aria-label={t("deleteRule", { name: r.name })}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {!rows.length && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={6} className="py-12 text-center text-sm whitespace-normal text-muted-foreground">
                  {rules.length ? t("noMatch") : t("empty")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
      <Pager page={current} pages={pages} size={PAGE_SIZE} shown={rows.length} total={shown.length} onPage={setPage} />

      <DeleteConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={t("delete")}
        description={deleting && t("confirmDelete", { name: deleting.name })}
        cancelLabel={t("cancel")}
        deleteLabel={t("delete")}
        pending={pending}
        error={deleteError ? te(deleteError) : undefined}
        onConfirm={() => {
          if (!deleting) return;
          start(async () => {
            const r = await deleteRule(deleting.id);
            if (r.ok) setDeleting(null);
            else setDeleteError(r.error);
          });
        }}
      />
    </>
  );
}
