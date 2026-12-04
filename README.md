# Globe

Globe is a low-poly planet that shows live prediction markets by country. Pick a country to see what the world is betting on there, and trade it from your own Solana wallet through Jupiter's Prediction API.

## Run it locally

You need Node 24 and a Jupiter API key from the developers.jup.ag dashboard.

```bash
npm install
cp .env.example .env   # then add your JUPITER_API_KEY
npm run dev            # http://localhost:3001
```

For production, use the Dockerfile:

```bash
docker build -t globe .
docker run -p 3001:3001 -e JUPITER_API_KEY=... globe
```

Run one instance only: the market data and the order checks live in the server's memory. `GET /api/health` is for health checks.

## Environment variables

| Name | What it does |
| --- | --- |
| `JUPITER_API_KEY` | Required. Used on the server only. |
| `SOLANA_RPC_URL` | Solana RPC for balances and order status. Default: the public mainnet RPC. |
| `REFRESH_MINUTES` | Minutes between data refreshes. Default: 10. |
| `CLIENT_IP_HEADER` | Request header that holds the visitor's IP. Default: `x-real-ip`. |
| `DATA_DIR` | Where the saved live data and price history are kept. Default: `data/live`. Mount a volume there to keep them across deploys. |
| `PUBLIC_BASE_URL` | The address visitors use, for link previews. Default: worked out from the host's forwarded headers. |
| `GLOBE_UPSTREAM` | Local development only. Reads map data and prices from this deployed site instead of Jupiter. |
| `NODE_ENV` | `production` turns the location rule on. Set by the start commands. |

## How it works

- The server pulls every open Polymarket event from Jupiter, tags each one with a country and category, and repeats every 10 minutes.
- A new server starts from the data in `public/` at once, then refreshes in the background.
- While a country is open, its prices update live. All visitors share one queue of requests to Jupiter.
- To trade, the server builds an unsigned order, your wallet signs it once, and the server forwards it to Jupiter only if nothing in it changed.
- The server never sees a private key, and orders are limited to $5 to $100.

## Where trading is allowed

Everyone can browse. Trading is refused for visitors in the United States and South Korea and, in production, for visitors whose country can't be determined.

The country comes from the visitor's IP address, looked up in a database that ships with the app. Country headers are ignored. Set `CLIENT_IP_HEADER` to a header that your host always overwrites, otherwise visitors can fake their address.

## Attribution

This product includes GeoLite2 Data created by MaxMind, available from [maxmind.com](https://www.maxmind.com/), licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) and the [GeoLite2 licence](https://www.maxmind.com/en/geolite2/eula). That licence doesn't allow data older than 30 days: run `npm update geoip-country` or rebuild the Docker image at least once a month.
