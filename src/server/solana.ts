// Wallet balances over Solana RPC. SOLANA_RPC_URL may contain a key, so it stays on the server and is never put in a
// response or a log line.

import type { WalletBalances } from "../lib/trade.ts";

const PUBLIC_RPC = "https://api.mainnet-beta.solana.com";
const TTL_MS = 10_000;

/** Tokens Jupiter accepts as a prediction deposit (docs: "Orders are funded in JupUSD or USDC"), both 6 decimals. */
export const DEPOSIT_TOKENS = [
  { symbol: "USDC", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
  { symbol: "JupUSD", mint: "JuprjznTrTSp2UFa3ZBUFgwdAmtZCq4MQCwysN55USD" },
] as const;

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
/** A Solana address is 32 bytes in base58. */
export function isAddress(s: unknown): s is string {
  if (typeof s !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) return false;
  let n = 0n;
  for (const ch of s) n = n * 58n + BigInt(B58.indexOf(ch));
  const leadingZeros = s.length - s.replace(/^1+/, "").length;
  return leadingZeros + (n === 0n ? 0 : Math.ceil(n.toString(16).length / 2)) === 32;
}

/** Bytes to base58 (addresses and signatures). */
export function toBase58(bytes: Uint8Array): string {
  let n = BigInt(`0x${Buffer.from(bytes).toString("hex") || "0"}`);
  let s = "";
  for (; n > 0n; n /= 58n) s = B58[Number(n % 58n)] + s;
  for (const b of bytes) { if (b) break; s = "1" + s; }
  return s;
}

export async function rpc(method: string, params: unknown[]): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    let status = 0;
    try {
      const res = await fetch(process.env.SOLANA_RPC_URL || PUBLIC_RPC, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(12_000),
        cache: "no-store",
      });
      status = res.status;
      const json = await res.json();
      if (res.ok && !json.error) return json.result;
    } catch {
      // fall through: the original error can contain the RPC URL
    }
    if (attempt >= 2) throw new Error(`Solana RPC ${method} failed (HTTP ${status || "none"})`);
    await new Promise((r) => setTimeout(r, 600));
  }
}

const shared = globalThis as typeof globalThis & { __wallets?: Map<string, { at: number; balances: Promise<WalletBalances> }> };
const cache = (shared.__wallets ??= new Map());

async function read(address: string): Promise<WalletBalances> {
  const opts = { commitment: "confirmed" };
  const [sol, ...accounts] = await Promise.all([
    rpc("getBalance", [address, opts]),
    ...DEPOSIT_TOKENS.map((t) => rpc("getTokenAccountsByOwner", [address, { mint: t.mint }, { ...opts, encoding: "jsonParsed" }])),
  ]);
  return {
    address,
    sol: sol.value / 1e9,
    tokens: DEPOSIT_TOKENS.map((t, i) => ({
      symbol: t.symbol,
      balance: accounts[i].value.reduce((n: number, a: any) => n + Number(a.account.data.parsed.info.tokenAmount.amount), 0) / 1e6,
    })),
  };
}

/** SOL and deposit-token balances, cached for 10 seconds per address. */
export function walletBalances(address: string): Promise<WalletBalances> {
  const now = Date.now();
  for (const [a, e] of cache) if (now - e.at > TTL_MS) cache.delete(a);
  let entry = cache.get(address);
  if (!entry) {
    entry = { at: now, balances: read(address) };
    cache.set(address, entry);
    entry.balances.catch(() => cache.delete(address));
  }
  return entry.balances;
}
