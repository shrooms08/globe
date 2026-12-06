# Globe

**Prediction markets, sorted by country.**

Pick a country, see what the world is betting on there, and trade it from $5 in one tap.

Live: https://globe-production-92cabcf3.up.railway.app

Demo video: TODO add video link

Built for the Solana Perps and Prediction Markets hackathon.

## The problem

Prediction markets are one endless feed, ranked by volume. US politics and crypto sit on top, and the rest of the world is buried. You only find what you already know to search for.

## What Globe does

- **Every market is organised by country.** Pick a country and see what the world thinks will happen there.
- **Opens on your own country.** Globe shows the markets about where you are first.
- **Plain-English prices.** "48¢ means the market sees about a 48% chance. Each share pays $1 if you are right."
- **One approval to trade.** Buy YES or NO from $5 with a single signature in your own wallet. Globe never holds your funds.
- **What moved.** A strip shows which countries' odds have shifted in the last 24 hours, so there is a reason to come back.
- **Filter by topic.** Politics, sports, economics, weather, culture and esports.
- **Shareable country links.** Every country has its own link and share card.

More than 1,600 live events in more than 90 countries.

## Why it matters

1. **Most of the world is invisible on prediction markets.** Events outside the top few topics are live and tradable, but nobody sees them. Sorting by country puts them one tap away.
2. **Discovery is broken.** Search and trending lists only work if you already know what you are looking for. A country is a starting point anyone understands.
3. **People care about places.** Where you live, where you are from, where the news is happening. No other prediction market lets you start there.

## How a trade works

1. You pick an outcome and an amount ($5 to $100).
2. Globe's server asks Jupiter's Prediction API to build the order.
3. Your wallet shows one transaction. You approve it once.
4. Globe's server checks that the signed transaction is the one it built and hands it to Jupiter, which sends it to Solana and fills the order.
5. Globe shows the result: Filled, Partly filled, Not filled, or Not confirmed yet. Your position appears under your wallet.

## Why Solana

- **One signature, a few seconds.** Fast, cheap settlement is what makes a $5 trade worth placing.
- **Your own wallet.** Trades settle from the user's Solana wallet in USDC or JupUSD. No deposit into Globe, no account.
- **No bridging.** Polymarket's markets become tradable from a Solana wallet through Jupiter.

## What is on-chain

- Every order is a real Solana mainnet transaction signed by the user.
- Orders are filled and settled on Solana through Jupiter's prediction market. Positions are tracked by Jupiter and shown in Globe under your wallet.
- Globe does not have its own on-chain program. It is the consumer layer: discovery, explanation and a one-approval trade flow on top of Jupiter's settlement and Polymarket's liquidity.
- First real trade (explorer link): TODO add explorer link

## How it is built

- **App:** Next.js with a custom three.js globe interface, served by one long-running Node server.
- **Market data and trading:** Jupiter Prediction API (Polymarket markets).
- **Country tagging:** a rule-based dictionary maps each event to the country it is about. Events about two countries appear under both. Events with no country are left out.
- **Refresh:** all events are re-pulled every 10 minutes. Live prices are fetched only for the country you have open.
- **Price history:** Globe records its own 24-hour price history on a persistent volume to power "What moved".
- **Location:** the visitor's country comes from their IP using an offline database. No location permission is requested.
- **Hosting:** Railway, EU West, Docker, one replica with a mounted volume.
- **Wallets:** Phantom and other Solana wallets that support the wallet standard.

## Run it locally

You need Node 24 (the Docker image uses `node:24.22.1-alpine`).

```bash
npm install
cp .env.example .env
npm run dev            # http://localhost:3001
```

Then, in `.env`, set one of these:

- `JUPITER_API_KEY`, to pull market data from Jupiter yourself. Get a key from the developers.jup.ag dashboard.
- `GLOBE_UPSTREAM` set to the live site's address, to read map data and live prices from production instead. No Jupiter key is needed for UI work. Wallet balances, orders and positions still run on your machine and call Jupiter, so those need the key.

