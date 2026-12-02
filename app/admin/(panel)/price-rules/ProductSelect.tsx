"use client";

import { ChevronDown, ChevronsUpDown, ImageOff, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Img } from "@/components/Img";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { thumbUrl } from "@/lib/shop";
import { cn } from "@/lib/utils";

export type Row = { id: string; name: string; note: string };
export type ProductRow = Row & { image: string; price: string };

export function RowText({ row }: { row: Row }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3">
      <span className="min-w-0 flex-1 truncate text-sm" title={row.name}>{row.name}</span>
      {row.note && <span className="max-w-[40%] shrink-0 truncate text-xs text-muted-foreground" title={row.note}>{row.note}</span>}
    </span>
  );
}

function ProductText({ row, short }: { row: ProductRow; short?: boolean }) {
  return (
    <span className={cn("flex min-w-0 flex-1 items-center text-left", short ? "gap-2" : "gap-3")}>
      <Img src={thumbUrl(row.image)} alt="" sizes="32px" className={cn("shrink-0 rounded-full", short ? "size-7" : "size-8")} fallback={<ImageOff className="absolute inset-0 m-auto size-3.5 text-muted-foreground/40" aria-hidden />} />
      <span className={cn("min-w-0 flex-1 leading-tight", short && "flex items-center gap-2")}>
        <span className={cn("block truncate text-sm leading-normal", short && "min-w-0 flex-1")} title={row.name}>{row.name}</span>
        <span className="block shrink-0 text-xs text-muted-foreground tabular-nums">{row.price}</span>
      </span>
    </span>
  );
}

const text = (row: Row | ProductRow, short?: boolean) => ("price" in row ? <ProductText row={row} short={short} /> : <RowText row={row} />);

/** how many gifts / products the dropdown shows at first, and adds each time it is scrolled to its end */
const PAGE = 10;

/** one gift — or one product, when `rows` have a price — from a dropdown with a search box; 10 at a time, more on scroll */
export function ProductSelect({ id, rows: list, value, label, gifts, placeholder, onChange, invalid, describedBy }: {
  id: string;
  rows: Row[] | ProductRow[];
  value: string;
  label?: string;
  placeholder: string;
  onChange: (id: string) => void;
  invalid?: boolean;
  gifts?: boolean;
  describedBy?: string;
}) {
  const t = useTranslations("admin.priceRules");
  const rows: (Row | ProductRow)[] = list;
  const router = useRouter();
  const left = useRef(false);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const selected = rows.find((x) => x.id === value);
  const needle = q.trim().toLowerCase();
  const ordered = selected ? [selected, ...rows.filter((x) => x !== selected)] : rows;
  const matches = needle ? ordered.filter((x) => `${x.name} ${x.note}`.toLowerCase().includes(needle)) : ordered;
  const cats = new Map<string, number>();
  if (!gifts && !needle) for (const x of rows) cats.set(x.note, (cats.get(x.note) ?? 0) + 1);
  const active = [cat, selected?.note].find((c) => c != null && cats.has(c)) ?? [...cats.keys()][0];
  const found = gifts || needle ? matches : matches.filter((x) => x.note === active);
  const search = (text: string) => {
    setQ(text);
    setShown(PAGE);
  };
  const toggle = (next: boolean) => {
    setOpen(next);
    if (next && left.current) {
      left.current = false;
      router.refresh();
    }
    if (next) {
      search("");
      setCat(null);
    }
  };
  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-required
          aria-label={label && (selected ? `${label}: ${selected.name}` : label)}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={cn(
            "relative flex h-9 w-full items-center justify-between gap-2 rounded-4xl border border-input bg-input/30 px-3 text-left text-sm outline-none after:absolute after:-inset-y-1 after:inset-x-0 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive",
            selected && "price" in selected && "pl-1",
            !selected && "text-muted-foreground",
          )}
        >
          {selected ? text(selected, true) : <span className="truncate">{placeholder}</span>}
          {gifts ? <ChevronDown className="size-4 shrink-0 opacity-50" aria-hidden /> : <ChevronsUpDown className="size-4 shrink-0 opacity-50" aria-hidden />}
        </button>
      </PopoverTrigger>
      <PopoverContent id={`${id}-list`} align="start" side="bottom" avoidCollisions={false} className={cn("w-(--radix-popover-trigger-width) min-w-[min(20rem,calc(100vw-2rem))] p-0 shadow-lg ring-border", !gifts && "sm:min-w-md")}>
        {/* found by name or category; the value is the id, because two products can have the same name */}
        <Command shouldFilter={false}>
          <CommandInput placeholder={gifts ? t("searchTargets") : t("searchProductOrCategory")} value={q} onValueChange={search} />
          {/* categories: left of the products; phones: a row above them that swipes sideways */}
          <div className={cn(!gifts && "sm:flex")}>
            {cats.size > 0 && (
              <ul
                aria-label={t("categoryFilter")}
                className="flex shrink-0 gap-1 overflow-x-auto px-2 pt-2 scrollbar-none sm:max-h-64 sm:w-2/5 sm:max-w-56 sm:flex-col sm:gap-0 sm:overflow-y-auto sm:border-r sm:p-1.5 [&::-webkit-scrollbar]:hidden"
                // the product list would take Enter and the arrows for itself
                onKeyDown={(e) => e.stopPropagation()}
              >
                {[...cats].map(([name, count]) => (
                  <li key={name} className="shrink-0">
                    <button
                      type="button"
                      aria-pressed={active === name}
                      // the cursor stays in the search box
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setCat(name);
                        setShown(PAGE);
                      }}
                      className={cn(
                        "flex min-h-11 max-w-48 items-center gap-2 rounded-lg px-3 text-left text-sm outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:w-full sm:max-w-none",
                        active === name && "bg-muted font-medium",
                      )}
                    >
                      <span className="min-w-0 flex-1 truncate" title={name}>{name}</span>
                      <span className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">{count}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <CommandList
              key={needle ? "search" : active}
              className={cn("max-h-64 min-w-0 p-1.5", !gifts && "sm:h-64 sm:flex-1")}
              onScroll={(e) => {
                const el = e.currentTarget;
                if (shown < found.length && el.scrollHeight - el.scrollTop - el.clientHeight < 44) setShown(shown + PAGE);
              }}
            >
              {/* no gift (or none found): the Gifts page, in a new tab so the half-filled rule isn't lost */}
              <CommandEmpty className="flex flex-col items-center gap-3 py-6 text-center text-sm text-muted-foreground">
                {rows.length || !gifts ? t("noTargets") : t("noGifts")}
                {gifts && <Button asChild variant="outline" size="sm" className="relative text-foreground after:absolute after:-inset-y-1.5 after:inset-x-0">
                  <Link
                    href="/admin/gifts"
                    target="_blank"
                    // the list would take Enter for itself
                    onKeyDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      left.current = true;
                      toggle(false);
                    }}
                  >
                    <Plus aria-hidden />
                    {t("addGift")}
                  </Link>
                </Button>}
              </CommandEmpty>
              {found.slice(0, shown).map((x) => (
                <CommandItem
                  key={x.id}
                  value={x.id}
                  data-checked={x.id === value}
                  className="min-h-11 py-1.5"
                  onSelect={() => {
                    onChange(x.id);
                    toggle(false);
                  }}
                >
                  {/* while searching the category column is hidden: each product says its category */}
                {text(needle ? x : { ...x, note: "" })}
                </CommandItem>
              ))}
            </CommandList>
          </div>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
