"use client";

import { Gift, Pencil, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { Img } from "@/components/Img";
import { Pager, paginate } from "@/components/Pager";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ErrorCode } from "@/lib/result";
import { thumbUrl } from "@/lib/shop";
import type { GiftRow, TargetItem } from "../price-rules/types";
import { deleteGift } from "./actions";
import { GiftDialog } from "./GiftDialog";

const PAGE_SIZE = 20;

export function Gifts({ gifts, products }: { gifts: GiftRow[]; products: TargetItem[] }) {
  const t = useTranslations("admin.gifts");
  const te = useTranslations("errors");
  const [pending, start] = useTransition();
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<GiftRow | "new" | null>(null);
  const [deleting, setDeleting] = useState<GiftRow | null>(null);
  const [deleteError, setDeleteError] = useState<ErrorCode>();
  const { pages, current, rows } = paginate(gifts, page, PAGE_SIZE);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="mr-auto min-w-0">
          <h1 className="font-heading text-2xl font-medium md:text-3xl">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("intro")}</p>
        </div>
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus aria-hidden />
          {t("add")}
        </Button>
      </div>

      <Card className="gap-0 overflow-hidden py-0">
        <Table>
          <TableHeader className="bg-muted/50 [&_th]:h-11 [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground">
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4">{t("name")}</TableHead>
              <TableHead className="text-right">{t("rules")}</TableHead>
              <TableHead className="w-px pr-4 text-right">{t("actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((g) => (
              <TableRow key={g.id} className="h-14">
                <TableCell className="max-w-40 pl-4">
                  <span className="flex items-center gap-3">
                    <Img src={thumbUrl(g.image)} alt="" sizes="40px" className="size-10 shrink-0 rounded-lg" fallback={<Gift className="absolute inset-0 m-auto size-4 text-muted-foreground/60" aria-hidden />} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium" title={g.name}>{g.name}</span>
                      {/* a product turned on as a gift: its category */}
                      {g.itemId && <span className="block truncate text-xs text-muted-foreground">{t("productIn", { category: g.category })}</span>}
                    </span>
                  </span>
                </TableCell>
                <TableCell className="text-right text-muted-foreground tabular-nums">{g.rules}</TableCell>
                <TableCell className="pr-4">
                  <div className="flex items-center justify-end">
                    {/* a product is changed in Menu → Products */}
                    {!g.itemId && (
                      <Button variant="ghost" size="icon-sm" className="size-11 rounded-md text-muted-foreground hover:text-foreground" onClick={() => setEditing(g)} aria-label={t("edit", { name: g.name })}>
                        <Pencil aria-hidden />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="size-11 rounded-md text-destructive/80 hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => { setDeleteError(undefined); setDeleting(g); }}
                      aria-label={t("deleteGift", { name: g.name })}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {!rows.length && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={3} className="py-12 text-center text-sm whitespace-normal text-muted-foreground">{t("empty")}</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
      <Pager page={current} pages={pages} size={PAGE_SIZE} shown={rows.length} total={gifts.length} onPage={setPage} />

      <GiftDialog view={editing} products={products} gifts={gifts} onClose={() => setEditing(null)} />
      <DeleteConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={t("delete")}
        description={deleting && t(deleting.itemId ? "confirmOff" : "confirmDelete", { name: deleting.name })}
        cancelLabel={t("cancel")}
        deleteLabel={t("delete")}
        pending={pending}
        error={deleteError ? te(deleteError) : undefined}
        onConfirm={() => {
          if (!deleting) return;
          start(async () => {
            const r = await deleteGift(deleting.id);
            if (r.ok) setDeleting(null);
            else setDeleteError(r.error);
          });
        }}
      />
    </>
  );
}
