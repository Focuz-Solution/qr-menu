"use client";

import { Check, Gift, Minus, Plus, ShoppingBag, Tag, Trash2, Truck, type LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { CartLink } from "@/components/CartLink";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { type Lang, pick, type Product } from "@/lib/shop";
import { QtyInput } from "@/components/QtyInput";
import { addToCart, cartKey, setQty, useCart } from "@/lib/cart";
import { MAX_QTY } from "@/lib/orders";
import { parseRich, type RichBlock, type RichDoc, type RichInline } from "@/lib/rich-text";
import { cn } from "@/lib/utils";
import { BackButton } from "./BackButton";
import { Variants } from "./Variants";

// The product comes from page.tsx (database).
export function ProductView({ product: p }: { product: Product }) {
  const lang = useLocale() as Lang;
  const t = useTranslations("product");

  const sections = [
    { key: "description", title: t("description"), body: pick(p.description, lang) },
    { key: "howToUse", title: t("howToUse"), body: (p.howToUse && pick(p.howToUse, lang)) },
    { key: "ingredients", title: t("ingredients"), body: p.ingredients },
  ].filter((s) => s.body);

  return (
    <article className="relative md:pb-6">
      {/* phones: back floats over the photo (the zoom button is on the right, in Gallery); desktop: normal row above the columns */}
      <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-3 pt-3 md:static md:pb-4">
        <BackButton label={t("back")} />
      </div>

      <Variants
        product={p}
        header={
          <div className="space-y-1">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                {/* brand + name on one row: "Soie Studio Silk Scarf" (the brand bold in the shop colour) */}
                <h1 className="text-xl leading-snug font-medium">
                  {p.brand && <span className="font-bold tracking-wide text-primary">{p.brand} </span>}
                  {pick(p.name, lang)}
                </h1>
                {!p.inStock && <Badge variant="secondary" className="h-6 px-2">{t("outOfStock")}</Badge>}
              </div>
            </div>
          </div>
        }
        // the product's YouTube video (Admin → product → YouTube video): last slide of the photo gallery
        video={p.youtube || undefined}
        footer={(image, sizeId, askPick) => <AddToCart slug={p.slug} image={image} sizeId={sizeId} disabled={!p.inStock} askPick={askPick} />}
        details={
          // always open: each section a frosted glass card (title + text), no collapse arrow
          // the sheet's own 12px gap separates it from the choices above (no extra top padding)
          <div className="space-y-3">
            {sections.map((s) => (
              <section key={s.key} className="glass-panel space-y-2 rounded-3xl p-4">
                <h2 className="font-semibold">{s.title}</h2>
                <div className="leading-relaxed whitespace-pre-line text-muted-foreground">
                  {s.key === "howToUse" ? <Steps text={s.body!} /> : s.key === "description" ? <Description text={s.body!} /> : s.body}
                </div>
              </section>
            ))}
          </div>
        }
      />
    </article>
  );
}

// Adds the picked variant (else the photo showing) + the size picked: another variant or size = its own cart line.
// No variant picked on a product with variants → tapping asks for one ("choose an option") instead of adding.
// No photo showing (`null`: the video slide of a product without variants) → off until a photo shows.
function AddToCart({ slug, image, sizeId, disabled, askPick }: { slug: string; image: string | undefined | null; sizeId?: string; disabled: boolean; askPick: () => void }) {
  const t = useTranslations("product");
  const key = cartKey(slug, image ?? "", sizeId);
  const qty = useCart().items.find((i) => i.key === key)?.qty ?? 0;
  return (
    // pinned to the bottom of the screen while the description scrolls under it (sticky in the product sheet / right
    // column, so it never covers anything below the product); clear frosted glass, the text behind it blurred.
    // phones: a full-width bar with a thin bright top edge, above the iPhone home bar.
    // desktop: a floating glass capsule 16px above the screen edge, the buttons inset from its edge, a bright rim + soft shadow
    <div className="glass-bar sticky bottom-0 z-20 -mx-4 flex gap-2 border-t border-white/60 dark:border-white/10 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] [--glass-alpha:45%] [--glass-blur:26px] shadow-[0_-1px_0_rgb(0_0_0/0.04)] md:bottom-4 md:mx-0 md:mt-2 md:rounded-[1.75rem] md:border-0 md:p-2.5 md:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.7),inset_0_1px_0_rgb(255_255_255/0.95),0_18px_40px_-18px_rgb(0_0_0/0.35)] dark:md:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1),inset_0_1px_0_rgb(255_255_255/0.14),0_18px_40px_-18px_rgb(0_0_0/0.7)]">
      {/* in the cart already (this option + size) → "Remove" takes that line out, and it turns back into "Add to cart".
          One button either way, so keyboard focus stays on it. */}
      <Button
        size="lg"
        variant={qty > 0 ? "outline" : "default"}
        // in the cart: a compact Remove (just fits its text), the quantity pill takes the room
        className={cn("h-12 rounded-full", qty > 0 ? "shrink-0 px-4 text-destructive hover:text-destructive" : "flex-1")}
        // removing always works (even if the product went out of stock); adding needs a photo showing and stock
        disabled={qty === 0 && (disabled || image === null)}
        onClick={() => (qty > 0 ? setQty(key, 0) : image === undefined ? askPick() : image !== null && addToCart(key))}
      >
        {qty > 0 ? <Trash2 className="size-5" aria-hidden /> : <ShoppingBag className="size-5" aria-hidden />}
        {qty > 0 ? t("remove") : t("addToBag")}
      </Button>
      {qty > 0 && (
        <div className="glass-button flex h-12 min-w-0 flex-1 items-center rounded-full active:scale-100!">
          <Button variant="ghost" size="icon" className="h-11 w-10 rounded-full" aria-label={t("less")} onClick={() => setQty(key, qty - 1)}>
            <Minus className="size-4" aria-hidden />
          </Button>
          <QtyInput value={qty} onChange={(q) => setQty(key, q)} label={t("quantity")} className="min-w-5 flex-1" />
          <Button variant="ghost" size="icon" className="h-11 w-10 rounded-full" aria-label={t("more")} disabled={qty >= MAX_QTY} onClick={() => setQty(key, qty + 1)}>
            <Plus className="size-4" aria-hidden />
          </Button>
        </div>
      )}
      {qty > 0 && <CartLink className="glass-button size-12" />}
    </div>
  );
}

// "1. Do this\n2. Then this" (or Khmer "១. …") → numbered step rows
function Steps({ text }: { text: string }) {
  const steps = text.split("\n").map((line) => {
    const m = line.match(/^\s*([0-9០-៩]+)[.)]\s*(.*)$/);
    return m ? { n: m[1], body: m[2] } : { n: "", body: line };
  });
  return (
    <ol className="space-y-2">
      {steps.map((step, i) => (
        <li key={i} className="flex gap-1.5">
          <span className="w-5 shrink-0 font-semibold text-primary">{step.n || i + 1}.</span>
          <span className="text-foreground/80">{step.body}</span>
        </li>
      ))}
    </ol>
  );
}

