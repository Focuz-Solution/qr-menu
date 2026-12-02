"use client";

import { ImageOff, Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Img } from "@/components/Img";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { thumbUrl } from "@/lib/shop";
import { cn } from "@/lib/utils";
import { ProductPicker } from "./ProductPicker";
import type { TargetItem } from "./types";

const SHOWN = 8;

export function ProductsField({ id, products, ids, onChange, placeholder, invalid, describedBy }: {
  id: string;
  products: TargetItem[];
  ids: string[];
  onChange: (ids: string[]) => void;
  placeholder: string;
  invalid?: boolean;
  describedBy?: string;
}) {
  const t = useTranslations("admin.priceRules");
  const [open, setOpen] = useState(false);
  const chosen = new Set(ids);
  // in the order they were added (the last one at the end)
  const byId = new Map(products.map((p) => [p.id, p]));
  const list = ids.flatMap((x) => byId.get(x) ?? []);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        {/* a tap anywhere in the field (not on a chip's ✕) opens the list */}
        <div
          onClick={(e) => !(e.target as HTMLElement).closest("button") && setOpen(true)}
          data-invalid={invalid || undefined}
          className="flex min-h-9 w-full cursor-pointer flex-wrap items-center gap-1.5 rounded-2xl border border-input bg-input/30 p-1 has-focus-visible:border-ring has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50 data-invalid:border-destructive"
        >
          {list.slice(0, SHOWN).map((p) => (
            <span key={p.id} className="flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-full border bg-background pr-0.5 pl-0.5 text-xs">
              <Img src={thumbUrl(p.image)} alt="" sizes="24px" className="size-6 shrink-0 rounded-full" fallback={<ImageOff className="absolute inset-0 m-auto size-3 text-muted-foreground/40" aria-hidden />} />
              <span className="max-w-40 min-w-0 truncate" title={p.name}>{p.name}</span>
              <button
                type="button"
                onClick={() => onChange(ids.filter((x) => x !== p.id))}
                aria-label={t("removeProduct", { name: p.name })}
                className="relative grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground outline-none after:absolute after:-inset-1.5 hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </span>
          ))}
          {list.length > SHOWN && (
            <button type="button" onClick={() => setOpen(true)} className="h-7 rounded-full bg-muted px-2.5 text-xs font-medium tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              +{list.length - SHOWN}
            </button>
          )}
          <PopoverTrigger asChild>
            <button
              id={id}
              type="button"
              aria-expanded={open}
              aria-controls={`${id}-list`}
              aria-describedby={describedBy}
              className={cn(
                "relative flex h-7 items-center gap-1 rounded-full px-2 text-sm outline-none after:absolute after:-inset-y-2 after:inset-x-0",
                list.length ? "text-xs font-medium text-primary hover:bg-primary/10" : "text-muted-foreground",
              )}
            >
              {list.length ? <Plus className="size-3.5" aria-hidden /> : null}
              {list.length ? t("addProduct") : placeholder}
            </button>
          </PopoverTrigger>
          {list.length > 0 && <span className="ml-auto pr-2 text-xs text-muted-foreground tabular-nums" aria-live="polite">{t("picked", { count: list.length })}</span>}
        </div>
      </PopoverAnchor>
      <PopoverContent
        id={`${id}-list`}
        align="start"
        // always under the field (never flipped above it when space runs short: the page scrolls instead)
        side="bottom"
        avoidCollisions={false}
        className="flex w-(--radix-popper-anchor-width) min-w-[min(22rem,calc(100vw-2rem))] flex-col gap-2 p-2 shadow-none ring-border"
        // opens on the categories: the search list starts only when the search box is tapped
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <ProductPicker
          products={products}
          isOn={(x) => chosen.has(x)}
          onSet={(items, on) => {
            const next = ids.filter((x) => on || !items.some((i) => i.id === x));
            if (on) for (const i of items) if (!chosen.has(i.id)) next.push(i.id);
            onChange(next);
          }}
          className="h-80 max-h-[60dvh]"
        />
      </PopoverContent>
    </Popover>
  );
}
