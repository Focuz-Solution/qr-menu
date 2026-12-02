"use client";

import { ChevronLeft, ChevronRight, ImageOff, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Img } from "@/components/Img";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { thumbUrl } from "@/lib/shop";
import { cn } from "@/lib/utils";
import type { TargetItem } from "./types";

/** products and categories shown at first, and added each time their list is scrolled to its end (only their rows and photos load) */
const PAGE = 20;

/** scrolled (almost) to its end: two rows before it */
const atEnd = ({ currentTarget: el }: React.UIEvent<HTMLElement>) => el.scrollHeight - el.scrollTop - el.clientHeight < 112;

/**
 * Pick products. Left: the categories, each with a switch for all its products. Right: the products of the chosen one, or of
 * every category while searching. Phones show one of the two at a time. Used for a rule's products and for Gifts → ⚙.
 */
export function ProductPicker({ products, isOn, locked = () => false, onSet, aside, className }: {
  products: TargetItem[];
  isOn: (id: string) => boolean;
  /** can't be unpicked (a price rule gives it) */
  locked?: (id: string) => boolean;
  onSet: (items: TargetItem[], on: boolean) => void;
  /** right of the search box */
  aside?: React.ReactNode;
  /** the height */
  className: string;
}) {
  const t = useTranslations("admin.gifts");
  const [q, setQ] = useState("");
  // the category opened; null = none yet (phones show the categories, wider screens the first one's products)
  const [picked, setPicked] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [shownCats, setShownCats] = useState(PAGE);
  // picked when it opened: they come first (not the ones just picked: a row must not jump away while it is tapped)
  const [first] = useState(() => new Set(products.filter((p) => isOn(p.id)).map((p) => p.id)));
  const countOn = (items: TargetItem[]) => items.filter((i) => isOn(i.id)).length;

  // the slow part (every product): only when the products change, not on each key typed in the form
  const { sorted, groups } = useMemo(() => {
    const sorted = [...products.filter((p) => first.has(p.id)), ...products.filter((p) => !first.has(p.id))];
    // the categories with something picked come first, then the menu's order
    const groups = new Map<string, { name: string; items: TargetItem[] }>();
    for (const p of sorted) {
      const group = groups.get(p.categoryId);
      if (group) group.items.push(p);
      else groups.set(p.categoryId, { name: p.category, items: [p] });
    }
    return { sorted, groups: [...groups].map(([id, g]) => ({ id, ...g })) };
  }, [products, first]);
  const needle = q.trim().toLowerCase();
  // searching (the search box was tapped, or has text): one list of every product, a product's name or a category's name
  // narrows it (then all of its products); no category column. It ends once the box is empty and left (or Esc / ✕)
  const [focused, setFocused] = useState(false);
  const searching = focused || !!needle;
  const found = useMemo(() => (!searching ? null : needle ? sorted.filter((p) => `${p.name} ${p.category}`.toLowerCase().includes(needle)) : sorted), [sorted, needle, searching]);
  const active = groups.find((g) => g.id === picked) ?? groups[0];
  const items = found ?? active?.items ?? [];
  const cats = groups;
  const rows = items.slice(0, shown);
  // phones: the products are on screen (else the categories)
  const inside = searching || !!picked;
  const stopSearch = () => {
    setQ("");
    setFocused(false);
    setShown(PAGE);
  };
  const open = (id: string | null) => {
    setPicked(id);
    setQ("");
    setShown(PAGE);
  };

  return (
    // leaving the picker with an empty search box ends the search (a tap on a result stays inside it). Checked a moment
    // later: switching to another window or app (a screenshot) also "leaves" it, but the page keeps its focus there
    <div
      className="contents"
      onBlur={(e) => {
        const box = e.currentTarget;
        setTimeout(() => document.hasFocus() && !box.contains(document.activeElement) && !needle && setFocused(false));
      }}
    >
      <div className="flex items-center gap-3">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          {/* Enter in the search box must not save the form around it */}
          <Input
            value={q}
            onFocus={() => {
              if (focused) return;
              setFocused(true);
              setShown(PAGE);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault(); // must not save the form around it
              if (e.key !== "Escape") return;
              e.preventDefault();
              stopSearch();
              e.currentTarget.blur();
            }}
            onChange={(e) => { setQ(e.target.value); setShown(PAGE); setShownCats(PAGE); }}
            placeholder={t("search")}
            aria-label={t("search")}
            className={cn("h-9 pl-9", searching && "pr-10")}
          />
          {searching && (
            <Button type="button" variant="ghost" size="icon-sm" className="absolute top-1/2 right-0.5 -translate-y-1/2 rounded-full text-muted-foreground after:absolute after:-inset-1.5" onClick={stopSearch} aria-label={t("closeSearch")}>
              <X aria-hidden />
            </Button>
          )}
        </div>
        {aside}
      </div>

      <div className={cn("grid grid-cols-1 grid-rows-1 overflow-hidden rounded-xl border", !searching && "sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]", className)}>
        {/* categories. relative (both lists): a checkbox / switch in a form has a hidden absolute input; without it those of the rows out of view make the page taller */}
        <ul
          className={cn("relative min-h-0 divide-y overflow-y-auto sm:block sm:border-r", inside && "hidden", searching && "sm:hidden")}
          aria-label={t("categories")}
          onScroll={(e) => atEnd(e) && shownCats < cats.length && setShownCats(shownCats + PAGE)}
        >
          {cats.slice(0, shownCats).map(({ id, name, items: all }) => {
            const n = countOn(all);
            const current = id === active?.id;
            return (
              <li key={id} className={cn("flex items-center gap-2 pr-3", current && "sm:bg-muted")}>
                <button
                  type="button"
                  onClick={() => open(id)}
                  aria-current={current || undefined}
                  className="flex min-h-14 min-w-0 flex-1 items-center gap-2 py-2 pl-3 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
                >
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-sm", current && "sm:font-medium")} title={name}>{name}</span>
                    <span className={cn("block text-xs tabular-nums", n ? "text-ok-foreground" : "text-muted-foreground")}>{t("onOf", { count: n, total: all.length })}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground sm:hidden" aria-hidden />
                </button>
                <Switch checked={n === all.length} onCheckedChange={(v) => onSet(all, v)} aria-label={t("toggleCategory", { name })} />
              </li>
            );
          })}
        </ul>

        {/* the products of the chosen category, or the search results */}
        <section className={cn("min-h-0 flex-col sm:flex", inside ? "flex" : "hidden")} aria-label={searching ? t("results") : active?.name}>
          <div className="flex min-h-12 shrink-0 items-center gap-2 border-b bg-muted/50 px-3">
            {inside && !searching && (
              <Button type="button" variant="ghost" size="icon-sm" className="relative -ml-1.5 after:absolute after:-inset-1.5 sm:hidden" onClick={() => open(null)} aria-label={t("categories")}>
                <ChevronLeft aria-hidden />
              </Button>
            )}
            <p className="min-w-0 flex-1 truncate text-sm font-medium">{needle ? t("results") : searching ? t("allProducts") : active?.name}</p>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{t("onOf", { count: countOn(items), total: items.length })}</span>
          </div>
          <ul
            key={searching ? `search:${needle}` : active?.id}
            className="relative min-h-0 flex-1 divide-y overflow-y-auto"
            onScroll={(e) => atEnd(e) && rows.length < items.length && setShown(rows.length + PAGE)}
          >
            {rows.map((i) => (
              <li key={i.id}>
                <label className={cn("flex min-h-13 items-center gap-3 px-3 py-1.5", !locked(i.id) && "cursor-pointer hover:bg-muted/50", isOn(i.id) && "bg-muted/60")}>
                  <Checkbox checked={isOn(i.id)} disabled={locked(i.id)} onCheckedChange={(v) => onSet([i], v === true)} />
                  <Img src={thumbUrl(i.image)} alt="" sizes="36px" className="size-9 shrink-0 rounded-lg" fallback={<ImageOff className="absolute inset-0 m-auto size-4 text-muted-foreground/40" aria-hidden />} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm" title={i.name}>{i.name}</span>
                    {(searching || locked(i.id)) && <span className="block truncate text-xs text-muted-foreground">{locked(i.id) ? t("inRule") : i.category}</span>}
                  </span>
                </label>
              </li>
            ))}
            {!rows.length && <li className="px-3 py-10 text-center text-sm text-muted-foreground">{t("noProducts")}</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}
