"use client";

import { ChevronDown } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { categoryText, pick } from "@/lib/shop";
import { cn } from "@/lib/utils";
import type { AdminCategory } from "./types";

/**
 * "Also show in": more categories a product shows under in the shop, besides its main one (left out of this list).
 * Search on top, tick several; same look as the sizes picker.
 */
export function CategoryPicker({ id, categories, value, onChange, invalid }: {
  id: string;
  /** every category except the product's main one */
  categories: AdminCategory[];
  /** ticked category ids */
  value: string[];
  onChange: (ids: string[]) => void;
  invalid?: boolean;
}) {
  const t = useTranslations("admin.menu");
  const lang = useLocale();
  const label = (c: AdminCategory) => pick(categoryText(c), lang);
  const [open, setOpen] = useState(false);
  const picked = categories.filter((c) => value.includes(c.id));
  const toggle = (cid: string) => onChange(value.includes(cid) ? value.filter((x) => x !== cid) : [...value, cid]);

  return (
    // modal: the list scrolls with the mouse wheel inside the product dialog
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-invalid={invalid || undefined}
          className="flex h-11 w-full min-w-0 items-center justify-between gap-1.5 rounded-4xl border border-input bg-input/30 px-3 py-2 text-left text-sm whitespace-nowrap transition-colors outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20"
        >
          <span className={cn("truncate", !picked.length && "text-muted-foreground")}>
            {picked.length ? picked.map(label).join(", ") : t("none")}
          </span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent id={`${id}-list`} align="start" className="w-(--radix-popover-trigger-width) min-w-56 p-0">
        <Command>
          <CommandInput placeholder={t("categorySearch")} maxLength={40} />
          <CommandList className="max-h-64 p-1 pt-2">
            <CommandEmpty>{t("noCategoryMatch")}</CommandEmpty>
            {categories.map((c) => (
              // stays open to tick several
              <CommandItem key={c.id} value={`${c.name} ${c.nameEn} ${c.id}`} data-checked={value.includes(c.id)} onSelect={() => toggle(c.id)}>
                {label(c)}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
