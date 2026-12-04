// Layout constants shared by the planet and the page (kept out of Planet.tsx so importing them does not
// pull three.js into the page bundle).

/** Desktop space taken by the country panel on the right: right inset + width + gap. */
export const PANEL_SPACE_PX = 24 + 440 + 24;

/** Below this width the layout is mobile (planet framing, bottom sheet). Matches Tailwind's sm breakpoint. */
export const MOBILE_BREAKPOINT = 640;

/** How far a country's sheet is up on phones. */
export type SheetStop = "peek" | "half" | "full";
