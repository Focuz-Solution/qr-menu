import type { ReceiptFormat } from "@/lib/receipt-format";
import { thumbUrl } from "@/lib/shop";
import type { AdminOrder } from "../../order-types";
import { fullAddress, localPhone } from "../../order-ui";

// Prints an order (Admin → Orders → an order → Print). The shop picks the format in Admin → Settings → Printing:
//   receipt — 80 mm receipt-printer roll: centred, compact, dashed lines, no photos
//   a5 / a4 — a paper receipt: logo + shop, order number + date, customer / delivery, items table with photos,
//             totals and payment; quiet greys with the shop's brand colour as the only accent
// The page is built as HTML in a hidden frame (every text is escaped), then the browser's print dialog opens
// once the logo, photos and the app's fonts (Khmer included) have loaded.

/** the shop as printed on top / at the bottom */
export type ReceiptShop = { name: string; logo: string | null; phone: string | null; address: string; brandColor: string | null };

/** every label, already in the admin's language */
export type ReceiptText = {
  title: string;
  orderNo: string;
  date: string;
  customer: string;
  deliverTo: string;
  delivery: string;
  item: string;
  qty: string;
  unitPrice: string;
  amount: string;
  subtotal: string;
  discount: string;
  total: string;
  payment: string;
  note: string;
  thanks: string;
  /** the delivery line's value: "$2.00", "Free" or "Customer pays the driver" */
  deliveryValue: string;
  /** "Cash on delivery" / "Bank transfer" */
  paymentMethod: string;
  /** "Pending" / "Paid" / "Refunded" */
  paymentStatus: string;
  /** "Total · 3 items" style count */
  itemsCount: string;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const nl = (s: string) => esc(s).replace(/\n/g, "<br>");

/** the app's own @font-face rules (self-hosted, same origin), so Khmer and English print in the admin's fonts */
function fontFaces() {
  let css = "";
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules)) if (rule instanceof CSSFontFaceRule) css += rule.cssText + "\n";
    } catch {
      // a stylesheet from another site: its rules can't be read (and aren't ours)
    }
  }
  return css;
}

export function printReceipt({ order: o, shop, format, text: t, date, money }: {
  order: AdminOrder;
  shop: ReceiptShop;
  format: ReceiptFormat;
  text: ReceiptText;
  /** the order's date and time, formatted */
  date: string;
  money: (cents: number) => string;
}) {
  const accent = shop.brandColor && /^#[0-9a-f]{6}$/i.test(shop.brandColor) ? shop.brandColor : "#111111";
  const font = getComputedStyle(document.body).fontFamily;
  const html = format === "receipt" ? roll(o, shop, t, date, money) : sheet(o, shop, t, date, money);
  const page = `<!doctype html><html lang="${esc(document.documentElement.lang || "km")}"><head><meta charset="utf-8">
<base href="${esc(location.origin)}/"><title>${esc(o.orderNo)}</title>
<style>${fontFaces()}
*{box-sizing:border-box}html,body{margin:0;padding:0}
body{font-family:${font};color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}
img{display:block}
${format === "receipt" ? ROLL_CSS : SHEET_CSS(format, accent)}
</style></head><body>${html}</body></html>`;

  // the last print's frame, if the browser never said it was done (Safari doesn't always send afterprint)
  document.querySelectorAll("iframe[data-receipt]").forEach((f) => f.remove());
  const frame = document.createElement("iframe");
  frame.dataset.receipt = "";
  frame.setAttribute("aria-hidden", "true");
  // no scripts can ever run inside it (every text is escaped anyway); same origin for fonts / images, modals for print
  frame.setAttribute("sandbox", "allow-same-origin allow-modals");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
  // `load` waits for the logo and photos; then every font face (Khmer + English, already cached by the admin page),
  // at most 3 s; then print (the frame goes after the dialog closes)
  frame.onload = () => {
    const w = frame.contentWindow;
    if (!w) return frame.remove();
    w.addEventListener("afterprint", () => frame.remove(), { once: true });
    const fonts = Promise.all(Array.from(w.document.fonts, (f) => f.load().catch(() => null)));
    Promise.race([fonts, new Promise((r) => setTimeout(r, 3000))]).then(() => w.print());
  };
  frame.srcdoc = page;
  document.body.append(frame);
}

// ---------------------------------------------------------------- 80 mm receipt roll
// (no @page size: receipt printers set their own roll size in the print dialog / driver; the content is 74 mm wide)

