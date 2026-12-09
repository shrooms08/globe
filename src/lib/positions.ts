// What /api/positions/[address] answers: the open positions as before, plus where each one is on the map and how it ended.
import type { Position } from "./trade.ts";

/** open: still trading. won and lost: the market has a result. closed: shut with no result we can read. */
export type PositionStatus = "open" | "won" | "lost" | "closed";

export type WorldPosition = Position & {
  eventId: string | null;
  /** Country codes, as in the globe data. Empty when the event can't be placed. */
  countries: string[];
  costUsd: number | null;
  /** Jupiter's own figure when it sends one, otherwise worked out here. Null when it can't be known. */
  pnlUsd: number | null;
  openedAt: string | null;
  status: PositionStatus;
  claimable: boolean;
  payoutUsd: number | null;
};

export type PositionsReply = {
  positions: WorldPosition[];
  totals: { count: number; totalValueUsd: number; totalPnlUsd: number; countryCount: number };
  /** Jupiter has more than the first 100. */
  truncated: boolean;
  /** When the server read them from Jupiter (it keeps them for a minute). */
  readAt: string;
};
