// Browser wallets through the Wallet Standard: every installed wallet announces itself, so there is no list to
// maintain. Loaded only when the player opens the picker or had a wallet connected before.
// This file can connect, disconnect and read the address. It never asks a wallet to sign anything.

import {
  getWallets, StandardConnect, StandardDisconnect, StandardEvents,
  type StandardConnectFeature, type StandardDisconnectFeature, type StandardEventsFeature, type Wallet,
} from "@wallet-standard/core";

const FIRST = ["Solflare", "Phantom"];
const rank = (w: Wallet) => (FIRST.includes(w.name) ? FIRST.indexOf(w.name) : FIRST.length);

/** Installed Solana wallets: Solflare, Phantom, then the rest by name. */
export const listWallets = (): Wallet[] =>
  getWallets()
    .get()
    .filter((w) => StandardConnect in w.features && w.chains.some((c) => c.startsWith("solana:")))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));

/** Calls back when a wallet appears or goes (extensions can announce themselves late). */
export function watchWallets(onChange: () => void): () => void {
  const { on } = getWallets();
  const offs = [on("register", onChange), on("unregister", onChange)];
  return () => offs.forEach((off) => off());
}

export type Session = { name: string; address: string; disconnect: () => Promise<void> };

/** Connect. `silent` reuses an earlier approval without opening the wallet. Null: no account was shared. */
export async function connectWallet(wallet: Wallet, silent: boolean, onAddress: (address: string | null) => void): Promise<Session | null> {
  const f = wallet.features as Partial<StandardConnectFeature & StandardDisconnectFeature & StandardEventsFeature>;
  await f[StandardConnect]!.connect(silent ? { silent: true } : undefined);
  const address = () => wallet.accounts.find((a) => a.chains.some((c) => c.startsWith("solana:")))?.address ?? null;
  const now = address();
  if (!now) return null;
  const off = f[StandardEvents]?.on("change", () => onAddress(address())); // switched or locked in the wallet
  return {
    name: wallet.name,
    address: now,
    disconnect: async () => {
      off?.();
      await f[StandardDisconnect]?.disconnect().catch(() => {});
    },
  };
}
