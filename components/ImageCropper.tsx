"use client";

import { Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Slider } from "@/components/ui/slider";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

/** shapes to cut: width / height ("original" = the photo's own shape). The shop shows product photos square. */
const SHAPES = { "1:1": 1, "4:5": 4 / 5, "4:3": 4 / 3, original: 0 } as const;
type Shape = keyof typeof SHAPES;
const MAX_ZOOM = 4;
/** the cut photo's longest side at most (the server shrinks to 1920 px anyway) */
const MAX_OUT = 2400;

/**
 * Crop a picked photo before it is uploaded: a frame in the chosen shape (square by default), the photo always fills it.
 * Drag (mouse or finger) or the arrow keys move the photo; the slider, ＋ / −, the mouse wheel or two fingers zoom.
 * "Use photo" → the cut part as a new file (`onDone`); Cancel / Esc → `onCancel` (nothing is uploaded).
 */
export function ImageCropper({ file, onDone, onCancel }: { file: File; onDone: (cropped: File) => void; onCancel: () => void }) {
  const t = useTranslations("admin.crop");
  const [src, setSrc] = useState("");
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [shape, setShape] = useState<Shape>("1:1");
  const [zoom, setZoom] = useState(1);
  // the point of the photo at the frame's centre, as a share of its width / height (0–1): kept when the frame resizes
  const [center, setCenter] = useState({ x: 0.5, y: 0.5 });
  const [frame, setFrame] = useState({ w: 0, h: 0 });
  const [busy, setBusy] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  // the picked file as an address the <img> can show (freed when the cropper closes)
  useEffect(() => {
    const url = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the object URL exists only in the browser and must be revoked
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // the frame's size on screen (changes with the shape and the window)
  useLayoutEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const measure = () => setFrame({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [natural]);

  const ratio = natural ? (shape === "original" ? natural.w / natural.h : SHAPES[shape]) : 1;
  // the photo fills the frame at zoom 1 (cover); bigger with zoom
  const scale = natural && frame.w ? Math.max(frame.w / natural.w, frame.h / natural.h) * zoom : 0;
  const shown = natural ? { w: natural.w * scale, h: natural.h * scale } : { w: 0, h: 0 };

  /** keeps the frame fully on the photo (no empty edge) */
  const clamp = (c: { x: number; y: number }, w = shown.w, h = shown.h) => {
    if (!w || !h) return c;
    const hx = frame.w / (2 * w);
    const hy = frame.h / (2 * h);
    return { x: Math.min(1 - hx, Math.max(hx, c.x)), y: Math.min(1 - hy, Math.max(hy, c.y)) };
  };
  const c = clamp(center);

  const move = (dx: number, dy: number) => shown.w && setCenter((cur) => clamp({ x: clamp(cur).x - dx / shown.w, y: clamp(cur).y - dy / shown.h }));
  const zoomTo = (z: number) => setZoom(Math.min(MAX_ZOOM, Math.max(1, z)));

  async function apply() {
    const img = imgRef.current;
    if (!img || !natural || !scale) return;
    setBusy(true);
    // the frame's part of the photo, in the photo's own pixels
    const cw = frame.w / scale;
    const ch = frame.h / scale;
    const sx = c.x * natural.w - cw / 2;
    const sy = c.y * natural.h - ch / 2;
    const out = Math.min(1, MAX_OUT / Math.max(cw, ch));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(cw * out);
    canvas.height = Math.round(ch * out);
    const ctx = canvas.getContext("2d");
    if (!ctx) return onCancel();
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, cw, ch, 0, 0, canvas.width, canvas.height);
    // PNG keeps see-through parts; photos as JPEG (the upload re-encodes to WebP)
    const type = file.type === "image/png" ? "image/png" : "image/jpeg";
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, 0.92));
    setBusy(false);
    if (!blob) return onCancel();
    onDone(new File([blob], file.name.replace(/\.\w+$/, "") + (type === "image/png" ? ".png" : ".jpg"), { type }));
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onCancel()}>
      <DialogContent className="flex max-h-[95dvh] flex-col gap-4 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("hint")}</DialogDescription>
        </DialogHeader>

        {/* shape of the cut: square first (how the shop shows product photos) */}
        <ToggleGroup
          type="single"
          value={shape}
          onValueChange={(v) => {
            if (!v) return;
            setShape(v as Shape);
            setZoom(1);
          }}
          aria-label={t("shape")}
          variant="outline"
          size="sm"
          className="self-start"
        >
          {(Object.keys(SHAPES) as Shape[]).map((s) => (
            <ToggleGroupItem key={s} value={s} className="px-3">
              {s === "original" ? t("original") : s}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        {/* the frame: the photo moves under it; what is inside is what gets uploaded */}
        <div className="flex min-h-0 justify-center">
          <div
            ref={frameRef}
            role="application"
            tabIndex={0}
            aria-label={t("frame")}
            aria-roledescription={t("frameRole")}
            // in the chosen shape, as wide as the dialog but never taller than 55% of the screen (tall shapes get narrower)
            style={{ aspectRatio: ratio, width: `min(100%, calc(55dvh * ${ratio}))` }}
            className={cn(
              "relative touch-none overflow-hidden rounded-lg bg-muted outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50",
              natural ? "cursor-grab active:cursor-grabbing" : "animate-pulse",
            )}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              if (pointers.current.size === 2) {
                const [a, b] = [...pointers.current.values()];
                pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom };
              }
            }}
            onPointerMove={(e) => {
              const last = pointers.current.get(e.pointerId);
              if (!last) return;
              pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              if (pointers.current.size === 2 && pinch.current) {
                // two fingers: zoom by how far apart they are now
                const [a, b] = [...pointers.current.values()];
                zoomTo((pinch.current.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.current.dist);
              } else if (pointers.current.size === 1) {
                move(e.clientX - last.x, e.clientY - last.y);
              }
            }}
            onPointerUp={(e) => {
              pointers.current.delete(e.pointerId);
              if (pointers.current.size < 2) pinch.current = null;
            }}
            onPointerCancel={(e) => {
              pointers.current.delete(e.pointerId);
              pinch.current = null;
            }}
            onWheel={(e) => zoomTo(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 40 : 10;
              const keys: Record<string, () => void> = {
                ArrowLeft: () => move(step, 0),
                ArrowRight: () => move(-step, 0),
                ArrowUp: () => move(0, step),
                ArrowDown: () => move(0, -step),
                "+": () => zoomTo(zoom + 0.1),
                "=": () => zoomTo(zoom + 0.1),
                "-": () => zoomTo(zoom - 0.1),
              };
              if (keys[e.key]) {
                e.preventDefault();
                keys[e.key]();
              }
            }}
          >
            {src && (
              // eslint-disable-next-line @next/next/no-img-element -- a local file being cropped, not a page image
              <img
                ref={imgRef}
                src={src}
                alt=""
                draggable={false}
                onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
                className={cn("pointer-events-none absolute top-0 left-0 max-w-none origin-top-left", !natural && "invisible")}
                style={natural && scale ? { width: shown.w, height: shown.h, transform: `translate(${frame.w / 2 - c.x * shown.w}px, ${frame.h / 2 - c.y * shown.h}px)` } : undefined}
              />
            )}
            {/* thirds grid, to line the product up */}
            {natural && (
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 ring-1 ring-white/70 ring-inset" aria-hidden>
                {Array.from({ length: 9 }, (_, i) => (
                  <span key={i} className="border-white/40 [&:not(:nth-child(3n))]:border-r [&:nth-child(-n+6)]:border-b" />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* zoom */}
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="icon-sm" className="rounded-md" onClick={() => zoomTo(zoom - 0.25)} disabled={zoom <= 1} aria-label={t("zoomOut")}>
            <Minus aria-hidden />
          </Button>
          <Slider value={[zoom]} min={1} max={MAX_ZOOM} step={0.01} onValueChange={([z]) => zoomTo(z)} aria-label={t("zoom")} className="flex-1" />
          <Button type="button" variant="outline" size="icon-sm" className="rounded-md" onClick={() => zoomTo(zoom + 0.25)} disabled={zoom >= MAX_ZOOM} aria-label={t("zoomIn")}>
            <Plus aria-hidden />
          </Button>
        </div>

        {/* a matching pair: same height and width (side by side, full width on phones) */}
        <DialogFooter className="grid grid-cols-2 gap-2 sm:flex">
          <Button type="button" variant="outline" className="h-11 sm:min-w-32" onClick={onCancel} disabled={busy}>
            {t("cancel")}
          </Button>
          <Button type="button" className="h-11 sm:min-w-32" onClick={apply} disabled={!natural || busy}>
            {t("apply")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
