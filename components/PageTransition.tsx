import { ViewTransition } from "react";

/** link tags (Link `transitionTypes`): deeper into the shop (list → product → checkout) or back out of it */
export const NAV_FORWARD = ["nav-forward"];
export const NAV_BACK = ["nav-back"];

const SLIDE = { "nav-forward": "nav-forward", "nav-back": "nav-back", default: "none" };

/**
 * A shop page's content, for page-to-page motion (React <ViewTransition>, browser View Transitions API; CSS in globals.css):
 * a link tagged "nav-forward" slides the old page out to the left and the new one in from the right, "nav-back" the
 * other way. Untagged changes (the browser's / phone's back, refresh) don't slide — the product photo still morphs.
 * Browsers without view transitions just change page as before. In each page, not the layout (layouts stay put).
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter={SLIDE} exit={SLIDE} default="none">
      <div>{children}</div>
    </ViewTransition>
  );
}