`GLOBE_UPSTREAM` is for local development only: a production server with it set refuses to start.

To run a production build:

```bash
npm run build
npm start              # port 3001, or $PORT
```

With Docker, which is how the live site runs (the image starts `node server.js`):

```bash
docker build -t globe .
docker run -p 3001:3001 -e JUPITER_API_KEY globe
```

Run one instance only: the market data and the order checks live in the server's memory. `GET /api/health` is for health checks.

Other scripts: `npm run typecheck`, and the data scripts `pull`, `pull:jupiter`, `coverage`, `coverage:jupiter`, `build:globe` and `bake:planet`.

### Environment variables

Names only. Every value stays on the server.

| Name | What it does |
| --- | --- |
| `JUPITER_API_KEY` | Jupiter Prediction API key. Required unless `GLOBE_UPSTREAM` is set. |
| `SOLANA_RPC_URL` | Solana RPC for wallet balances and order status. Default: the public mainnet RPC. |
| `REFRESH_MINUTES` | Minutes between market data refreshes. Default: 10. |
| `DATA_DIR` | Where the saved market data and price history are kept. Default: `data/live`. Mount a volume there. |
| `CLIENT_IP_HEADER` | Request header that holds the visitor's IP. Default: `x-real-ip`. Your host must overwrite it, or visitors can fake their location. |
| `PUBLIC_BASE_URL` | The public address, for link previews. Default: worked out from the host's forwarded headers. |
| `GLOBE_UPSTREAM` | Local development only. Reads map data and live prices from this deployed site instead of Jupiter. |
| `NODE_ENV` | `production` turns the location rule on. Set by the start commands. |
| `BUILD_STANDALONE` | Set by the Dockerfile at build time, for a self-contained server. |

### Routes

| Route | What it serves |
| --- | --- |
| `/` and `/country/<CODE>` | The app; a country link opens that country (`?event=<id>` also opens one market) |
| `/share/home.jpg`, `/share/<CODE>.jpg` | Link preview images, 1200 x 630 |
| `GET /api/globe` | Map data: every country with its events and totals |
| `GET /api/countries/<CODE>` | One country's full event list |
| `GET /api/live/<CODE>` | Live prices for the open country |
| `GET /api/whereami` | The visitor's country and whether trading is allowed there |
| `GET /api/wallet/<address>` | A wallet's SOL, USDC and JupUSD balances |
| `GET /api/positions/<address>` | A wallet's open positions |
| `POST /api/orders/preview`, `/build`, `/submit` | Review, build and send an order |
| `GET /api/orders/status/<id>` | How an order ended |
| `GET /api/health` | Data age, last refresh, movers and storage |

## Limits and honest notes

- **Not every market is on Globe.** Only markets that can be tied to a country are shown.
- **Trading is not available in the United States or South Korea.** Browsing works everywhere. If a visitor's country cannot be determined, trading stays off.
- **Order size is $5 to $100** per trade in this version.
- **Market data refreshes every 10 minutes**, limited by Jupiter's API rate limit.
- **Globe cannot create markets.** It shows and trades existing ones.

## Built during the hackathon

Everything in this repository was built during the hackathon: data pipeline and country tagging, the interface, the full trade flow with a real mainnet trade, location rules, price history and "What moved", share cards, and deployment.

## Credits and licences

- Location: this product includes GeoLite2 Data created by MaxMind, available from [maxmind.com](https://www.maxmind.com/), licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) and the [GeoLite2 licence](https://www.maxmind.com/en/geolite2/eula). That licence doesn't allow data older than 30 days: run `npm update geoip-country` or rebuild the Docker image at least once a month.
- Country names and centre points: [world-countries](https://github.com/mledoze/countries), licensed under the Open Database License (ODbL) 1.0.
- Country shapes on the planet: [world-atlas](https://github.com/topojson/world-atlas) (ISC licence), from [Natural Earth](https://www.naturalearthdata.com/) data, which is in the public domain.
- Fonts: Gabarito and Figtree, licensed under the SIL Open Font License (the licence files are in `src/server/share/fonts`).
