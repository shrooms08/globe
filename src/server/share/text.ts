// Text for share images: only characters the bundled fonts have (anything else would make the image library fetch a font),
// in the largest size that fits.

const HAS = /[ -~\u00A0-\u00AC\u00AE-\u0107\u010A-\u0113\u0116-\u011B\u011E-\u0123\u012A\u012B\u012E-\u0133\u0136\u0137\u0139-\u013E\u0141-\u0148\u014A-\u014D\u0150-\u015B\u015E-\u0161\u0164\u0165\u016A-\u017E\u0218-\u021B\u2013\u2014\u2018-\u201A\u201C-\u201E\u2022\u2026\u20AC\u2122\u2190-\u2193\u2264\u2265]/;

export const readable = (text: string) =>
  [...text.normalize("NFC")].map((ch) => (HAS.test(ch) ? ch : [...ch.normalize("NFD")].find((x) => HAS.test(x)) ?? "")).join("").replace(/\s+/g, " ").trim();

/** Roughly how wide it is, in ems of the display font, on the generous side. */
const width = (text: string) => [...text].reduce((n, ch) => n + (/[iljI.,:;'|! ]/.test(ch) ? 0.33 : /[mwMW@%]/.test(ch) ? 0.92 : /[A-Z0-9&#$]/.test(ch) ? 0.68 : 0.58), 0);

function lines(text: string, size: number, room: number): number {
  let n = 1;
  let x = 0;
  for (const word of text.split(" ")) {
    const w = width(word) * size;
    if (w > room) return Infinity;
    if (x && x + 0.33 * size + w > room) { n++; x = w; } else x += (x ? 0.33 * size : 0) + w;
  }
  return n;
}

/** The first of these sizes at which it fits. At the last one, words that don't fit give way to "…". */
export function fit(text: string, room: number, height: number, leading: number, sizes: number[]): { text: string; size: number } {
  for (const size of sizes) if (lines(text, size, room) * size * leading <= height) return { text, size };
  const size = sizes[sizes.length - 1];
  let short = text;
  const fits = () => lines(`${short}…`, size, room) * size * leading <= height;
  while (short.includes(" ") && !fits()) short = short.replace(/ [^ ]*$/, "");
  while (short.length > 1 && !fits()) short = short.slice(0, -1); // one very long word
  return { text: `${short}…`, size };
}