type LineKind = "feature" | "offer" | "item" | "heading";

// "✅ …" = feature, "💵 …" = offer, "• …" = item, anything else = heading; the emoji/bullet itself is dropped
function parseLine(line: string): { kind: LineKind; text: string } {
  const t = line.trim();
  if (t.startsWith("✅")) return { kind: "feature", text: t.slice(1).trim() };
  if (t.startsWith("💵")) return { kind: "offer", text: t.slice(2).trim() };
  if (t.startsWith("•")) return { kind: "item", text: t.slice(1).trim() };
  return { kind: "heading", text: t };
}

// ponytail: icon picked by keyword (km + en); add words here if a new offer gets the wrong icon
function offerIcon(text: string): LucideIcon | null {
  if (/ដឹក|delivery/i.test(text)) return Truck;
  if (/ថែម|ហ្វ្រី|free/i.test(text)) return Gift;
  return null;
}

// Description written with the editor: drawn node by node with React (text only, never raw HTML)
const ALIGN = { left: "", center: "text-center", right: "text-right" } as const;
const MARK = { bold: "font-semibold text-foreground", italic: "italic", underline: "underline", strike: "line-through" } as const;

function RichInlines({ nodes }: { nodes?: RichInline[] }) {
  return nodes?.map((n, i) =>
    n.type === "hardBreak" ? <br key={i} /> : n.marks ? <span key={i} className={cn(n.marks.map((m) => MARK[m.type]))}>{n.text}</span> : n.text,
  );
}

