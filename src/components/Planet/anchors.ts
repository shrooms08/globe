// Hand-placed marker anchors that override a country's centre point from /globe.json
// (markerSpec: "its centroid, or a hand-placed point for archipelagos and city-states").
export const ANCHOR_OVERRIDES: Record<string, { lat: number; lng: number }> = {
  RU: { lat: 57, lng: 50 }, // European Russia, where most Russia markets are about (data centre is in Siberia)
};
