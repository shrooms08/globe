"use client";

// The menu under the connected wallet's button (screen D11).
import { useState, type ReactNode } from "react";
import { theme } from "@/theme";
import { formatDollars } from "@/lib/trade";
import { usePositions } from "./usePositions";
import { shortAddress, type WalletState } from "./useWallet";

const GABARITO = "var(--font-gabarito), sans-serif";
const COPY = "M8 3h11v13h-3V6H8z M4 8h10v13H4z";
const LIST = "M4 4h16v4H4z M4 10h16v4H4z M4 16h10v4H4z";
const OUT = "M14 3h7v7h-2V6.4l-8.3 8.3-1.4-1.4L17.6 5H14z M5 5h6v2H7v10h10v-4h2v6H5z";
const LEAVE = "M10 4h-5v16h5v-2H7V6h3z M15 7l5 5-5 5-1.4-1.4 2.6-2.6H9v-2h7.2l-2.6-2.6z";
const NEXT = "M9.5 6l6 6-6 6-1.5-1.5 4.5-4.5-4.5-4.5z";
const s = theme.surface;
const ink = theme.text.ink;

const Icon = ({ d, colour = ink, size = 20 }: { d: string; colour?: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="flex-none"><path d={d} fill={colour} fillRule="evenodd" /></svg>
);
const Card = ({ value, label }: { value: string; label: string }) => (
  <div className="rounded-2xl px-3.5 py-3" style={{ background: s.card, border: `2px solid ${s.hairline}` }}>
    <div className="tabular-nums" style={{ font: `800 22px/1 ${GABARITO}` }}>{value}</div>
    <div className="mt-[5px] text-xs font-medium" style={{ color: theme.text.inkQuiet }}>{label}</div>
  </div>
);
const ROW = "menu-row flex h-[52px] w-full cursor-pointer items-center gap-3 px-3.5 text-left text-[15px] font-bold";
const rule = { borderTop: `1.5px solid ${s.hairline}` };
const Text = ({ children }: { children: ReactNode }) => <span className="flex-1">{children}</span>;

export default function WalletMenu({ wallet, address, fills, onClose }: { wallet: WalletState; address: string; fills: number; onClose: () => void }) {
  const { reply } = usePositions(`/api/positions/${address}`, fills);
  const [copied, setCopied] = useState(false);
  const copy = () => void navigator.clipboard?.writeText(address).then(() => setCopied(true), () => {});
  const { balances } = wallet;
  return (
    <>
      <div className="flex items-center gap-3">
        <span className="size-11 flex-none rounded-full" style={{ background: theme.category.politics, boxShadow: `inset 0 -4px 0 ${s.avatarEdge}` }} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="tabular-nums" style={{ font: `800 18px/1.2 ${GABARITO}` }}>{shortAddress(address)}</span>
          <span className="text-[13px] font-medium" style={{ color: theme.text.inkQuiet }}>Solana wallet · connected</span>
        </div>
        <button type="button" data-testid="copy-address" onClick={copy} className="squish relative flex h-[34px] flex-none cursor-pointer items-center gap-1.5 rounded-full px-3 text-[13px] font-bold before:absolute before:inset-x-0 before:-inset-y-[5px]" style={{ background: s.softButton }}>
          <Icon d={COPY} size={14} />{copied ? "Copied" : "Copy"}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Card value={balances ? formatDollars(balances.tokens.reduce((n, t) => n + t.balance, 0)) : "–"} label="cash to trade" />
        <Card value={balances ? `${balances.sol.toFixed(balances.sol < 0.1 ? 4 : 2)} SOL` : "–"} label="for network costs" />
      </div>
      <div className="flex flex-col overflow-hidden rounded-2xl" style={{ background: s.card, border: `2px solid ${s.hairline}`, ["--hover" as string]: s.cardHover }}>
        <button type="button" data-testid="open-positions" onClick={() => { onClose(); wallet.showPositions(null); }} className={ROW}>
          <Icon d={LIST} /><Text>Your world</Text>
          {reply && <span data-testid="positions-count" className="rounded-full px-2 tabular-nums" style={{ background: s.navyButton, color: theme.text.onDark, font: `800 12px/24px ${GABARITO}` }}>{reply.totals.count}</span>}
          <Icon d={NEXT} colour={theme.text.inkQuiet} size={18} />
        </button>
        <a data-testid="explorer" href={`https://solscan.io/account/${address}`} target="_blank" rel="noreferrer" className={ROW} style={rule}><Icon d={OUT} /><Text>View on explorer</Text></a>
        <button type="button" data-testid="disconnect" onClick={() => { onClose(); wallet.disconnect(); }} className={ROW} style={{ ...rule, color: s.buyNoOutline }}><Icon d={LEAVE} colour={s.buyNoOutline} /><Text>Disconnect</Text></button>
      </div>
    </>
  );
}