const ROLL_CSS = `
@page{margin:3mm}
body{width:74mm;font-size:9pt;line-height:1.45}
.c{text-align:center}
.logo{width:16mm;height:16mm;object-fit:contain;margin:0 auto 1.5mm;filter:grayscale(1)}
.shop{font-size:12pt;font-weight:700}
.muted{color:#444;font-size:8pt}
.cut{border-top:1px dashed #000;margin:2.5mm 0}
.row{display:flex;justify-content:space-between;gap:2mm}
.row span:last-child{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.item{margin-bottom:1.5mm}
.item b{font-weight:600}
.total{font-size:12pt;font-weight:700}
.label{font-weight:600}
`;

function roll(o: AdminOrder, shop: ReceiptShop, t: ReceiptText, date: string, money: (c: number) => string) {
  const row = (a: string, b: string, cls = "") => `<div class="row ${cls}"><span>${a}</span><span>${b}</span></div>`;
  return `
<div class="c">
  ${shop.logo ? `<img class="logo" src="${esc(shop.logo)}" alt="">` : ""}
  <div class="shop">${esc(shop.name)}</div>
  ${shop.phone ? `<div class="muted">${esc(shop.phone)}</div>` : ""}
  ${shop.address ? `<div class="muted">${esc(shop.address)}</div>` : ""}
</div>
<div class="cut"></div>
${row(`<span class="label">${esc(t.orderNo)}</span>`, esc(o.orderNo))}
${row(esc(t.date), esc(date))}
<div class="cut"></div>
${o.items
  .map(
    (i) => `<div class="item"><b>${esc(i.name)}</b>${i.variant ? `<div class="muted">${esc(i.variant)}</div>` : ""}
${row(`${i.quantity} × ${esc(money(i.unitPriceCents))}`, esc(money(i.lineTotalCents)))}</div>`,
  )
  .join("")}
<div class="cut"></div>
${row(`${esc(t.subtotal)} <span class="muted">(${esc(t.itemsCount)})</span>`, esc(money(o.subtotalCents)))}
${row(esc(t.delivery), esc(t.deliveryValue))}
${o.discountCents > 0 ? row(esc(t.discount), `−${esc(money(o.discountCents))}`) : ""}
${row(esc(t.total), esc(money(o.totalCents)), "total")}
${row(esc(t.payment), `${esc(t.paymentMethod)} · ${esc(t.paymentStatus)}`)}
<div class="cut"></div>
<div class="label">${esc(t.customer)}</div>
<div>${esc(o.customerName)} · ${esc(localPhone(o.customerPhone))}</div>
<div class="muted">${esc(fullAddress(o))}</div>
${o.landmark ? `<div class="muted">${esc(o.landmark)}</div>` : ""}
${o.note ? `<div style="margin-top:1.5mm"><span class="label">${esc(t.note)}:</span> ${nl(o.note)}</div>` : ""}
<div class="cut"></div>
<div class="c">${esc(t.thanks)}</div>`;
}

// ---------------------------------------------------------------- A5 / A4 paper receipt

const SHEET_CSS = (format: "a5" | "a4", accent: string) => `
@page{size:${format === "a5" ? "A5" : "A4"};margin:${format === "a5" ? "11mm 11mm 12mm" : "16mm 16mm 18mm"}}
body{font-size:${format === "a5" ? "8.5pt" : "10pt"};line-height:1.5}
.muted{color:#6b7280}
.label{font-size:.78em;letter-spacing:.06em;text-transform:uppercase;color:#6b7280;font-weight:600;margin-bottom:1mm}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:8mm;padding-bottom:5mm;border-bottom:1.5pt solid ${accent}}
.brand{display:flex;align-items:center;gap:3.5mm;min-width:0}
.brand img{width:15mm;height:15mm;object-fit:contain;border-radius:2mm}
.shop{font-size:1.45em;font-weight:700;line-height:1.2}
.doc{text-align:right;flex-shrink:0}
.doc h1{margin:0 0 1.5mm;font-size:1.6em;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:${accent}}
.doc .no{font-size:1.1em;font-weight:600;font-variant-numeric:tabular-nums}
.parties{display:grid;grid-template-columns:1fr 1fr;gap:6mm;margin:6mm 0}
.parties .name{font-weight:600}
table{width:100%;border-collapse:collapse}
thead th{font-size:.78em;letter-spacing:.06em;text-transform:uppercase;color:#6b7280;font-weight:600;text-align:left;padding:0 2mm 2mm;border-bottom:.75pt solid #d1d5db}
tbody td{padding:2.5mm 2mm;border-bottom:.5pt solid #e5e7eb;vertical-align:middle}
th:first-child,td:first-child{padding-left:0}th:last-child,td:last-child{padding-right:0}
.num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.it{display:flex;align-items:center;gap:3mm}
.it img{width:10mm;height:10mm;object-fit:cover;border-radius:1.5mm;flex-shrink:0}
.it .ph{width:10mm;height:10mm;border-radius:1.5mm;background:#f3f4f6;flex-shrink:0}
.it .v{font-size:.88em}
tr{break-inside:avoid}
.bottom{display:flex;justify-content:space-between;align-items:flex-start;gap:8mm;margin-top:5mm;break-inside:avoid}
.pay{flex:1;min-width:0}
.pill{display:inline-block;padding:.4mm 2.2mm;border-radius:99px;border:.75pt solid currentColor;font-size:.85em;font-weight:600;margin-left:1.5mm}
.note{margin-top:4mm;padding:3mm 3.5mm;background:#f5f5f4;border-radius:2mm}
.totals{width:${format === "a5" ? "58%" : "48%"};flex-shrink:0}
.totals .r{display:flex;justify-content:space-between;gap:4mm;padding:1mm 0}
.totals .r span:last-child{font-variant-numeric:tabular-nums;white-space:nowrap}
.totals .grand{margin-top:1.5mm;padding-top:2.5mm;border-top:1pt solid #111;font-size:1.35em;font-weight:700}
.foot{margin-top:9mm;padding-top:4mm;border-top:.5pt solid #e5e7eb;text-align:center;break-inside:avoid}
.foot .thanks{font-weight:600;color:${accent}}
`;

