import { landscapeSvg } from "@/components/themes/christmas-landscape";

// The Christmas theme's landscape as one SVG file: built once at build time (static), then cached by the browser
// for a day (and by the CDN), so shop pages only carry an <img> instead of the whole drawing. Fixed text, no user input.
export const dynamic = "force-static";

export function GET() {
  return new Response(landscapeSvg(), {
    headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800" },
  });
}
