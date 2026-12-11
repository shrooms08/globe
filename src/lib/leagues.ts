// Sports and esports leagues, keyed by Jupiter's subcategory code (kept on each event as `league`). A league with no
// name here gets no chip, no pill and no label: its code alone means little to a reader.
import type { GlobeCountry, GlobeFile } from "./globe-data";

export const LEAGUE_NAME: Record<string, string> = {
  // North America
  nba: "NBA", wnba: "WNBA", nfl: "NFL", nhl: "NHL", mlb: "MLB", mls: "MLS", ahl: "AHL",
  cbb: "College basketball", cwbb: "Women's college basketball", cfb: "College football",
  mex: "Liga MX", ufc: "UFC",
  // England, Scotland, Northern Ireland
  epl: "Premier League", elc: "Championship", el1: "League One", el2: "League Two", enl: "National League",
  nln: "National League North", nls: "National League South", efa: "FA Cup", scop: "Scottish Premiership",
  nirl1: "NIFL Premiership", ruprem: "Premiership Rugby",
  // Europe
  lal: "La Liga", es2: "Segunda División", cdr: "Copa del Rey", bkligend: "Liga ACB",
  sea: "Serie A", itsb: "Serie B", serc: "Serie C", itc: "Coppa Italia",
  bun: "Bundesliga", bl2: "2. Bundesliga", bl3: "3. Liga", dfb: "DFB-Pokal", dehl: "DEL", bkbbl: "BBL",
  fl1: "Ligue 1", fr2: "Ligue 2", rutopft: "Top 14",
  ere: "Eredivisie", ned2: "Eerste Divisie", nlc: "KNVB Cup",
  por: "Primeira Liga", pt2: "Liga Portugal 2",
  sui: "Swiss Super League", snhl: "Swiss National League", aut: "Austrian Bundesliga", bel1: "Belgian Pro League",
  den: "Danish Superliga", nor: "Eliteserien", swe: "Allsvenskan", shl: "SHL", liiga: "Liiga",
  pol: "Ekstraklasa", bkplk: "PLK", cze1: "Czech First League", cehl: "Czech Extraliga", hun: "Hungarian NB I",
  hr1: "HNL", bul: "Bulgarian First League", tur: "Süper Lig", tur2: "TFF 1. Lig", gre1: "Greek Super League",
  ukr1: "Ukrainian Premier League", rus: "Russian Premier League", khl: "KHL", isr: "Israeli Premier League",
  euroleague: "EuroLeague",
  ucl: "Champions League", uel: "Europa League", ucol: "Conference League", unl: "Nations League",
  wwcquefa: "Women's World Cup qualifying",
  // South America
  bra: "Brasileirão", brco: "Copa do Brasil", bknbb: "NBB", arg: "Liga Profesional", argpn: "Primera Nacional",
  argcopa: "Copa Argentina", col1: "Colombian Primera A", chi1: "Chilean Primera", chl2: "Chilean Primera B",
  bol1: "Bolivian Primera", ecu1: "LigaPro Ecuador", per1: "Liga 1 Peru", lib: "Copa Libertadores",
  // Asia, Africa, Middle East, Oceania
  spl: "Saudi Pro League", uae1: "UAE Pro League", qat1: "Qatar Stars League", jap: "J1 League", ja2: "J2 League",
  bkjpn: "B.League", kor: "K League 1", kor2: "K League 2", bkkbl: "KBL", bkcba: "CBA", isp: "Indian Super League",
  acl2: "AFC Champions League Two", acle: "AFC Champions League Elite", aus: "A-League", bknbl: "NBL Australia",
  cricshield: "Sheffield Shield", cricwbbl: "Women's Big Bash", cricilt20: "ILT20", crint: "International cricket",
  // Across many countries
  atp: "ATP", wta: "WTA", "atp-doubles": "ATP doubles", "wta-doubles": "WTA doubles", itf: "ITF", tennis: "Tennis",
  f1: "Formula 1", pga: "PGA Tour", dpwt: "DP World Tour", boxing: "Boxing", zuffa: "Boxing", chess: "Chess",
  // Esports
  cs2: "Counter-Strike", val: "Valorant", lol: "League of Legends", dota2: "Dota 2", ow: "Overwatch", codmw: "Call of Duty",
};

export const leagueName = (code: string | null | undefined): string | null => (code && Object.hasOwn(LEAGUE_NAME, code) ? LEAGUE_NAME[code] : null);

export type League = { code: string; name: string; events: number; volume24hUsd: number };

/** Sports leagues with a name, the busiest first. */
export function leaguesIn(byLeague: GlobeFile["totals"]["byLeague"] | GlobeCountry["byLeague"]): League[] {
  return Object.entries(byLeague ?? {})
    .flatMap(([code, v]) => (leagueName(code) ? [{ code, name: leagueName(code)!, ...v }] : []))
    .sort((a, b) => b.volume24hUsd - a.volume24hUsd || a.code.localeCompare(b.code));
}

/** Countries with events in a league. */
export const countriesIn = (data: GlobeFile, league: string) => data.countries.filter((c) => (c.byLeague?.[league]?.events ?? 0) > 0).map((c) => c.code);

/** A league code from an address, if the data knows it; anything else is ignored. */
export const knownLeague = (data: GlobeFile, value: string | null) =>
  value && /^[a-z0-9-]{1,24}$/.test(value) && leagueName(value) && (data.totals.byLeague?.[value]?.events ?? 0) > 0 ? value : null;
