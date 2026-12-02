"use client";

import { useShopPath } from "@/lib/shop-path";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";

// Set when a product card is tapped. Module state survives client navigation but
// resets on a full page load (e.g. opened from a QR code or a shared link).
let cameFromList = false;
export function markFromList() {
  cameFromList = true;
}

export function BackButton({ label }: { label: string }) {
  const path = useShopPath();
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      size="icon"
      className="relative size-10 shrink-0 rounded-full bg-foreground/45 text-background backdrop-blur-md after:absolute after:-inset-0.5 after:content-[''] hover:bg-foreground/60 hover:text-background md:size-9 md:bg-background md:text-foreground md:hover:bg-background/90"
      aria-label={label}
      // back to the list keeps its search/filter + scroll; otherwise go to home
      onClick={() => (cameFromList ? router.back() : router.push(path()))}
    >
      <ChevronLeft className="size-5" aria-hidden />
    </Button>
  );
}
