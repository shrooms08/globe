// The state of DATA_DIR, where the live data and price history survive a restart. The app works without it.

import { constants } from "node:fs";
import { access, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { eventCountriesStatus } from "./event-countries.ts";
import { historyStatus, loadHistory } from "./history.ts";
import { dataDir } from "./store.ts";

const isWritable = () => access(/*turbopackIgnore: true*/ dataDir(), constants.W_OK).then(() => true, () => false);

/** Once at start: make the folder if needed, say whether it can be used, and load the saved price history. */
export async function openStorage(): Promise<void> {
  await mkdir(/*turbopackIgnore: true*/ dataDir(), { recursive: true }).catch(() => {});
  if (await isWritable()) console.log(`[storage] ${dataDir()} is writable`);
  else console.warn(`[storage] ${dataDir()} is NOT writable: data and price history will be lost at the next restart`);
  await loadHistory();
}

/** For /api/health. `dir` is the folder's name only, not its path. */
export async function storageStatus() {
  const saved = await stat(/*turbopackIgnore: true*/ path.join(dataDir(), "snapshot.json")).catch(() => null);
  const { points, windowMinutes } = historyStatus(Date.now());
  return {
    dir: path.basename(dataDir()),
    writable: await isWritable(),
    savedGlobe: saved !== null,
    historyPoints: points,
    historyWindowMinutes: windowMinutes,
    lastSaveAt: saved?.mtime.toISOString() ?? null,
    eventCountries: await eventCountriesStatus(),
  };
}