function RichBlocks({ blocks }: { blocks: RichBlock[] }) {
  return blocks.map((b, i) => {
    if (b.type === "bulletList" || b.type === "orderedList") {
      const L = b.type === "bulletList" ? "ul" : "ol";
      return (
        <L key={i} className={cn("space-y-1 pl-5", b.type === "bulletList" ? "list-disc" : "list-decimal")}>
          {b.content.map((item, j) => (
            <li key={j}><RichBlocks blocks={item.content} /></li>
          ))}
        </L>
      );
    }
    const align = ALIGN[b.attrs?.textAlign ?? "left"];
    if (b.type === "heading") {
      const H = b.attrs.level === 2 ? "h3" : "h4"; // the page's own headings come first
      return <H key={i} className={cn("pt-1 font-semibold text-foreground", b.attrs.level === 2 ? "text-lg" : "text-base", align)}><RichInlines nodes={b.content} /></H>;
    }
    return <p key={i} className={cn("min-h-[1lh]", align)}><RichInlines nodes={b.content} /></p>;
  });
}

// an empty line typed in the editor (no text, only spaces / line breaks)
const blank = (b: RichBlock) => b.type === "paragraph" && !b.content?.some((n) => n.type === "text" && n.text.trim());

function RichDescription({ doc }: { doc: RichDoc }) {
  // empty lines at the start / end would show as blank space inside the card; the ones in between are kept
  const from = doc.content.findIndex((b) => !blank(b));
  const to = doc.content.findLastIndex((b) => !blank(b));
  const blocks = from < 0 ? [] : doc.content.slice(from, to + 1);
  // line breaks (Shift+Enter) / spaces at the very end of the last paragraph would add blank lines too
  const last = blocks.at(-1);
  if (last?.type === "paragraph" && last.content) {
    const content = [...last.content];
    while (content.length && (content.at(-1)!.type === "hardBreak" || !(content.at(-1) as { text: string }).text.trim())) content.pop();
    blocks[blocks.length - 1] = { ...last, content };
  }
  return (
    <div className="flex flex-col gap-1 whitespace-pre-wrap text-foreground/80">
      <RichBlocks blocks={blocks} />
    </div>
  );
}

// Product description: editor text as written; old plain text as a checklist + offer box instead of raw emoji lines
function Description({ text }: { text: string }) {
  const doc = parseRich(text);
  if (doc) return <RichDescription doc={doc} />;
  // consecutive lines of the same kind form one group (one list / one box)
  const groups: { kind: LineKind; lines: string[] }[] = [];
  for (const raw of text.split("\n")) {
    if (!raw.trim()) continue;
    const { kind: parsed, text: line } = parseLine(raw);
    // a "•" line about delivery or a free gift belongs with the offers (cream box), not the plain checklist
    const kind = parsed === "item" && offerIcon(line) ? "offer" : parsed;
    const last = groups.at(-1);
    if (last && last.kind === kind && kind !== "heading") last.lines.push(line);
    else groups.push({ kind, lines: [line] });
  }

  return (
    // gap-2.5 = the spacing inside the lists, so a heading sits as close to its list as the rows do
    <div className="flex flex-col gap-2.5 whitespace-normal">
      {groups.map((g, i) => {
        if (g.kind === "heading") {
          return (
            // reads as one more check row: same badge, weight and text colour as the list under it
            <p key={i} className="flex items-start gap-3 text-foreground/80">
              <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
              </span>
              {g.lines[0]}
            </p>
          );
        }
        if (g.kind === "feature") {
          return (
            <ul key={i} className="space-y-2.5">
              {g.lines.map((line) => (
                <li key={line} className="flex items-start gap-3">
                  <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                    <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
                  </span>
                  <span className="text-foreground/80">{line}</span>
                </li>
              ))}
            </ul>
          );
        }
        if (g.kind === "offer") {
          return (
            <ul key={i} className="space-y-2.5 rounded-2xl bg-secondary p-4">
              {g.lines.map((line) => {
                const Icon = offerIcon(line) ?? Tag;
                return (
                  <li key={line} className="flex items-center gap-3">
                    <Icon className="size-5 shrink-0 text-primary" strokeWidth={1.75} aria-hidden />
                    <span className="font-medium text-foreground">{line}</span>
                  </li>
                );
              })}
            </ul>
          );
        }
        return (
          <ul key={i} className="space-y-2.5">
            {g.lines.map((line) => (
              <li key={line} className="flex items-start gap-3">
                <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                  <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
                </span>
                <span className="text-foreground/80">{line}</span>
              </li>
            ))}
          </ul>
        );
      })}
    </div>
  );
}
