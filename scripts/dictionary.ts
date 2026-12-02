// Rule-based place dictionary for country tagging.
//
// Each line is "CODE: term | term | ...". CODE is ISO 3166-1 alpha-2, plus "EU" (EU institutions /
// euro area as its own bucket), "XK" (Kosovo, user-assigned) and "-" (a BLOCKER: a phrase that
// must be consumed so a shorter term inside it does not fire, e.g. "Latin America" vs "American").
//
// Matching is on whole word sequences, longest match first, case-insensitive, diacritics stripped.
// Terms in CASE_SENSITIVE are matched only with that exact casing (acronyms like "US", "Fed").

const COUNTRIES = `
AF: Afghanistan | Afghan | Kabul | Taliban
AL: Albania | Albanian | Tirana
DZ: Algeria | Algerian | Algiers
AD: Andorra
AO: Angola | Angolan | Luanda
AG: Antigua and Barbuda | Antigua
AR: Argentina | Argentine | Argentinian | Buenos Aires | Milei | Javier Milei | Boca Juniors | River Plate | Racing Club | San Lorenzo | Liga Profesional
AM: Armenia | Armenian | Yerevan | Pashinyan
AU: Australia | Australian | Aussie | Canberra | Sydney | Melbourne | Brisbane | Perth | Adelaide | New South Wales | Queensland | Victoria Australia | Albanese | Anthony Albanese | Socceroos | AFL | NRL | A-League | Big Bash | Reserve Bank of Australia | RBA | ASX
AT: Austria | Austrian | Vienna
AZ: Azerbaijan | Azerbaijani | Baku | Aliyev
BS: Bahamas | Bahamian | Nassau
BH: Bahrain | Bahraini | Manama
BD: Bangladesh | Bangladeshi | Dhaka | Yunus
BB: Barbados
BY: Belarus | Belarusian | Minsk | Lukashenko
BE: Belgium | Belgian | Brussels | Antwerp | De Wever | Jupiler Pro League | Club Brugge | Anderlecht
BZ: Belize
BJ: Benin
BT: Bhutan
BO: Bolivia | Bolivian | La Paz | Sucre
BA: Bosnia | Bosnia and Herzegovina | Bosnian | Sarajevo
BW: Botswana
BR: Brazil | Brasil | Brazilian | Brasilia | Rio de Janeiro | Sao Paulo | Lula | Lula da Silva | Bolsonaro | Brasileirao | Brasileiro | Copom | Banco Central do Brasil | Flamengo | Fluminense | Palmeiras | Corinthians | Gremio | Botafogo | Vasco da Gama | Atletico Mineiro | Cruzeiro | Bragantino | Fortaleza | Bovespa | Ibovespa | Selecao
BN: Brunei
BG: Bulgaria | Bulgarian
BF: Burkina Faso
BI: Burundi
CV: Cape Verde | Cabo Verde
KH: Cambodia | Cambodian | Phnom Penh
CM: Cameroon | Cameroonian
CA: Canada | Canadian | Ottawa | Toronto | Montreal | Vancouver | Calgary | Edmonton | Winnipeg | Quebec | Ontario | Alberta | British Columbia | Manitoba | Saskatchewan | Nova Scotia | Mark Carney | Carney | Bank of Canada | BoC | CFL | Grey Cup | Poilievre
CF: Central African Republic
TD: N'Djamena
CL: Chile | Chilean | Santiago de Chile | Kast | Colo-Colo
CN: China | Chinese | Beijing | Shanghai | Shenzhen | Guangzhou | Wuhan | Xi Jinping | Xi | CCP | People's Bank of China | PBoC | PBOC | Chinese Super League | Yuan | CSI 300
CO: Colombia | Colombian | Bogota | Medellin | Petro | Gustavo Petro
KM: Comoros
CD: Congo | DRC | Democratic Republic of the Congo | Kinshasa
CG: Republic of the Congo | Congo-Brazzaville | Brazzaville
CR: Costa Rica | Costa Rican
CI: Ivory Coast | Cote d'Ivoire | Ivorian | Abidjan
HR: Croatia | Croatian | Zagreb
CU: Cuba | Cuban | Havana
CY: Cyprus | Cypriot | Nicosia
CZ: Czech Republic | Czechia | Czech | Prague | Babis
DK: Denmark | Danish | Copenhagen | Frederiksen
DJ: Djibouti
DM: Dominica
DO: Dominican Republic | Dominican | Santo Domingo
EC: Ecuador | Ecuadorian | Quito | Guayaquil | Noboa
EG: Egypt | Egyptian | Cairo | Sisi | el-Sisi | Suez Canal
SV: El Salvador | Salvadoran | San Salvador | Bukele
GQ: Equatorial Guinea
ER: Eritrea | Eritrean
EE: Estonia | Estonian | Tallinn
SZ: Eswatini | Swaziland
ET: Ethiopia | Ethiopian | Addis Ababa | Abiy | Abiy Ahmed
FJ: Fiji
FI: Finland | Finnish | Helsinki | Stubb
FR: France | French | Paris | Marseille | Lyon | Nice | Lille | Toulouse | Bordeaux | Macron | Emmanuel Macron | Le Pen | Bardella | Ligue 1 | Coupe de France | PSG | Paris Saint-Germain | Lens | Rennes | Nantes | Strasbourg | Auxerre | Le Havre | Angers | Lorient | Metz | AS Monaco | CAC 40 | Les Bleus | Banque de France
GA: Gabon | Gabonese
GM: Gambia
GE: Tbilisi | Georgian Dream | Kobakhidze | Republic of Georgia | Georgia (country)
DE: Germany | German | Berlin | Munich | Hamburg | Frankfurt | Cologne | Koln | Dusseldorf | Stuttgart | Merz | Friedrich Merz | Bundesliga | 2. Bundesliga | DFB Pokal | DFB-Pokal | Bundesbank | DAX | Bayern | Bayern Munich | Dortmund | Borussia Dortmund | Leipzig | RB Leipzig | Leverkusen | Bayer Leverkusen | Freiburg | Hoffenheim | Wolfsburg | Mainz | Gladbach | Monchengladbach | Union Berlin | Werder Bremen | Bremen | Augsburg | Heidenheim | St. Pauli | Hamburger SV | AfD | Bavaria | Bavarian | North Rhine-Westphalia | Lower Saxony | Saxony | Saxony-Anhalt | Thuringia | Brandenburg | Schleswig-Holstein | Saarland | Hesse | Baden-Wurttemberg | Rhineland-Palatinate | Mecklenburg-Vorpommern | Minister-President
GH: Ghana | Ghanaian | Accra
GR: Greece | Greek | Athens | Mitsotakis
GD: Grenada
GT: Guatemala | Guatemalan
GN: Guinea | Conakry
GW: Guinea-Bissau
GY: Guyana | Guyanese
HT: Haiti | Haitian | Port-au-Prince
HN: Honduras | Honduran | Tegucigalpa
HU: Hungary | Hungarian | Budapest | Orban | Viktor Orban | Magyar | Peter Magyar
IS: Iceland | Icelandic | Reykjavik
IN: India | Indian | New Delhi | Delhi | Mumbai | Bangalore | Bengaluru | Chennai | Kolkata | Modi | Narendra Modi | Reserve Bank of India | RBI | IPL | Indian Premier League | Sensex | Nifty | Rupee
ID: Indonesia | Indonesian | Jakarta | Prabowo
IR: Iran | Iranian | Tehran | Khamenei | Pezeshkian | Strait of Hormuz | Hormuz
IQ: Iraq | Iraqi | Baghdad
IE: Ireland | Irish | Dublin | Republic of Ireland
IL: Israel | Israeli | Jerusalem | Tel Aviv | Netanyahu | Knesset | IDF
IT: Italy | Italian | Rome | Milan | Naples | Turin | Florence | Venice | Meloni | Giorgia Meloni | Serie A | Coppa Italia | Juventus | Inter Milan | AC Milan | Napoli | AS Roma | Roma | Lazio | Atalanta | Fiorentina | Bologna | Torino | Genoa | Udinese | Sassuolo | Cagliari | Lecce | Parma | Cremonese | Como | Verona | Hellas Verona | Pisa | Catanzaro | Azzurri | FTSE MIB | Palermo | Sicily | Sardinia | Lombardy | Tuscany | Veneto | Campania | Piedmont | Lazio region | Apulia | Calabria | Liguria
JM: Jamaica | Jamaican | Kingston Jamaica
JP: Japan | Japanese | Tokyo | Osaka | Kyoto | Takaichi | Sanae Takaichi | Bank of Japan | BoJ | BOJ | Nikkei | NPB | J1 League | J.League | Urawa | Kashima | Nagoya | Yokohama | Yen
JO: Jordanian | Amman | Kingdom of Jordan | Hashemite Kingdom of Jordan
KZ: Kazakhstan | Kazakh | Astana | Almaty | Tokayev
KE: Kenya | Kenyan | Nairobi | Ruto
KI: Kiribati
KP: North Korea | North Korean | Pyongyang | Kim Jong Un | Kim Jong-un | DPRK
KR: South Korea | South Korean | Korea | Korean | Seoul | Busan | Lee Jae-myung | Lee Jae Myung | Bank of Korea | KOSPI | KBO | K League
XK: Kosovo
KW: Kuwait | Kuwaiti
KG: Kyrgyzstan
LA: Laos | Lao
LV: Latvia | Latvian | Riga
LB: Lebanon | Lebanese | Beirut | Hezbollah
LS: Lesotho
LR: Liberia | Liberian
LY: Libya | Libyan | Tripoli
LI: Liechtenstein
LT: Lithuania | Lithuanian | Vilnius
LU: Luxembourg
MG: Madagascar
MW: Malawi
MY: Malaysia | Malaysian | Kuala Lumpur | Anwar Ibrahim
MV: Maldives
ML: Mali | Malian | Bamako
MT: Malta | Maltese
MH: Marshall Islands
MR: Mauritania
MU: Mauritius
MX: Mexico | Mexican | Mexico City | Guadalajara | Monterrey | Tijuana | Cancun | Sheinbaum | Claudia Sheinbaum | Banxico | Bank of Mexico | Liga MX | Cruz Azul | Chivas | Tigres | Pumas | Toluca | Pachuca | Santos Laguna | Necaxa | Mazatlan | Puebla | Peso
FM: Micronesia
MD: Moldova | Moldovan | Chisinau
MC: Monaco
MN: Mongolia | Mongolian | Ulaanbaatar
ME: Montenegro
MA: Morocco | Moroccan | Rabat | Casablanca
MZ: Mozambique
MM: Myanmar | Burma | Burmese | Yangon | Naypyidaw
NA: Namibia | Namibian
NR: Nauru
NP: Nepal | Nepali | Nepalese | Kathmandu
NL: Netherlands | Dutch | Holland | Amsterdam | Rotterdam | The Hague | Eredivisie | Ajax | PSV | Feyenoord | Jetten | Rob Jetten
NZ: New Zealand | Kiwis | Auckland | Wellington | Luxon | RBNZ | All Blacks
NI: Nicaragua | Nicaraguan | Managua | Daniel Ortega
NE: Niger | Niamey
NG: Nigeria | Nigerian | Lagos | Abuja | Tinubu
MK: North Macedonia | Macedonia | Macedonian | Skopje
NO: Norway | Norwegian | Oslo | Norges Bank | Eliteserien
OM: Oman | Omani | Muscat
PK: Pakistan | Pakistani | Islamabad | Karachi | Lahore | Shehbaz Sharif | Imran Khan
PW: Palau
PS: Palestine | Palestinian | Gaza | West Bank | Hamas | Ramallah
PA: Panama | Panamanian | Panama Canal | Mulino
PG: Papua New Guinea
PY: Paraguay | Paraguayan | Asuncion
PE: Peru | Peruvian | Lima
PH: Philippines | Filipino | Philippine | Manila | Marcos Jr | Bongbong Marcos
PL: Poland | Polish | Warsaw | Krakow | Tusk | Donald Tusk | Nawrocki | Ekstraklasa
PT: Portugal | Portuguese | Lisbon | Porto | Benfica | Sporting CP | Sporting Lisbon | Primeira Liga | Liga Portugal
QA: Qatar | Qatari | Doha
RO: Romania | Romanian | Bucharest
RU: Russia | Russian | Moscow | St. Petersburg Russia | Kremlin | Putin | Vladimir Putin | Ruble | Rouble
RW: Rwanda | Rwandan | Kigali | Kagame
KN: Saint Kitts and Nevis
LC: Saint Lucia
VC: Saint Vincent and the Grenadines
WS: Samoa
SM: San Marino
ST: Sao Tome and Principe
SA: Saudi Arabia | Saudi | Riyadh | Jeddah | Mohammed bin Salman | MBS | Saudi Pro League | Al Hilal | Al Nassr | Al Ittihad
SN: Senegal | Senegalese | Dakar
RS: Serbia | Serbian | Belgrade | Vucic
SC: Seychelles
SL: Sierra Leone
SG: Singapore | Singaporean
SK: Slovakia | Slovak | Bratislava | Fico
SI: Slovenia | Slovenian | Ljubljana
SB: Solomon Islands
SO: Somalia | Somali | Mogadishu
ZA: South Africa | South African | Johannesburg | Cape Town | Pretoria | Ramaphosa | SARB
SS: South Sudan
ES: Spain | Spanish | Madrid | Barcelona | Seville | Sevilla | Valencia | Bilbao | Malaga | Pedro Sanchez | La Liga | LaLiga | Copa del Rey | Real Madrid | Atletico Madrid | Atletico de Madrid | Real Betis | Betis | Villarreal | Athletic Bilbao | Athletic Club | Real Sociedad | Celta Vigo | Celta | Osasuna | Getafe | Espanyol | Alaves | Mallorca | Girona | Rayo Vallecano | Levante | Elche | Real Oviedo | IBEX 35 | Catalonia | Catalan | Andalusia | Valencian | Navarre | Canary Islands | Galicia | Basque | Basque Country | Castile and Leon | Castilla-La Mancha | Aragon | Asturias | Murcia | Extremadura | Cantabria | Valladolid | Zaragoza | PSOE | Vox
LK: Sri Lanka | Sri Lankan | Colombo | Dissanayake
SD: Sudan | Sudanese | Khartoum
SR: Suriname
SE: Sweden | Swedish | Stockholm | Riksbank | Kristersson | Allsvenskan
CH: Switzerland | Swiss | Zurich | Geneva | Bern | Swiss National Bank | SNB
SY: Syria | Syrian | Damascus | al-Sharaa
TW: Taiwan | Taiwanese | Taipei | Lai Ching-te | Lai Ching te
TJ: Tajikistan
TZ: Tanzania | Tanzanian | Dodoma | Dar es Salaam
TH: Thailand | Thai | Bangkok | Anutin
TL: Timor-Leste | East Timor
TG: Togo
TO: Tonga
TT: Trinidad and Tobago | Trinidad
TN: Tunisia | Tunisian | Tunis
TR: Turkey | Turkiye | Turkish | Istanbul | Ankara | Erdogan | Super Lig | Galatasaray | Fenerbahce | Besiktas | Lira
TM: Turkmenistan
TV: Tuvalu
UG: Uganda | Ugandan | Kampala | Museveni
UA: Ukraine | Ukrainian | Kyiv | Kiev | Kharkiv | Odesa | Zelensky | Zelenskyy | Volodymyr Zelensky | Donbas | Crimea
AE: United Arab Emirates | UAE | Emirati | Dubai | Abu Dhabi
GB: United Kingdom | UK | U.K. | Britain | Great Britain | British | England | English Premier League | Scotland | Scottish | Wales | Welsh | Northern Ireland | London | Manchester | Liverpool | Birmingham UK | Leeds | Leeds United | Newcastle | Edinburgh | Glasgow | Starmer | Keir Starmer | Bank of England | BoE | BOE | Premier League | EPL | EFL | EFL Championship | FA Cup | Carabao Cup | Scottish Premiership | FTSE | FTSE 100 | Arsenal | Chelsea | Tottenham | Everton | Fulham | Brentford | Wolves | Aston Villa | Crystal Palace | West Ham | Bournemouth | Brighton | Nottingham Forest | Sunderland | Burnley | Celtic | Peterborough | Oxford United | Three Lions | Reform UK | Farage | Burnham | Andy Burnham | Downing Street | Westminster | Sterling | Wimbledon
UY: Uruguay | Uruguayan | Montevideo
UZ: Uzbekistan | Uzbek | Tashkent | Mirziyoyev
VU: Vanuatu
VA: Vatican | Holy See | Pope | Pope Leo | Papal | Conclave
VE: Venezuela | Venezuelan | Caracas | Maduro | Nicolas Maduro | Delcy Rodriguez | Maria Corina Machado
VN: Vietnam | Vietnamese | Hanoi | Ho Chi Minh City | To Lam | V.League | Ninh Binh
YE: Yemen | Yemeni | Sanaa | Houthi | Houthis
ZM: Zambia | Zambian | Lusaka
ZW: Zimbabwe | Zimbabwean | Harare
HK: Hong Kong | Hang Seng
MO: Macau | Macao
GL: Greenland | Greenlandic | Nuuk
PR: Puerto Rico | Puerto Rican
EU: EU | European Union | Eurozone | Euro Area | Euro zone | ECB | European Central Bank | European Commission | European Parliament | European Council | von der Leyen | Lagarde | Christine Lagarde | Euro Stoxx | Euro Stoxx 50
`;

