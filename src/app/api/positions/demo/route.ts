// GET /api/positions/demo: six made-up positions, for building the page without a wallet. ?state=empty: none, ?state=fail:
// an error. Development only: 404 in production. They go through the same shaping as real ones; only their countries are given here.
import { NO_STORE } from "@/server/order-request";
import { shapePositions } from "@/server/positions";

export const dynamic = "force-dynamic";

const usd = (n: number) => String(Math.round(n * 1e6));
const day = (n: number) => Math.round(Date.now() / 1000) - n * 86_400;
// In Jupiter's shape. Values are micro USD, as Jupiter sends them.
const position = (n: number, o: { event: string; outcome: string; yes: boolean; shares: number; avg: number; now: number | null; market: "open" | "closed"; result?: "yes" | "no"; claimable?: boolean; days: number }) => ({
  pubkey: `DemoPosition${n}`, marketId: `DEMO-M${n}`, eventId: `DEMO-E${n}`, isYes: o.yes, contractsDecimal: String(o.shares),
  avgPriceUsd: usd(o.avg), totalCostUsd: usd(o.shares * o.avg), valueUsd: o.now === null ? null : usd(o.shares * o.now), pnlUsd: null,
  payoutUsd: usd(o.shares), claimable: !!o.claimable, claimed: false, openedAt: day(o.days),
  eventMetadata: { eventId: `DEMO-E${n}`, title: o.event }, marketMetadata: { eventId: `DEMO-E${n}`, title: o.outcome, status: o.market, result: o.result ?? null },
});
const DEMO = [
  position(1, { event: "Next French Presidential Election", outcome: "Marine Le Pen", yes: true, shares: 52.08, avg: 0.48, now: 0.53, market: "open", days: 6 }),
  position(2, { event: "Highest temperature in Paris on December 12?", outcome: "7°C", yes: false, shares: 12.5, avg: 0.4, now: 0.33, market: "open", days: 1 }),
  position(3, { event: "Netanyahu out by end of 2026?", outcome: "Yes", yes: true, shares: 25, avg: 0.2, now: 0.12, market: "open", days: 14 }),
  position(4, { event: "Fed decision in December?", outcome: "25 bps decrease", yes: true, shares: 10.42, avg: 0.96, now: null, market: "closed", result: "yes", claimable: true, days: 9 }),
  position(5, { event: "Brasileirão Série A champion 2026", outcome: "Flamengo", yes: true, shares: 20, avg: 0.35, now: null, market: "closed", result: "no", days: 30 }),
  position(6, { event: "Bitcoin above $150K on December 31?", outcome: "Yes", yes: false, shares: 8, avg: 0.75, now: 0.81, market: "open", days: 3 }),
];
const COUNTRIES = new Map([["DEMO-E1", ["FR"]], ["DEMO-E2", ["FR"]], ["DEMO-E3", ["IL"]], ["DEMO-E4", ["US"]], ["DEMO-E5", ["BR"]], ["DEMO-E6", []]]);

export async function GET(request: Request) {
  if (process.env.NODE_ENV === "production") return Response.json({ error: "Not found" }, { status: 404 });
  const state = new URL(request.url).searchParams.get("state");
  if (state === "fail") return Response.json({ error: "Positions unavailable" }, { status: 503, headers: NO_STORE });
  return Response.json(await shapePositions(state === "empty" ? [] : DEMO, false, COUNTRIES), { headers: NO_STORE });
}
