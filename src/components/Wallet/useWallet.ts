"use client";

// Wallet state for the page. The wallet code itself (./wallet) is imported only when it is needed.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Side, WalletBalances } from "@/lib/trade";
import type { Session } from "./wallet";

const REMEMBER = "globe.wallet"; // the wallet's name only, to reconnect quietly next time
const remember = (name: string | null) => {
  try {
    if (name) localStorage.setItem(REMEMBER, name);
    else localStorage.removeItem(REMEMBER);
  } catch { /* storage blocked: the player connects again next time */ }
};

export type WalletState = {
  address: string | null;
  balances: WalletBalances | null;
  picking: boolean;
  openPicker: () => void;
  closePicker: () => void;
  connected: (s: Session) => void;
  setAddress: (address: string | null) => void;
  disconnect: () => void;
  sign: (address: string, transaction: string) => Promise<string>;
  reload: () => void; // balances, after a fill
  /** "Your positions" is open, perhaps on one of them. */
  positions: { on: PositionKey | null } | null;
  showPositions: (on: PositionKey | null) => void;
  closePositions: () => void;
};
export type PositionKey = { marketId: string; side: Side };

export function useWallet(): WalletState {
  const [address, setAddressState] = useState<string | null>(null);
  const [balances, setBalances] = useState<WalletBalances | null>(null);
  const [reads, setReads] = useState(0);
  const [picking, setPicking] = useState(false);
  const [positions, setPositions] = useState<WalletState["positions"]>(null);
  const session = useRef<Session | null>(null);

  const setAddress = useCallback((a: string | null) => {
    setAddressState(a);
    if (a) return;
    session.current = null;
    remember(null);
    setPositions(null);
  }, []);
  const connected = useCallback((s: Session) => {
    session.current = s;
    remember(s.name);
    setAddressState(s.address);
    setPicking(false);
  }, []);
  const disconnect = useCallback(() => {
    void session.current?.disconnect();
    setAddress(null);
  }, [setAddress]);
  const sign = useCallback((a: string, transaction: string) => {
    if (!session.current) return Promise.reject(new Error("The wallet is not connected"));
    return session.current.sign(a, transaction);
  }, []);
  const reload = useCallback(() => setReads((n) => n + 1), []);
  const openPicker = useCallback(() => setPicking(true), []);
  const closePicker = useCallback(() => setPicking(false), []);
  const showPositions = useCallback((on: PositionKey | null) => setPositions({ on }), []);
  const closePositions = useCallback(() => setPositions(null), []);

  // Reconnect quietly to the wallet used last time, once the planet has had its first frames.
  useEffect(() => {
    let name: string | null = null;
    try { name = localStorage.getItem(REMEMBER); } catch { /* storage blocked */ }
    if (!name) return;
    let live = true;
    const timer = setTimeout(async () => {
      const w = await import("./wallet");
      const found = w.listWallets().find((x) => x.name === name);
      const s = found && (await w.connectWallet(found, true, setAddress).catch(() => null));
      if (!s) return;
      if (live && !session.current) connected(s);
    }, 1500);
    return () => { live = false; clearTimeout(timer); };
  }, [connected, setAddress]);

  useEffect(() => setBalances(null), [address]);
  useEffect(() => {
    if (!address) return;
    let live = true;
    const read = () =>
      fetch(`/api/wallet/${address}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((b) => { if (live && b) setBalances(b); })
        .catch(() => {});
    void read();
    const timer = setInterval(read, 60_000);
    return () => { live = false; clearInterval(timer); };
  }, [address, reads]);

  return useMemo(
    () => ({ address, balances, picking, openPicker, closePicker, connected, setAddress, disconnect, sign, reload, positions, showPositions, closePositions }),
    [address, balances, picking, openPicker, closePicker, connected, setAddress, disconnect, sign, reload, positions, showPositions, closePositions],
  );
}

export const shortAddress = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
