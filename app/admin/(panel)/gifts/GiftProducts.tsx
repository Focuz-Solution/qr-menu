"use client";

import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import type { ErrorCode } from "@/lib/result";
import { ProductPicker } from "../price-rules/ProductPicker";
import type { GiftRow, TargetItem } from "../price-rules/types";
import { saveGiftProducts } from "./actions";

/** which products are gifts; kept here until Save */
export function GiftProducts({ products, gifts, onClose, onSaved }: { products: TargetItem[]; gifts: GiftRow[]; onClose: () => void; onSaved?: (ids: string[]) => void }) {
  const t = useTranslations("admin.gifts");
  const te = useTranslations("errors");
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorCode>();
  // only what was changed here: product id → on / off
  const [changed, setChanged] = useState<Record<string, boolean>>({});
  const giftOf = new Map(gifts.filter((g) => g.itemId).map((g) => [g.itemId, g]));
  const isOn = (id: string) => changed[id] ?? giftOf.has(id);
  // a price rule gives it: can't be turned off here
  const locked = (id: string) => !!giftOf.get(id)?.rules;
  const set = (items: TargetItem[], on: boolean) => {
    setError(undefined);
    setChanged((c) => ({ ...c, ...Object.fromEntries(items.filter((i) => on || !locked(i.id)).map((i) => [i.id, on])) }));
  };
  const on = Object.keys(changed).filter((id) => changed[id] && !giftOf.has(id));
  const off = Object.keys(changed).filter((id) => !changed[id] && giftOf.has(id));

  function save() {
    setError(undefined);
    start(async () => {
      const r = await saveGiftProducts({ on, off });
      if (!r.ok) return setError(r.error);
      onSaved?.(r.data!.ids);
      onClose();
    });
  }

  return (
    <>
      {/* data-gift-products: widens the dialog (GiftDialog) */}
      <div className="flex min-w-0 flex-col gap-4" data-gift-products>
        <ProductPicker products={products} isOn={isOn} locked={locked} onSet={set} className="h-[50dvh] min-h-64" />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{te(error)}</p>}
      <DialogFooter className="flex-row items-center justify-end">
        <span className="mr-auto text-xs text-muted-foreground tabular-nums" aria-live="polite">{t("onCount", { count: products.filter((p) => isOn(p.id)).length })}</span>
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={onClose}>{t("cancel")}</Button>
        <Button type="button" size="sm" disabled={pending || (!on.length && !off.length)} onClick={save}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          {t("save")}
        </Button>
      </DialogFooter>
    </>
  );
}