function sheet(o: AdminOrder, shop: ReceiptShop, t: ReceiptText, date: string, money: (c: number) => string) {
  const contact = [shop.phone, shop.address].filter(Boolean).map((s) => esc(s!)).join(" · ");
  return `
<header class="top">
  <div class="brand">
    ${shop.logo ? `<img src="${esc(shop.logo)}" alt="">` : ""}
    <div style="min-width:0">
      <div class="shop">${esc(shop.name)}</div>
      ${contact ? `<div class="muted">${contact}</div>` : ""}
    </div>
  </div>
  <div class="doc">
    <h1>${esc(t.title)}</h1>
    <div class="no">${esc(o.orderNo)}</div>
    <div class="muted">${esc(date)}</div>
  </div>
</header>

<section class="parties">
  <div>
    <div class="label">${esc(t.customer)}</div>
    <div class="name">${esc(o.customerName)}</div>
    <div>${esc(localPhone(o.customerPhone))}</div>
    ${o.customerTelegram ? `<div class="muted">${esc(o.customerTelegram)}</div>` : ""}
  </div>
  <div>
    <div class="label">${esc(t.deliverTo)}</div>
    <div>${esc(fullAddress(o))}</div>
    ${o.landmark ? `<div class="muted">${esc(o.landmark)}</div>` : ""}
    <div class="muted">${esc(t.delivery)}: ${esc(o.deliveryZoneName)}</div>
  </div>
</section>

<table>
  <thead><tr><th>${esc(t.item)}</th><th class="num">${esc(t.qty)}</th><th class="num">${esc(t.unitPrice)}</th><th class="num">${esc(t.amount)}</th></tr></thead>
  <tbody>
    ${o.items
      .map(
        (i) => `<tr>
      <td><div class="it">${i.imageUrl ? `<img src="${esc(thumbUrl(i.imageUrl))}" alt="">` : `<div class="ph"></div>`}
        <div><div>${esc(i.name)}</div>${i.variant ? `<div class="v muted">${esc(i.variant)}</div>` : ""}</div></div></td>
      <td class="num">${i.quantity}</td>
      <td class="num">${esc(money(i.unitPriceCents))}</td>
      <td class="num">${esc(money(i.lineTotalCents))}</td>
    </tr>`,
      )
      .join("")}
  </tbody>
</table>

<section class="bottom">
  <div class="pay">
    <div class="label">${esc(t.payment)}</div>
    <div>${esc(t.paymentMethod)}<span class="pill">${esc(t.paymentStatus)}</span></div>
    ${o.note ? `<div class="note"><div class="label">${esc(t.note)}</div>${nl(o.note)}</div>` : ""}
  </div>
  <div class="totals">
    <div class="r"><span class="muted">${esc(t.subtotal)} · ${esc(t.itemsCount)}</span><span>${esc(money(o.subtotalCents))}</span></div>
    <div class="r"><span class="muted">${esc(t.delivery)}</span><span>${esc(t.deliveryValue)}</span></div>
    ${o.discountCents > 0 ? `<div class="r"><span class="muted">${esc(t.discount)}</span><span>−${esc(money(o.discountCents))}</span></div>` : ""}
    <div class="r grand"><span>${esc(t.total)}</span><span>${esc(money(o.totalCents))}</span></div>
  </div>
</section>

<footer class="foot">
  <div class="thanks">${esc(t.thanks)}</div>
  ${contact ? `<div class="muted">${esc(shop.name)} · ${contact}</div>` : ""}
</footer>`;
}
