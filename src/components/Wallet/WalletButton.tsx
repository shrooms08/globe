"use client";

// "Connect wallet" (screens 01, 01m, 02); once connected, the short address and SOL balance, with a menu (screen D11).
import dynamic from "next/dynamic";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useLinger } from "@/components/Home/useLinger";
import { theme } from "@/theme";
import { shortAddress, type WalletState } from "./useWallet";

const WalletMenu = dynamic(() => import("./WalletMenu"), { ssr: false });
const WALLET_ICON = "M3 7a3 3 0 0 1 3-3h11v3H6a1 1 0 0 0 0 2h15v11H6a3 3 0 0 1-3-3z M16.5 13a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z";
const CARET = "M6.5 9.5l5.5 5.5 5.5-5.5-1.4-1.4-4.1 4.1-4.1-4.1z";
const MENU_LEAVES_MS = 140;

export default memo(function WalletButton({ wallet, fills }: { wallet: WalletState; fills: number }) {
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const s = theme.surface;
  const closeMenu = useCallback(() => setMenu(false), []);
  const shown = useLinger(menu ? true : null, MENU_LEAVES_MS);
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
        className="flex h-11 cursor-pointer items-center gap-2.5 whitespace-nowrap rounded-full pl-2 pr-3.5 text-[15px] font-semibold tabular-nums sm:h-[46px]"
        style={{ ...font, background: menu ? s.walletOpen : s.chip, border: `1.5px solid ${s.chipBorder}`, color: theme.text.onDark }}
      >
        <span className="size-[30px] rounded-full" style={{ background: theme.category.politics, boxShadow: `inset 0 -3px 0 ${s.avatarEdge}` }} />
        <span>{shortAddress(wallet.address)}</span>
        {wallet.balances && <span className="hidden lg:inline" style={{ color: theme.text.onDarkQuiet }}>{wallet.balances.sol.toFixed(2)} SOL</span>}
        <svg className="caret hidden sm:block" data-up={menu} width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d={CARET} fill={theme.text.onDarkQuiet} /></svg>
      </button>
      {shown && (
        <div
          data-testid="wallet-menu"
          data-leaving={!menu}
          inert={!menu}
          className="menu absolute right-0 top-[calc(100%+12px)] flex w-[min(340px,calc(100vw-44px))] flex-col gap-3.5 rounded-[24px] p-[18px]"
          style={{ ...font, background: s.panel, color: theme.text.ink, boxShadow: `0 6px 0 ${s.panelShadow}, 0 0 0 2px ${s.panelShadow}` }}
        >
          <WalletMenu wallet={wallet} address={wallet.address} fills={fills} onClose={closeMenu} />
        </div>
      )}
    </div>
  );
});
