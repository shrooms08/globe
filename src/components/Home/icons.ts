// 24x24 SVG paths for chip icons. Category paths are the design's ICON table (Globe Visual Direction.dc.html);
// "other" (hex gem) is new for the app. Colours come from src/theme.ts.
import type { MarkerCategory } from "@/theme";

export const CATEGORY_ICON: Record<MarkerCategory, string> = {
  politics: "M7 3h10v7H7z M3 11h18v10H3z M8.5 14h7v1.8h-7z",
  sports: "M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z M12 7.2l4.3 3.1-1.6 5h-5.4l-1.6-5z",
  weather: "M7 19a5 5 0 0 1-.7-9.95A6 6 0 0 1 17.6 8.1 4.5 4.5 0 0 1 17.5 19z",
  economics: "M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20z M12 5.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13z M11 8h2v8h-2z",
  culture: "M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.5L12 17.3l-5.9 3.2 1.3-6.5-4.9-4.6 6.6-.8z",
  esports: "M12 2a3 3 0 1 1 0 6a3 3 0 1 1 0-6z M11 7.5h2V15h-2z M4 15h16v6H4z",
  other: "M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5z M12 7l4.3 2.5v5L12 17l-4.3-2.5v-5z",
};

/** The design's "More" chevron. */
export const MORE_ICON = "M6.5 9.5l5.5 5.5 5.5-5.5-1.4-1.4-4.1 4.1-4.1-4.1z";
