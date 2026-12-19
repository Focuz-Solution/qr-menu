"use client";

import { useShopPath } from "@/lib/shop-path";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import { addTransitionType, startTransition } from "react";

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
      className="glass-button relative size-10 shrink-0 rounded-full text-foreground after:absolute after:-inset-0.5 after:content-[''] hover:bg-background/85 hover:text-foreground md:size-9"
      aria-label={label}
      // back to the list keeps its search/filter + scroll (the browser's back: no slide, the photo still flies back);
      // otherwise go to home, sliding back
      onClick={() =>
        cameFromList
          ? router.back()
          : startTransition(() => {
              addTransitionType("nav-back");
              router.push(path());
            })
      }
    >
      <ChevronLeft className="size-5" aria-hidden />
    </Button>
  );
}
