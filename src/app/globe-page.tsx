import HomeScreen, { type CountryLink } from "@/components/Home/HomeScreen";
import { getData } from "@/server/store";
import { theme } from "@/theme";

const { skyGlow, sky, deepSpace } = theme.background;

/** The whole app. Rendered per request with the current data, so the planet is never empty while the first poll is on its way. */
export default async function GlobePage({ link = null, note = null }: { link?: CountryLink | null; note?: string | null }) {
  const { globe } = await getData();
  return (
    <main
      className="fixed inset-0 overflow-hidden"
      style={{ background: `radial-gradient(120% 95% at 50% 32%, ${skyGlow} 0%, ${sky} 48%, ${deepSpace} 100%)` }}
    >
      <HomeScreen initial={globe} link={link} note={note} />
    </main>
  );
}
