import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/db";
import { isEditable, isFeeEditable } from "@/lib/order-status";
import { isReceiptFormat } from "@/lib/receipt-format";
import { shop as defaults } from "@/lib/shop";
import { orderInclude, toAdminOrder } from "../../order-data";
import { OrderView } from "./OrderView";

export default async function OrderPage({ params }: PageProps<"/admin/orders/[id]">) {
  const me = await requireUser();
  const { shop } = me;
  const { id } = await params;
  // order ids are uuids; anything else is simply not found
  // the order, and what its printed receipt shows on top + its format (Admin → Settings → Printing), together
  const [row, settings] = await Promise.all([
    /^[0-9a-f-]{36}$/.test(id) ? prisma.order.findFirst({ where: { id, shopId: shop.id }, include: orderInclude }) : null,
    prisma.shopSettings.findUnique({
      where: { shopId: shop.id },
      select: { name: true, logoUrl: true, contactPhone: true, address: true, brandColor: true, receiptFormat: true },
    }),
  ]);
  if (!row) notFound();
  // Edit order: only for people who may, and only until the parcel leaves
  const canEdit = can(me, "orders.edit") && isEditable(row.status);
  // Adjust delivery fee: also after the parcel leaves (until delivered / cancelled)
  const canEditFee = can(me, "orders.edit") && isFeeEditable(row.status);
  const receipt = {
    format: isReceiptFormat(settings?.receiptFormat) ? settings.receiptFormat : "receipt",
    shop: {
      name: settings?.name || shop.name,
      logo: settings?.logoUrl ?? defaults.logo ?? null,
      phone: settings?.contactPhone ?? null,
      address: settings?.address ?? "",
      brandColor: settings?.brandColor ?? null,
    },
  } as const;
  return <OrderView order={toAdminOrder(row)} canChangeStatus={can(me, "orders.status")} canEdit={canEdit} canEditFee={canEditFee} receipt={receipt} />;
}
