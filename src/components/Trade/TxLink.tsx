import { theme } from "@/theme";

export default function TxLink({ signature, colour = theme.text.link }: { signature: string; colour?: string }) {
  return (
    <a data-testid="tx-link" href={`https://solscan.io/tx/${signature}`} target="_blank" rel="noreferrer" className="font-bold" style={{ color: colour }}>
      {signature.slice(0, 4)}…{signature.slice(-4)} ↗
    </a>
  );
}