// United States: country, demonym, institutions, people, leagues, states, major cities.
const US = `
US: United States | United States of America | USA | U.S. | U.S.A. | US | America's | American | Americans | Washington | Washington DC | Washington D.C. | DC | D.C.
US: Fed | Federal Reserve | FOMC | Fed funds | Federal funds | Powell | Jerome Powell | Warsh | Kevin Warsh | BLS | Bureau of Labor Statistics | Nonfarm payrolls | Jobless claims | Treasury yield | U.S. Treasury | S&P 500 | S&P | Nasdaq | Nasdaq 100 | Dow | Dow Jones | Russell 2000 | NYSE | AAA gas
US: Trump | Donald Trump | Vance | JD Vance | J.D. Vance | Rubio | Marco Rubio | Hegseth | Bessent | Newsom | Mamdani | Ocasio-Cortez | AOC | Schumer | Thune | Jeffries | Mike Johnson | Biden | Kamala Harris | Ossoff
US: Congress | Senate | House of Representatives | Supreme Court | SCOTUS | White House | Pentagon | Democrats | Democrat | Democratic Party | Democratic | Republicans | Republican | Republican Party | GOP | Midterms | Midterm | Electoral College | Medicaid | Medicare | IRS | FDA | FBI | CIA | DOJ | DOGE | ICE | FEMA | NASA | Super Bowl | World Series | Stanley Cup | March Madness | Billboard Hot 100
US: NBA | WNBA | NFL | NHL | MLB | MLS | NCAA | NCAAF | NCAAB | NASCAR | College Basketball | College Football | USMNT | USWNT | Big Ten | SEC | ACC | Big 12
US: Alabama | Alaska | Arizona | Arkansas | California | Colorado | Connecticut | Delaware | Florida | Georgia | Hawaii | Idaho | Illinois | Indiana | Iowa | Kansas | Kentucky | Louisiana | Maine | Maryland | Massachusetts | Michigan | Minnesota | Mississippi | Missouri | Montana | Nebraska | Nevada | New Hampshire | New Jersey | New Mexico | New York | North Carolina | North Dakota | Ohio | Oklahoma | Oregon | Pennsylvania | Rhode Island | South Carolina | South Dakota | Tennessee | Texas | Utah | Vermont | Virginia | West Virginia | Wisconsin | Wyoming | District of Columbia | New England | Ole Miss
US: New York City | NYC | Los Angeles | LA Lakers | Chicago | Houston | Phoenix | Philadelphia | San Antonio | San Diego | Dallas | San Jose | Austin | Jacksonville | Fort Worth | Columbus | Charlotte | Indianapolis | San Francisco | Seattle | Denver | Boston | El Paso | Nashville | Detroit | Oklahoma City | Portland | Las Vegas | Memphis | Louisville | Baltimore | Milwaukee | Albuquerque | Tucson | Fresno | Sacramento | Kansas City | Atlanta | Miami | Raleigh | Omaha | Minneapolis | Tulsa | Cleveland | Tampa | Tampa Bay | New Orleans | Pittsburgh | Cincinnati | St. Louis | St Louis | Saint Louis | Orlando | Buffalo | Salt Lake City | Green Bay | Anaheim | Brooklyn | Golden State | Honolulu | Anchorage | Boise | Silicon Valley | Wall Street | Little Rock | Hollywood | Indian Wells
`;

