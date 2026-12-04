// Text whose digits roll to their new value (motionGroups: "Counter", "Live updates"). Each digit keeps its own real
// character, so it reads, copies and sizes like plain text; globals.css draws the moving strip over it.
export default function Roll({ text, color }: { text: string; color: string }) {
  const chars = [...text];
  return (
    <span className="whitespace-pre tabular-nums" style={{ ["--digit" as string]: color, color }}>
      {chars.map((ch, i) => {
        const key = chars.length - i; // from the right, so 999 to 1,000 rolls instead of starting over
        return /\d/.test(ch) ? <span key={key} className="digit" style={{ ["--n" as string]: ch }}>{ch}</span> : <span key={`${key}${ch}`}>{ch}</span>;
      })}
    </span>
  );
}
