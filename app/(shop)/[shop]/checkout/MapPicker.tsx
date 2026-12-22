"use client";

import "leaflet/dist/leaflet.css";
import type { Map as LMap } from "leaflet";
import { MapPin, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type LatLng = { lat: number; lng: number };
const START: LatLng = { lat: 11.5564, lng: 104.9282 }; // Phnom Penh

/** the picked spot is saved as a Google Maps link (same `mapUrl` field the admin + Telegram already open) */
export const mapLink = (p: LatLng) => `https://www.google.com/maps?q=${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;

/**
 * OpenStreetMap with a pin in the middle: the customer taps a spot, drags the pin onto it (one finger is enough), or
 * moves/zooms the map (on phones with two fingers, so scrolling the page over it doesn't move it); the spot under the
 * pin's tip is the location. "" = nothing picked yet (grey pin). `goTo`: the phone's location from checkout's
 * "Use my location" button (next to the province) — the map flies there and that spot becomes the pin.
 */
export function MapPicker({ value, onChange, goTo }: { value: string; onChange: (url: string) => void; goTo?: LatLng | null }) {
  const t = useTranslations("checkout");
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LMap>(null);
  // a location that arrived before the map finished loading (applied once it has)
  const pending = useRef<LatLng | null>(null);
  // the pin while it is being dragged: how far its tip is from the map centre (px); null = resting in the middle
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const grab = useRef<{ id: number; x: number; y: number } | null>(null);
  // the latest offset (state can lag one frame behind a fast finger; the release reads this)
  const offset = useRef({ x: 0, y: 0 });
  // latest onChange without re-creating the map
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    let off = false;
    import("leaflet").then((L) => {
      if (off || !box.current) return;
      // touch screens: one finger scrolls the PAGE (dragging off → Leaflet lets the browser scroll over the map), a tap
      // moves the pin there, two fingers move + zoom the map (Leaflet's pinch follows the fingers). Mouse: drag as usual.
      // The mouse wheel scrolls the page too (no wheel zoom).
      const touch = matchMedia("(pointer: coarse)").matches;
      const m = L.map(box.current, { scrollWheelZoom: false, dragging: !touch }).setView(START, 12);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(m);
      // added after the first setView, so only the customer's moves count
      m.on("moveend", () => onChangeRef.current(mapLink(m.getCenter())));
      m.on("click", (e) => m.panTo(e.latlng));
      map.current = m;
      if (pending.current) m.setView(pending.current, 17);
    });
    return () => {
      off = true;
      map.current?.remove();
      map.current = null;
    };
  }, []);

  // checkout found the phone's location: fly there (→ moveend saves it as the pin)
  useEffect(() => {
    if (!goTo) return;
    pending.current = goTo;
    map.current?.setView(goTo, 17);
  }, [goTo]);

  // dragging the pin: it follows the finger (kept inside the map); on release the map slides that spot to the middle
  // while the pin glides back (same 0.25 s), and moveend saves it. A tap on the pin without moving picks the centre.
  const onPinDown = (e: React.PointerEvent) => {
    if (!e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    offset.current = { x: 0, y: 0 };
    setDrag(offset.current);
  };
  const onPinMove = (e: React.PointerEvent) => {
    const g = grab.current;
    const b = box.current;
    if (!g || g.id !== e.pointerId || !b) return;
    const w = b.clientWidth / 2 - 6;
    const h = b.clientHeight / 2 - 6;
    offset.current = { x: Math.max(-w, Math.min(w, e.clientX - g.x)), y: Math.max(-h, Math.min(h, e.clientY - g.y)) };
    setDrag(offset.current);
  };
  const onPinUp = (e: React.PointerEvent) => {
    const g = grab.current;
    const m = map.current;
    const b = box.current;
    if (!g || g.id !== e.pointerId) return;
    grab.current = null;
    const at = offset.current;
    setDrag(null);
    if (!m || !b || e.type === "pointercancel") return;
    if (Math.hypot(at.x, at.y) < 4) onChange(mapLink(m.getCenter()));
    else m.panTo(m.containerPointToLatLng([b.clientWidth / 2 + at.x, b.clientHeight / 2 + at.y]));
  };

  return (
    <div className="flex flex-col gap-2">
      {/* isolate: Leaflet's own z-index stays under the header and popovers */}
      <div className="relative isolate h-64 overflow-hidden rounded-xl border bg-muted">
        <div ref={box} role="application" aria-label={t("mapUrl")} className="size-full" />
        {/* the pin: its tip is the map centre; grey until a spot is picked. It can be grabbed (a 48px handle around it,
            touch-action none so the page doesn't scroll while it's held); lifted a little while dragged. Keyboard
            users move the map itself (arrow keys). */}
        <div
          aria-hidden
          onPointerDown={onPinDown}
          onPointerMove={onPinMove}
          onPointerUp={onPinUp}
          onPointerCancel={onPinUp}
          style={{ transform: `translate(${drag?.x ?? 0}px, ${drag?.y ?? 0}px)` }}
          className={cn(
            "absolute top-1/2 left-1/2 z-[500] flex size-12 -translate-x-1/2 -translate-y-full touch-none items-end justify-center select-none",
            drag ? "cursor-grabbing" : "cursor-grab transition-transform duration-250 ease-out",
          )}
        >
          <MapPin
            className={cn(
              "size-10 fill-current stroke-white drop-shadow-md transition-[scale,translate] duration-150",
              value || drag ? "text-primary" : "text-muted-foreground",
              drag && "-translate-y-1.5 scale-110 drop-shadow-xl",
            )}
          />
        </div>
        {/* a pin picked by mistake (the field is optional): a small ✕ in the corner takes it off, only while one is set.
            44px tap area around a 32px circle; solid (no blur: the map moves behind it) */}
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label={t("removePin")}
            title={t("removePin")}
            className="group absolute top-1 right-1 z-[500] grid size-11 place-items-center rounded-full"
          >
            <span className="grid size-8 place-items-center rounded-full bg-background/90 text-foreground shadow-md ring-1 ring-black/5 transition-transform group-active:scale-90 dark:ring-white/10">
              <X className="size-4" aria-hidden />
            </span>
          </button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t("mapHint")}</p>
    </div>
  );
}
