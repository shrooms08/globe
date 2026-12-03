import HomeScreen from "@/components/Home/HomeScreen";
import { getData } from "@/server/store";
import { theme } from "@/theme";

// Rendered per request with the current data, so the planet is never empty while the first poll is on its way.
export const dynamic = "force-dynamic";

const { skyGlow, sky, deepSpace } = theme.background;

export default async function Home() {
  const { globe } = await getData();
  return (
    <main
      className="fixed inset-0 overflow-hidden"
      style={{ background: `radial-gradient(120% 95% at 50% 32%, ${skyGlow} 0%, ${sky} 48%, ${deepSpace} 100%)` }}
    >
      <HomeScreen initial={globe} />
    </main>
  );
}
