import HomeScreen from "@/components/Home/HomeScreen";
import { theme } from "@/theme";

const { skyGlow, sky, deepSpace } = theme.background;

export default function Home() {
  return (
    <main
      className="fixed inset-0 overflow-hidden"
      style={{ background: `radial-gradient(120% 95% at 50% 32%, ${skyGlow} 0%, ${sky} 48%, ${deepSpace} 100%)` }}
    >
      <HomeScreen />
    </main>
  );
}
