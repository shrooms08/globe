// Every colour used by the app lives here. Placeholder palette: final colours come from design.

export const theme = {
  background: {
    top: "#050b24", // vertical gradient, top of the window
    bottom: "#132a5c", // vertical gradient, bottom of the window
    star: "#dfe8ff",
  },
  sea: "#1f6fd1",
  // Land tones: greens and sandy colours. Neighbouring countries get different entries.
  land: ["#5fae4f", "#79bf55", "#4e9a47", "#9cc45c", "#d9c27e", "#c9ad6a", "#8fb45a"],
  // Polygon side walls are darkened versions of the cap colour by this factor (0..1).
  landSideDarken: 0.35,
  light: {
    ambient: "#9fb4d9",
    key: "#fff4e0",
  },
  // Hotspot pillar colour = the country's largest category by 24h volume.
  category: {
    politics: "#e2463f",
    sports: "#f29b2c",
    economics: "#f6d33c",
    finance: "#b9e04a",
    crypto: "#a061e8",
    tech: "#3fd4c4",
    culture: "#f06ab8",
    esports: "#6a7bf0",
    weather: "#e8f3ff",
    mentions: "#c9c9c9",
  } as Record<string, string>,
  categoryFallback: "#ffffff",
  label: {
    background: "rgba(8, 14, 36, 0.88)",
    border: "rgba(255, 255, 255, 0.18)",
    text: "#f4f7ff",
    muted: "#a9b6d6",
  },
} as const;

export type Theme = typeof theme;
