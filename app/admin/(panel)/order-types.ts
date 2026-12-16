import type { OrderStatus, PaymentMethod, PaymentStatus } from "@/lib/generated/prisma/enums";

// What the Orders page sends to the browser (money in cents).
export type AdminOrder = {
  id: string;
  orderNo: string;
  status: OrderStatus;
  createdAt: Date;
  customerName: string;
  customerPhone: string;
  customerTelegram: string | null;
  /** Telegram name (first + last) when the customer connected Telegram at checkout */
  customerTelegramName: string | null;
  /** the customer gets status messages on Telegram (their photo: /admin/orders/<id>/telegram-photo) */
  telegramLinked: boolean;
  provinceName: string;
  districtName: string | null;
  communeName: string | null;
  addressLine: string;
  landmark: string | null;
  mapUrl: string | null;
  note: string | null;
  deliveryZoneName: string;
  subtotalCents: number;
  deliveryFeeCents: number;
  /** the customer pays the delivery fee to the driver (not in the total) */
  deliveryPayDriver: boolean;
  discountCents: number;
  totalCents: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  cancelReason: string | null;
  /** for Edit order: what the form was loaded from (ISO time) and the province code */
  updatedAt: string;
  provinceCode: string;
  items: {
    id: string;
    name: string;
    variant: string | null;
    imageUrl: string | null;
    unitPriceCents: number;
    quantity: number;
    lineTotalCents: number;
    /** the product it came from (null = deleted since) */
    itemId: string | null;
  }[];
  events: { id: string; type: string; toStatus: OrderStatus | null; payment: PaymentStatus | null; /** an edit: the total before → after (cents) */ edit: { from: number; to: number } | null; /** a delivery fee change: before → after (cents, null = customer pays the driver) */ fee: { from: number | null; to: number | null } | null; createdAt: Date; actor: string | null }[];
};

/** one row of the Orders list: only what the table, search, sort and CSV report use (the order page loads the rest) */
export type AdminOrderRow = Pick<
  AdminOrder,
  "id" | "orderNo" | "status" | "createdAt" | "customerName" | "customerPhone" | "provinceName" | "totalCents" | "paymentMethod" | "paymentStatus"
> & { itemCount: number };

export type OrderStats = {
  /** orders placed today (Cambodia time) */
  today: number;
  /** today's total, cancelled orders left out */
  revenueTodayCents: number;
  /** all-time count per status (tabs) */
  counts: Record<OrderStatus, number>;
  /** the summary cards when the date filter is Today / Yesterday / This week / month / year (counted in the database, not just the loaded rows) */
  periods: Record<"today" | "yesterday" | "week" | "month" | "year", PeriodStats> & {
    /** the custom date range (?from=…&to=…), when one is picked */
    custom?: PeriodStats;
  };
};

export type PeriodStats = { orders: number; revenueCents: number; toPack: number; shipping: number };

/** one line of Edit order: a line already in the order (its OrderItem id), or a product added now */
export type OrderEditLine =
  | { id: string; qty: number; /** dollars as typed, "" = keep the price it has */ price: string }
  | { slug: string; /** the photo picked (a variant's photo = that variant) */ image: string; size?: string; qty: number; /** dollars as typed, "" = today's shop price */ price: string };

/** Admin → Orders → Edit order: what the form sends (everything is checked again on the server) */
export type OrderEditInput = {
  /** when the order was last changed, as loaded: someone else's change in between → "orderChanged" */
  updatedAt: string;
  name: string;
  phone: string;
  provinceCode: string;
  address: string;
  landmark: string;
  mapUrl: string;
  note: string;
  /** a KHQR order keeps "khqr" (the server ignores any change) */
  payment: "cod" | "bank_transfer" | "khqr";
  /** dollars as typed, "" = 0 */
  deliveryFee: string;
  payDriver: boolean;
  /** dollars as typed, "" = none */
  discount: string;
  lines: OrderEditLine[];
};
