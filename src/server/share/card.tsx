// The words on share images (design "Share · Home" and "Share · Country"), drawn over the planet.

import type { CSSProperties, ReactNode } from "react";
import { formatCompactUsd, formatCount, type GlobeCountry, type GlobeFile } from "@/lib/globe-data";
import { topMarket } from "@/lib/share";
import { theme } from "@/theme";
import { HEIGHT, WIDTH } from "./planet";
import { fit, readable } from "./text";

const s = theme.surface;
const t = theme.text;
const edge = (px: number) => `0 ${px}px 0 ${s.navyButtonEdge}`;
const Box = ({ style, children }: { style?: CSSProperties; children?: ReactNode }) => <div style={{ display: "flex", ...style }}>{children}</div>;
const Display = ({ size, weight = 800, style, children }: { size: number; weight?: 700 | 800; style?: CSSProperties; children: ReactNode }) => (
  <Box style={{ fontFamily: "Gabarito", fontWeight: weight, fontSize: size, lineHeight: 1, ...style }}>{children}</Box>
);
const Canvas = ({ children }: { children: ReactNode }) => (
  <Box style={{ position: "relative", width: WIDTH, height: HEIGHT, fontFamily: "Figtree", fontWeight: 600, color: t.onDark }}>{children}</Box>
);

function Lockup({ symbol, size }: { symbol: string; size: "big" | "small" }) {
  const big = size === "big";
  return (
    <Box style={{ alignItems: "center", gap: big ? 20 : 12 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={symbol} width={big ? 104 : 52} height={big ? 104 : 52} alt="" />
      <Box style={{ flexDirection: "column", gap: big ? 8 : 4 }}>
        <Display size={big ? 96 : 40} style={{ lineHeight: 0.95, letterSpacing: "-0.025em" }}>Globe</Display>
        <Display size={big ? 36 : 17} weight={700} style={{ color: t.tagline, textShadow: edge(big ? 4 : 2) }}>Trade the world</Display>
      </Box>
    </Box>
  );
}

export function HomeCard({ data, symbol }: { data: GlobeFile | null; symbol: string }) {
  return (
    <Canvas>
      <Box style={{ position: "absolute", left: 72, top: 0, bottom: 0, flexDirection: "column", justifyContent: "center", gap: 26 }}>
        <Lockup symbol={symbol} size="big" />
        <Box style={{ width: 405, fontSize: 26, lineHeight: 1.35, color: t.hint }}>Spin the planet, tap a country, trade its live prediction markets.</Box>
        {data && (
          <Box style={{ alignSelf: "flex-start", alignItems: "center", gap: 14, height: 56, padding: "0 24px", borderRadius: 28, background: s.chip, border: `2px solid ${s.chipBorder}`, fontWeight: 700, fontSize: 22 }}>
            <Box style={{ width: 22, height: 22, borderRadius: 11, background: s.liveRing, alignItems: "center", justifyContent: "center" }}><Box style={{ width: 12, height: 12, borderRadius: 6, background: s.live }} /></Box>
            {formatCount(data.totals.activeEvents)} live events
            <Box style={{ width: 5, height: 5, borderRadius: 3, background: s.counterSeparator }} />
            {formatCount(data.totals.countries)} countries
          </Box>
        )}
      </Box>
    </Canvas>
  );
}

export function CountryCard({ country, symbol }: { country: GlobeCountry; symbol: string }) {
  const name = fit(readable(country.name), 590, 142, 0.92, [120, 108, 96, 84, 72, 62, 52, 46]);
  const top = topMarket(country);
  const title = top && fit(readable(top.event), 360, 102, 1.12, [30, 27, 24, 21]);
  const leader = top?.outcome ? fit(readable(top.outcome), 360, 26, 1.2, [20, 18]) : null;
  return (
    <Canvas>
      {/* Keeps the words readable over any land. */}
      <Box style={{ position: "absolute", left: 0, top: 0, width: 800, height: HEIGHT, backgroundImage: `linear-gradient(90deg, ${theme.background.deepSpace}d0 0%, ${theme.background.deepSpace}90 50%, ${theme.background.deepSpace}00 100%)` }} />
      <Box style={{ position: "absolute", left: 64, top: 48 }}><Lockup symbol={symbol} size="small" /></Box>
      <Box style={{ position: "absolute", left: 64, top: 150, width: 640, flexDirection: "column", gap: 12 }}>
        <Display size={name.size} style={{ width: 640, lineHeight: 0.92, letterSpacing: "-0.03em", textShadow: edge(4) }}>{name.text}</Display>
        <Display size={30} weight={700} style={{ color: t.tagline, textShadow: edge(3) }}>
          {`${formatCount(country.activeEvents)} live event${country.activeEvents === 1 ? "" : "s"} · ${formatCompactUsd(country.volume24hUsd)} in 24h`}
        </Display>
      </Box>
      {top && title && (
        <Box style={{ position: "absolute", left: 64, bottom: 50, width: 560, alignItems: "center", justifyContent: "space-between", gap: 20, padding: "20px 24px", borderRadius: 26, background: s.panel, color: t.ink, boxShadow: edge(6) }}>
          <Box style={{ width: 370, flexDirection: "column", gap: 6 }}>
            <Box style={{ fontWeight: 700, fontSize: 15, letterSpacing: "0.05em", color: t.inkQuiet }}>TOP MARKET</Box>
            <Display size={title.size} style={{ width: 370, lineHeight: 1.12 }}>{title.text}</Display>
            {leader && <Box style={{ width: 370, fontSize: leader.size, fontWeight: 700 }}>{leader.text}</Box>}
            <Box style={{ fontSize: 18, color: t.inkQuiet }}>{`${formatCompactUsd(top.volume24hUsd)} traded in 24h`}</Box>
          </Box>
          <Box style={{ flexDirection: "column", alignItems: "center", gap: 4, padding: "12px 16px", borderRadius: 18, background: t.yesPill, color: t.yes }}>
            <Box style={{ fontWeight: 700, fontSize: 14, letterSpacing: "0.05em" }}>YES</Box>
            <Display size={40}>{top.price}</Display>
          </Box>
        </Box>
      )}
    </Canvas>
  );
}
