// Event titles for small spaces: "Who will be the next Prime Minister of Serbia?" -> "Next PM of Serbia". Only words that the
// outcome shown beside it (often a date) already gives are dropped.

const MONTH = "(January|February|March|April|May|June|July|August|September|October|November|December)";
const DEADLINE = new RegExp(`\\s+(?:by|before)\\s*(?:(?:the )?end of \\d{4}|\\d{4}|${MONTH}(?: \\d{1,2})?(?:,? \\d{4})?|\\.\\.\\.|…)$`, "i");
const DAY = new RegExp(` on ${MONTH} (\\d{1,2})$`, "i");

export function shortTitle(title: string): string {
  let t = title.replace(/\s*\([^)]*\)/g, "").trim().replace(/[?\s]+$/, "");
  if (/ vs\.? /i.test(t)) t = t.replace(/ - .*$/, "").replace(/^[^:]*: /, ""); // the match, without its tournament
  t = t
    .replace(DEADLINE, "")
    .replace(DAY, (_, month: string, day: string) => `, ${month.slice(0, 3)} ${day}`)
    .replace(/\s+after the (?:next |\d{4} )?(?:\w+ )?elections?$/i, "")
    .replace(/^who will (?:be|become) (?:the )?/i, "")
    .replace(/\bPrime Minister\b/gi, "PM")
    .replace(/\bGeneral Secretary of the Chinese Communist Party\b/i, "Chinese party leader")
    .replace(/^Highest temperature\b/i, "High")
    .replace(/^Lowest temperature\b/i, "Low");
  return t ? t[0].toUpperCase() + t.slice(1) : title;
}

/** "December 31, 2026" -> "Dec 31, 2026". Other outcomes keep their full name. */
export const shortOutcome = (title: string) => title.replace(new RegExp(`^${MONTH}(?= \\d)`, "i"), (m) => m.slice(0, 3));
