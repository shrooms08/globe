// The two things to know about the planet (screens D1, M1): a quiet pill with icons, text only on phones.
import { theme } from "@/theme";

const MOVE = "M12 3l3 3h-2v4h4V8l3 3-3 3v-2h-4v4h2l-3 3-3-3h2v-4H7v2l-3-3 3-3v2h4V6H9z";
const BARS = "M4 20h16v1.6H4z M5 14h3.5v5H5z M10.25 10h3.5v9h-3.5z M15.5 5h3.5v14h-3.5z";
const Icon = ({ d }: { d: string }) => <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d={d} fill={theme.text.onDarkQuiet} /></svg>;

/** note: something to say instead, for now. */
export default function Hint({ gone, note }: { gone: boolean; note: string | null }) {
  const s = theme.surface;
  if (note)
    return (
      <p role="status" data-testid="link-note" className="enter max-w-[calc(100vw-32px)] truncate rounded-full px-3.5 text-[13px] sm:text-sm" style={{ font: "600 13px/34px var(--font-figtree), sans-serif", background: s.hint, border: `1.5px solid ${s.hintBorder}`, color: theme.text.hint }}>{note}</p>
    );
  return (
    <div className="hint" data-hidden={gone}>
      <div data-testid="hint" className="enter whitespace-nowrap text-[13px] sm:text-sm" style={{ ["--rise" as string]: "6px", ["--wait" as string]: "1600ms", fontFamily: "var(--font-figtree), sans-serif", fontWeight: 600, color: theme.text.hint }}>
        <span className="sm:hidden">Drag to spin · Tap a marker</span>
        <span className="hidden h-[34px] items-center gap-2.5 rounded-full px-3.5 sm:flex" style={{ background: s.hint, border: `1.5px solid ${s.hintBorder}` }}>
          <Icon d={MOVE} />Drag to spin
          <span className="size-1 rounded-full" style={{ background: s.counterSeparator }} />
          <Icon d={BARS} />Taller markers traded more today
        </span>
      </div>
    </div>
  );
}