// Phrases consumed so that a shorter contained term does not fire.
const BLOCKERS = `
-: Israel Adesanya | Mark Pope | Machado Garry | South America | Latin America | Latin American | North America | North American | Central America | Central American | South American | Pan American | Pan-American | Native American | Bank of America | Captain America | America's Cup | Michael Jordan | Paris Hilton | Georgia O'Keeffe | Indian Ocean | English Channel | Liverpool M | Liverpool Montevideo | American Idol | Dow Chemical | Washington Post | New York Times | Wall Street Journal
`;

export const CASE_SENSITIVE = new Set([
  "US", "U.S.", "USA", "U.S.A.", "UK", "U.K.", "EU", "DC", "D.C.", "Fed", "FOMC", "BLS", "ECB", "BoE", "BOE", "BoJ", "BOJ",
  "BoC", "PBoC", "PBOC", "RBA", "RBI", "RBNZ", "SNB", "SARB", "NBA", "WNBA", "NFL", "NHL", "MLB", "MLS", "NCAA", "NCAAF",
  "NCAAB", "GOP", "SCOTUS", "UAE", "DRC", "DPRK", "IPL", "EPL", "EFL", "AFL", "NRL", "CFL", "KBO", "NPB", "NYC", "IRS",
  "FDA", "FBI", "CIA", "DOJ", "DOGE", "ICE", "FEMA", "NASA", "SEC", "ACC", "MBS", "PSG", "PSV", "AOC", "IDF", "CCP",
  "AfD", "Xi", "DAX", "ASX", "Dow", "Lao", "Kast", "Petro", "Lens", "Nice", "Como", "Metz", "Celta", "Roma",
  "Lima", "Peso", "Yen", "Yuan", "Rupee", "Lira", "Ruble", "Rouble", "Sterling", "Georgia",
  "Wolves", "Celtic", "Dow Jones", "Magyar", "Lula", "Togo", "Mali", "Niger", "Guinea", "Oman",
  "Democratic", "Republican", "Senate", "Congress", "Pope", "Hamas", "Sucre", "Fico", "Tusk", "Bern", "Porto",
]);

// Tags (from the series) that imply the US even though they contain no place name.
export const US_TAGS = new Set([
  "US Elections", "State legislatures", "Congress", "Senate", "House", "House races", "Senate races",
  "Senate nominees", "Governor", "Governor nominees", "Trump", "Trump administration", "SCOTUS & courts",
  "Supreme Court & judges", "Fed", "Federal Reserve", "Democratic primaries", "Republican primaries",
  "President by state", "Presidential winner", "Cabinet & staff", "Executive actions", "Impeachment",
  "Statewide offices", "Other US Elections", "State laws", "Leadership & committees", "Nomination race",
  "Health & social bills", "Taxes & spending", "Immigration", "Midterms", "House Combos", "Senate Combos",
]);

export type Entry = { code: string | null; term: string };

export function buildDictionary(): Entry[] {
  const out: Entry[] = [];
  for (const block of [COUNTRIES, US, BLOCKERS]) {
    for (const line of block.split("\n")) {
      const m = line.match(/^\s*([A-Z]{2}|-):\s*(.+)$/);
      if (!m) continue;
      const code = m[1] === "-" ? null : m[1];
      for (const term of m[2].split("|").map((t) => t.trim()).filter(Boolean)) out.push({ code, term });
    }
  }
  return out;
}
