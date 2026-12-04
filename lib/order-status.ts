import type { OrderStatus } from "@/lib/generated/prisma/enums";

// Order status flow (spec §6, plan/business-rules.md 21). Shared by the Orders screen and the server action.
//   new → confirmed → packing → shipped → delivered
//   new / confirmed / packing → cancelled (with a reason)
export const ORDER_STATUSES = ["new", "confirmed", "packing", "shipped", "delivered", "cancelled"] as const satisfies OrderStatus[];

export const NEXT_STATUS: Record<OrderStatus, OrderStatus[]> = {
  new: ["confirmed", "cancelled"],
  confirmed: ["packing", "cancelled"],
  packing: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

/** the order column that records when it reached this status */
export const STATUS_TIME = {
  confirmed: "confirmedAt",
  packing: "packedAt",
  shipped: "shippedAt",
  delivered: "deliveredAt",
  cancelled: "cancelledAt",
} as const satisfies Partial<Record<OrderStatus, string>>;

/** an order can still be edited (items, prices, customer, delivery) until the parcel leaves: not once shipped / delivered / cancelled */
export const EDITABLE_STATUSES = ["new", "confirmed", "packing"] as const satisfies OrderStatus[];
export const isEditable = (status: OrderStatus) => (EDITABLE_STATUSES as readonly OrderStatus[]).includes(status);

/** the delivery fee alone can still be changed after the parcel leaves (the driver often quotes a bigger parcel's price at pickup): not once delivered / cancelled */
export const FEE_EDITABLE_STATUSES = ["new", "confirmed", "packing", "shipped"] as const satisfies OrderStatus[];
export const isFeeEditable = (status: OrderStatus) => (FEE_EDITABLE_STATUSES as readonly OrderStatus[]).includes(status);
