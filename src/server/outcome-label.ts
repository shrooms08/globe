// What an outcome is called. Sports events list many outcomes with the same title ("Over", "Draw"), told apart by
// Jupiter's market type, team and line: "Over 2.5 · total corners", "Over 0.5 · Leeds United FC · team total".

// The title (with its line) already says what these are.
const CLEAR_TYPES = /^(moneyline|spreads|totals|handicap|tennis_set_totals)$|^(both_teams|f1_)|^soccer_(anytime_goalscorer|exact_score|penalty_shootout|player_)/;

export function outcomeLabel(m: any): string {
  const type: string | null = m.sportsMarketType ?? null;
  if (!type || type === "child_moneyline") return m.title;
  // The option's own label has the true line and sign: "MAC -1.5", "O 2.5". sportsLine is the same for both sides.
  const line = /[+-]?\d+(\.\d+)?$/.exec(m.marketOptions?.[0]?.label ?? "")?.[0];
  const name = line && !m.title.includes(line) ? `${m.title} ${line}` : m.title;
  const team = m.team?.name && !m.title.includes(m.team.name) ? m.team.name : null;
  const what = CLEAR_TYPES.test(type) ? null : type.replace(/^(soccer|tennis)_/, "").replaceAll("_", " ").replace(/\b(total|spread)s\b/, "$1");
  return [name, team, what].filter(Boolean).join(" · ");
}

/** Says who wins. Tournaments have it too, with a whole field of players. */
export const isWinner = (m: any) => m.sportsMarketType === "moneyline";

/** Nothing in the data says what this one is ("child moneyline"). Others are unclear when two share a whole label. */
export const isUnclear = (m: any) => m.sportsMarketType === "child_moneyline";
