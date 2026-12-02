// Hover label, as screen "04a" (State · hotspot hover): country name with category swatch,
// category and live events, 24h volume. Under a category filter it shows that category's numbers.
// Fonts come from next/font CSS variables set in the layout.
import { theme } from "@/theme";
import { CATEGORY_NAME, formatVolume } from "@/lib/globe-data";
import type { MarkerView } from "./markers";

const GABARITO = "var(--font-gabarito), sans-serif";
const FIGTREE = "var(--font-figtree), sans-serif";

export default function HoverLabel({ name, view }: { name: string; view: MarkerView }) {
  const quiet = theme.text.inkQuiet;
  return (
    <div
      style={{
        position: "relative",
        background: theme.surface.panel,
        color: theme.text.ink,
        borderRadius: 16,
        padding: "12px 16px 12px 14px",
        boxShadow: `0 4px 0 ${theme.surface.panelShadow}`,
        fontFamily: FIGTREE,
        minWidth: 190,
        maxWidth: 270,
        whiteSpace: "normal",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ width: 12, height: 12, borderRadius: 4, background: theme.category[view.category], flex: "none" }} />
        <span style={{ font: `800 18px/1.1 ${GABARITO}` }}>{name}</span>
      </div>
      <div style={{ marginTop: 4, font: `600 13px ${FIGTREE}`, color: quiet }}>
        {CATEGORY_NAME[view.category]} · {view.events} live event{view.events === 1 ? "" : "s"}
      </div>
      <div style={{ marginTop: 8, display: "flex", alignItems: "baseline", gap: 6 }}>
        <span style={{ font: `800 22px/1 ${GABARITO}` }}>{formatVolume(view.volume24hUsd)}</span>
        <span style={{ font: `600 12px ${FIGTREE}`, color: quiet }}>traded in 24h</span>
      </div>
      <div
        style={{
          position: "absolute",
          left: "50%",
          bottom: -7,
          width: 14,
          height: 14,
          background: theme.surface.panel,
          transform: "translateX(-50%) rotate(45deg)",
          borderRadius: 3,
        }}
      />
    </div>
  );
}
