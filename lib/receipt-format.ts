// How Admin → Orders prints an order (Admin → Settings → Printing, one choice per shop).
//   receipt = 80 mm receipt printer roll · a5 / a4 = a paper invoice on that sheet size
export const RECEIPT_FORMATS = ["receipt", "a5", "a4"] as const;
export type ReceiptFormat = (typeof RECEIPT_FORMATS)[number];
export const isReceiptFormat = (v: unknown): v is ReceiptFormat => (RECEIPT_FORMATS as readonly unknown[]).includes(v);
