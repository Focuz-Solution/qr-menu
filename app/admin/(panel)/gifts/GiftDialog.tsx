"use client";

import { ArrowLeft, ImagePlus, Loader2, Settings, Upload, X } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { Opt, Req } from "@/components/FieldMark";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ErrorCode } from "@/lib/result";
import { thumbUrl } from "@/lib/shop";
import { uploadImage } from "@/lib/upload-image";
import { cn } from "@/lib/utils";
import type { GiftRow, TargetItem } from "../price-rules/types";
import { saveGift } from "./actions";
import { GiftProducts } from "./GiftProducts";

/** add ("new") / edit a gift (Gifts page), or only the list of products that can be turned on as gifts ("products", in a Free gift price rule) */
export function GiftDialog({ view, products, gifts, onClose, onSaved }: {
  view: GiftRow | "new" | "products" | null;
  products: TargetItem[];
  gifts: GiftRow[];
  onClose: () => void;
  /** the gift that was saved (not called when several products were turned on) */
  onSaved?: (id: string) => void;
}) {
  const t = useTranslations("admin.gifts");
  return (
    <Dialog open={!!view} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={view === "new" || view === "products" ? "sm:max-w-lg sm:has-data-gift-products:max-w-3xl" : "sm:max-w-md"} overlayClassName="bg-black/30 supports-backdrop-filter:backdrop-blur-none">
        {view === "new" && <AddGift products={products} gifts={gifts} onClose={onClose} onSaved={onSaved} />}
        {view === "products" && (
          <div className="flex min-w-0 flex-col gap-4">
            <DialogHeader className="pr-8 text-left">
              <DialogTitle>{t("fromProducts")}</DialogTitle>
              <DialogDescription>{t("productHint")}</DialogDescription>
            </DialogHeader>
            <GiftProducts products={products} gifts={gifts} onClose={onClose} onSaved={(ids) => ids.length === 1 && onSaved?.(ids[0])} />
          </div>
        )}
        {view && typeof view === "object" && (
          <div className="flex min-w-0 flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{t("editTitle")}</DialogTitle>
              <DialogDescription className="sr-only">{t("hint")}</DialogDescription>
            </DialogHeader>
            <GiftForm key={view.id} gift={view} onClose={onClose} onSaved={onSaved} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** the add form; its settings icon shows the products that can be turned on as gifts, ← goes back (what was typed stays) */
function AddGift({ products, gifts, onClose, onSaved }: { products: TargetItem[]; gifts: GiftRow[]; onClose: () => void; onSaved?: (id: string) => void }) {
  const t = useTranslations("admin.gifts");
  const [settings, setSettings] = useState(false);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {/* same size, style and line as the dialog's own ✕ (top-4 right-4, 32px); the invisible after: edges keep a 44px tap area without overlapping it */}
      {!settings && (
        <Button type="button" variant="ghost" size="icon-sm" className="absolute top-4 right-14 after:absolute after:-inset-y-1.5 after:-right-1 after:-left-2" onClick={() => setSettings(true)} aria-label={t("fromProducts")} title={t("fromProducts")}>
          <Settings aria-hidden />
        </Button>
      )}
      <div className={cn("flex items-start gap-1", settings ? "pr-8" : "pr-18")}>
        {settings && (
          <Button type="button" variant="ghost" size="icon-sm" className="relative -mt-2 -ml-2 after:absolute after:-inset-1.5" onClick={() => setSettings(false)} aria-label={t("back")} title={t("back")}>
            <ArrowLeft aria-hidden />
          </Button>
        )}
        <DialogHeader className="min-w-0 flex-1 text-left">
          <DialogTitle>{settings ? t("fromProducts") : t("add")}</DialogTitle>
          <DialogDescription className={settings ? undefined : "sr-only"}>{settings ? t("productHint") : t("hint")}</DialogDescription>
        </DialogHeader>
      </div>
      <div hidden={settings}>
        <GiftForm gift={null} onClose={onClose} onSaved={onSaved} />
      </div>
      {settings && <GiftProducts products={products} gifts={gifts} onClose={onClose} onSaved={(ids) => ids.length === 1 && onSaved?.(ids[0])} />}
    </div>
  );
}

function GiftForm({ gift, onClose, onSaved }: { gift: GiftRow | null; onClose: () => void; onSaved?: (id: string) => void }) {
  const t = useTranslations("admin.gifts");
  const te = useTranslations("errors");
  const [pending, start] = useTransition();
  const [name, setName] = useState(gift?.name ?? "");
  const [image, setImage] = useState(gift?.image ?? "");
  const [uploading, setUploading] = useState(false);
  const [fields, setFields] = useState<Record<string, ErrorCode>>({});
  const [error, setError] = useState<ErrorCode>();
  const file = useRef<HTMLInputElement>(null);

  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    e.stopPropagation(); // its own form inside the price rule's form
    setError(undefined);
    start(async () => {
      const r = await saveGift(gift?.id ?? null, { name, image });
      if (r.ok) {
        onSaved?.(r.data!.id);
        return onClose();
      }
      setFields(r.fields ?? {});
      setError(r.fields ? undefined : r.error);
    });
  }

  return (
    <form onSubmit={save} noValidate className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        {/* not a <label>, and the box is only a preview: just the button opens the file picker */}
        <p className="text-sm leading-none font-medium">{t("photo")} <Opt /></p>
        <input
          ref={file}
          type="file"
          disabled={uploading}
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(e) => {
            const picked = e.target.files?.[0];
            e.target.value = "";
            if (!picked) return;
            setUploading(true);
            setFields({});
            uploadImage(picked).then((r) => {
              setUploading(false);
              if ("url" in r) setImage(r.url);
              else setFields({ image: r.error });
            });
          }}
        />
        <div className="flex items-center gap-3">
          <span className={cn("grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg border bg-muted text-muted-foreground", !image && "border-dashed")}>
            {uploading ? <Loader2 className="size-5 animate-spin" aria-hidden /> : image ? <Image src={thumbUrl(image)} alt="" width={80} height={80} className="size-full object-cover" /> : <ImagePlus className="size-6" aria-hidden />}
          </span>
          <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => file.current?.click()}>
            <Upload aria-hidden />
            {image ? t("changePhoto") : t("uploadPhoto")}
          </Button>
          {image && !uploading && (
            <Button type="button" variant="ghost" size="icon" className="size-11 rounded-md text-muted-foreground" onClick={() => setImage("")} aria-label={t("removePhoto")}>
              <X aria-hidden />
            </Button>
          )}
        </div>
        {fields.image && <p role="alert" className="text-xs text-destructive">{te(fields.image)}</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="gift-name">{t("name")} <Req /></Label>
        <Input
          id="gift-name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setFields((f) => Object.fromEntries(Object.entries(f).filter(([k]) => k !== "name")));
          }}
          placeholder={t("placeholder")}
          maxLength={80}
          aria-required
          aria-invalid={!!fields.name || undefined}
          aria-describedby={fields.name && "gift-name-error"}
          className="h-11"
        />
        {fields.name && <p id="gift-name-error" role="alert" className="text-xs text-destructive">{te(fields.name)}</p>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{te(error)}</p>}
      <DialogFooter className="flex-row justify-end">
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={onClose}>{t("cancel")}</Button>
        <Button type="submit" size="sm" disabled={pending || uploading}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          {t("save")}
        </Button>
      </DialogFooter>
    </form>
  );
}
