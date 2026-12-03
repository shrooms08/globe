# One long-running server: it serves the app and refreshes the market data (src/instrumentation.ts starts the refresher).
FROM node:24.22.1-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --maxsockets=4 --fetch-retries=5 --fetch-timeout=900000
COPY . .
# The newest IP-to-country data: its licence doesn't allow data older than 30 days.
RUN npm update geoip-country
ENV BUILD_STANDALONE=1 NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24.22.1-alpine
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3001
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/node_modules/geoip-country/data ./node_modules/geoip-country/data
# The server saves its copy of the live data here (DATA_DIR).
RUN mkdir -p data/live && chown -R node:node data
USER node
EXPOSE 3001
CMD ["node", "server.js"]
