"use client";

// Share a country's link: the phone's own share sheet, or copied.
import { useEffect, useState } from "react";
import type { GlobeCountry } from "@/lib/globe-data";
import { countryTitle } from "@/lib/share";
import { theme } from "@/theme";

const SHARE = "M12 2.6l5 5-1.5 1.5-2.4-2.4V15h-2.2V6.7l-2.4 2.4L7 7.6z M5 11h3.500v2.200H7.200v6.200h9.600v-6.200h-1.300V11H19v10.600H5z";
const SAID_MS = 2000;

export default function ShareButton({ country }: { country: GlobeCountry }) {
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(null), SAID_MS);
    return () => clearTimeout(t);
  }, [said]);
  const share = async () => {
    const url = `${window.location.origin}/country/${country.code}`;
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      const failed = await navigator.share({ title: countryTitle(country), url }).then(() => false, (err: Error) => err.name !== "AbortError"); // closing the sheet is fine
      if (!failed) return;
    }
    setSaid(await (navigator.clipboard?.writeText(url) ?? Promise.reject()).then(() => "Link copied", () => "Couldn't copy the link"));
  };
  const s = theme.surface;
  return (
    <div className="relative">
      <button type="button" aria-label={`Share ${country.name}`} data-testid="share" onClick={share} className="squish grid size-11 cursor-pointer place-items-center rounded-full" style={{ background: s.softButton }}>
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d={SHARE} fill={theme.text.ink} /></svg>
      </button>
      <span role="status">
        {said && <span data-testid="share-said" className="fade-in absolute right-0 top-[calc(100%+8px)] z-[2] whitespace-nowrap rounded-full px-3.5 text-[13px] font-bold leading-[34px]" style={{ background: s.navyButton, color: theme.text.onDark }}>{said}</span>}
      </span>
    </div>
  );
}
