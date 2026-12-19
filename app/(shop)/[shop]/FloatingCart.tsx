"use client";

import { ShoppingBag } from "lucide-react";
import { useTranslations } from "next-intl";
import { NAV_FORWARD } from "@/components/PageTransition";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useCart } from "@/lib/cart";
import { useShopPath } from "@/lib/shop-path";
import { cn } from "@/lib/utils";

/** button size (3.5rem) + 8px from every edge: where it may go */
const SIZE = 56;
const EDGE = 8;
/** the shop's content column (max-w-4xl = 56rem, centred): on wide screens the button stays inside it, not at the screen edge */
const COLUMN_REM = 56;
/** CSS: the column's left edge and width (100% = the screen's width, the button is `fixed`) */
const COL_LEFT = `max(0px, (100% - ${COLUMN_REM}rem) / 2)`;
const COL_WIDTH = `min(100%, ${COLUMN_REM}rem)`;
/** a press that moves less than this is a tap (opens checkout), more is a drag */
const DRAG_PX = 6;

type Spot = { x: number; y: number }; // 0–1 across / down the room the button has (so it stays on screen on resize)

/**
 * Home page: a round bag button floating over the page once the cart has something in it → checkout.
 * Drag it anywhere (mouse or finger) while on the page; a new visit or refresh puts it back at the bottom right (easy to reach).
 */
export function FloatingCart() {
  const t = useTranslations("home");
  const path = useShopPath();
  const { count } = useCart();
  // null = the default bottom-right corner
  const [spot, setSpot] = useState<Spot | null>(null);
  const [dragging, setDragging] = useState(false);
  const press = useRef<{ id: number; dx: number; dy: number; startX: number; startY: number; moved: boolean } | null>(null);

  // "You have 3 items" shows for 3 seconds when the bag first appears on this page (each load / refresh), then fades away
  const has = count > 0;
  const [bubbleGone, setBubbleGone] = useState(false);
  useEffect(() => {
    if (!has) return;
    const timer = setTimeout(() => setBubbleGone(true), 3000);
    return () => clearTimeout(timer);
  }, [has]);

  if (count === 0) return null;

  /** the pointer's place → the button's spot, kept fully on screen */
  const spotAt = (clientX: number, clientY: number, dx: number, dy: number): Spot => {
    // same column as the CSS below: across = inside the content column, down = the whole screen
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const colWidth = Math.min(window.innerWidth, COLUMN_REM * rem);
    const colLeft = (window.innerWidth - colWidth) / 2;
    const roomX = Math.max(1, colWidth - SIZE - 2 * EDGE);
    const roomY = Math.max(1, window.innerHeight - SIZE - 2 * EDGE);
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    return { x: clamp((clientX - dx - colLeft - EDGE) / roomX), y: clamp((clientY - dy - EDGE) / roomY) };
  };

  return (
    <Link
      href={path("/checkout")}
      transitionTypes={NAV_FORWARD}
      aria-label={t("cartCount", { count })}
      draggable={false}
      onDragStart={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        const r = e.currentTarget.getBoundingClientRect();
        press.current = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, startX: e.clientX, startY: e.clientY, moved: false };
      }}
      onPointerMove={(e) => {
        const p = press.current;
        if (!p || p.id !== e.pointerId) return;
        if (!p.moved) {
          if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < DRAG_PX) return;
          p.moved = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
        }
        setSpot(spotAt(e.clientX, e.clientY, p.dx, p.dy));
      }}
      onPointerUp={(e) => {
        const p = press.current;
        if (!p || p.id !== e.pointerId || !p.moved) return;
        const end = spotAt(e.clientX, e.clientY, p.dx, p.dy);
        setSpot(end);
        setDragging(false);
      }}
      onPointerCancel={() => {
        press.current = null;
        setDragging(false);
      }}
      // a drag doesn't open the checkout when it is let go
      onClickCapture={(e) => {
        if (press.current?.moved) e.preventDefault();
        press.current = null;
      }}
      // spot set: placed by its share of the screen (100% = the screen's width / height), so it stays on screen when that changes
      // across: a share of the content column (so on wide screens it stays inside the layout); down: of the screen
      style={
        spot
          ? { left: `calc(${COL_LEFT} + ${EDGE}px + (${COL_WIDTH} - ${SIZE + 2 * EDGE}px) * ${spot.x})`, top: `calc(${EDGE}px + (100% - ${SIZE + 2 * EDGE}px) * ${spot.y})` }
          : // default: bottom right of the content column, with room around it so a thumb reaches it easily
            { right: `calc(${COL_LEFT} + 1.25rem)` }
      }
      className={cn(
        // the holder: its place on screen + dragging (touch-none: a finger on it drags the button, not the page)
        "fixed z-30 size-14 touch-none rounded-full outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50",
        "motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-75",
        !spot && "bottom-[max(1.5rem,calc(env(safe-area-inset-bottom)+1rem))]",
        dragging ? "cursor-grabbing" : "cursor-pointer",
      )}
    >
      {/* two rings swelling out of the button and fading, one after the other (stopped while dragged) */}
      {!dragging && (
        <>
          <span className="pointer-events-none absolute inset-0 rounded-full bg-primary/35 motion-safe:animate-cart-ring" aria-hidden />
          <span className="pointer-events-none absolute inset-0 rounded-full bg-primary/35 motion-safe:animate-cart-ring" style={{ animationDelay: "0.8s" }} aria-hidden />
        </>
      )}
      {/* the glass button: hops now and then (with the rings) so the cart is noticed */}
      <span
        className={cn(
          "glass-gloss relative grid size-full place-items-center rounded-full bg-primary/88 text-primary-foreground",
          dragging ? "scale-110" : "motion-safe:animate-cart-hop",
        )}
      >
        <ShoppingBag className="size-6" strokeWidth={1.75} aria-hidden />
        {/* pulses while there is something to check out; key = count → bounces again when an item is added / removed */}
        <span
          key={count}
          className="animate-cart-badge absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full bg-background px-1 text-xs font-semibold text-primary ring-2 ring-primary"
        >
          {count}
        </span>
      </span>
      {/* "You have 3 items" (first 3 seconds of the page): beside the button, on the side with room (left of it unless it was dragged to the left half).
          Part of the link (tapping it opens checkout too); screen readers get the same words from the link's label. */}
      <span
        aria-hidden
        className={cn(
          "glass-panel absolute top-1/2 -translate-y-1/2 rounded-full bg-background/85 px-3.5 py-2 text-sm font-medium whitespace-nowrap text-foreground transition-[opacity,translate] duration-300",
          "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-2",
          spot && spot.x < 0.5 ? "left-full ml-3" : "right-full mr-3",
          // after 3 seconds: fades and slides back toward the bag; no longer catches taps
          bubbleGone && cn("pointer-events-none opacity-0", spot && spot.x < 0.5 ? "-translate-x-2" : "translate-x-2"),
        )}
      >
        {t("cartBubble", { count })}
      </span>
    </Link>
  );
}
