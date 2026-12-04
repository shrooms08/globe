"use client";

// "Connect wallet" (screens 01, 01m, 02); once connected, the short address and SOL balance (screen 03), with a menu: Your
// positions and Disconnect.
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { theme } from "@/theme";
import { shortAddress, type WalletState } from "./useWallet";

const Positions = dynamic(() => import("./Positions"), { ssr: false });
const WALLET_ICON = "M3 7a3 3 0 0 1 3-3h11v3H6a1 1 0 0 0 0 2h15v11H6a3 3 0 0 1-3-3z M16.5 13a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z";

export default function WalletButton({ wallet, fills }: { wallet: WalletState; fills: number }) {
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const s = theme.surface;
  const { position, showPosition } = wallet;
  const closeMenu = useCallback(() => { setMenu(false); showPosition(null); }, [showPosition]);

  useEffect(() => { if (position) setMenu(true); }, [position]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) closeMenu(); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menu, closeMenu]);

  const font = { fontFamily: "var(--font-figtree), sans-serif" };
  if (!wallet.address)
    return (
      <button
        type="button"
        data-testid="connect-wallet"
        onClick={wallet.openPicker}
        className="press flex h-11 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full pl-3.5 pr-4 text-[15px] font-bold sm:h-[46px] sm:gap-2.5 sm:pl-[18px] sm:pr-[22px]"
        style={{ ...font, background: s.primary, color: theme.text.ink, ["--edge" as string]: s.primaryEdge, ["--edge-h" as string]: "4px" }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d={WALLET_ICON} fill={theme.text.ink} fillRule="evenodd" /></svg>
        <span>Connect<span className="hidden lg:inline"> wallet</span></span>
      </button>
    );

  return (
    <div ref={ref} className="relative" onKeyDown={(e) => { if (menu && e.key === "Escape") { e.stopPropagation(); closeMenu(); } }}>
      <button
        type="button"
        data-testid="wallet-connected"
        aria-expanded={menu}
        onClick={() => (menu ? closeMenu() : setMenu(true))}
        className="flex h-11 cursor-pointer items-center gap-2.5 whitespace-nowrap rounded-full pl-2 pr-4 text-[15px] font-semibold tabular-nums sm:h-[46px]"
        style={{ ...font, background: s.chip, border: `1.5px solid ${s.chipBorder}`, color: theme.text.onDark }}
      >
        <span className="size-[30px] rounded-full" style={{ background: theme.category.politics, boxShadow: `inset 0 -3px 0 ${s.avatarEdge}` }} />
        <span>{shortAddress(wallet.address)}</span>
        {wallet.balances && <span className="hidden lg:inline" style={{ color: theme.text.onDarkQuiet }}>{wallet.balances.sol.toFixed(2)} SOL</span>}
      </button>
      {menu && (
        <div
          className="absolute right-0 top-[calc(100%+8px)] flex w-[min(360px,calc(100vw-44px))] flex-col gap-4 rounded-[24px] p-4"
          style={{ ...font, background: s.panel, color: theme.text.ink, boxShadow: `0 6px 0 ${s.panelShadow}, 0 0 0 2px ${s.panelShadow}` }}
        >
          <Positions address={wallet.address} fills={fills} show={position} />
          <button
            type="button"
            data-testid="disconnect"
            onClick={() => { closeMenu(); wallet.disconnect(); }}
            className="h-11 cursor-pointer rounded-full px-4 text-[15px] font-bold"
            style={{ background: s.softButton }}
          >
            Disconnect
          </button>
        </div>
      )}
    </div>
  );
}
