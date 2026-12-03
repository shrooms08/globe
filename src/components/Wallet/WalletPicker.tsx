"use client";

// The wallet list: detected wallets, Solflare first and Phantom second. Those two are always listed; when one is not
// installed it links to the wallet's own page (on a phone, to this page inside the wallet's app).
import { useEffect, useRef, useState } from "react";
import { theme } from "@/theme";
import type { WalletState } from "./useWallet";
import { connectWallet, listWallets, watchWallets } from "./wallet";

const GET = {
  Solflare: { install: "https://solflare.com/download", app: "https://solflare.com/ul/v1/browse/" },
  Phantom: { install: "https://phantom.com/download", app: "https://phantom.com/ul/browse/" },
} as const;

export default function WalletPicker({ wallet }: { wallet: WalletState }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [found, setFound] = useState(listWallets);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const s = theme.surface;

  useEffect(() => { dialog.current?.showModal(); return watchWallets(() => setFound(listWallets())); }, []);

  const phone = /Android|iPhone|iPad/i.test(navigator.userAgent);
  const link = (name: keyof typeof GET) =>
    phone ? `${GET[name].app}${encodeURIComponent(location.href)}?ref=${encodeURIComponent(location.origin)}` : GET[name].install;
  const rows = [
    ...(Object.keys(GET) as (keyof typeof GET)[]).map((name) => ({ name, w: found.find((x) => x.name === name), href: link(name) })),
    ...found.filter((x) => !(x.name in GET)).map((w) => ({ name: w.name, w, href: "" })),
  ];

  const connect = async (w: (typeof found)[number]) => {
    setBusy(w.name);
    setNote("");
    try {
      const session = await connectWallet(w, false, wallet.setAddress);
      if (session) return wallet.connected(session);
      setNote(`${w.name} didn't share an account. Unlock it and try again.`);
    } catch {
      setNote("The connection was cancelled.");
    }
    setBusy(null);
  };

  return (
    <dialog
      ref={dialog}
      data-testid="wallet-picker"
      aria-label="Connect a wallet"
      onClose={wallet.closePicker}
      onKeyDown={(e) => { if (e.key === "Escape") e.stopPropagation(); }} // closes this list, not the open country
      onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}
      className="m-auto w-[min(380px,calc(100vw-32px))] rounded-[28px] p-0 backdrop:bg-[var(--shade)]"
      style={{ ["--shade" as string]: `color-mix(in srgb, ${theme.background.deepSpace} 70%, transparent)`, background: s.panel, color: theme.text.ink, fontFamily: "var(--font-figtree), sans-serif" }}
    >
      <div className="flex flex-col gap-2.5 p-6">
        <h2 className="mb-1 text-2xl font-extrabold" style={{ fontFamily: "var(--font-gabarito), sans-serif" }}>Connect a wallet</h2>
        {rows.map(({ name, w, href }) => {
          const body = (
            <>
              {w ? (
                // eslint-disable-next-line @next/next/no-img-element -- the wallet supplies its icon as a data URI
                <img src={w.icon} alt="" className="size-9 rounded-[10px]" />
              ) : (
                <span className="grid size-9 place-items-center rounded-[10px] font-extrabold" style={{ background: s.softButton }}>{name[0]}</span>
              )}
              <span className="flex-1 text-left">{name}</span>
              <span className="text-[13px] font-medium" style={{ color: theme.text.inkQuiet }}>
                {w ? (busy === name ? "Check your wallet…" : "Detected") : phone ? "Open in app" : "Install"}
              </span>
            </>
          );
          const look = { background: s.card, border: `2px solid ${s.hairline}`, boxShadow: `0 3px 0 ${s.rowShadow}`, color: theme.text.ink };
          const cls = "flex cursor-pointer items-center gap-3 rounded-[18px] px-3.5 py-3 text-base font-bold";
          return w ? (
            <button key={name} type="button" data-testid="wallet-row" disabled={busy !== null} onClick={() => connect(w)} className={cls} style={look}>{body}</button>
          ) : (
            <a key={name} data-testid="wallet-row" href={href} target="_blank" rel="noreferrer" className={cls} style={look}>{body}</a>
          );
        })}
        {note && <p role="status" className="text-sm font-medium" style={{ color: theme.text.no }}>{note}</p>}
        <p className="text-[13px] font-medium" style={{ color: theme.text.inkQuiet }}>Connecting only shares your public address. Nothing is approved or spent.</p>
      </div>
    </dialog>
  );
}
