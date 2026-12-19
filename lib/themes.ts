/** seasonal looks a shop can turn on (Admin → Settings → Appearance; `ShopSettings.theme`). "none" = the normal shop. */
export const THEMES = ["none", "christmas"] as const;
export type ShopTheme = (typeof THEMES)[number];
export const isTheme = (v: unknown): v is ShopTheme => typeof v === "string" && (THEMES as readonly string[]).includes(v);
