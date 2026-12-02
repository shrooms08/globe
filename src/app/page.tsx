import GlobeClient from "@/components/GlobeClient";
import Stars from "@/components/Stars";
import { theme } from "@/theme";

export default function Home() {
  return (
    <main
      className="fixed inset-0 overflow-hidden"
      style={{ background: `linear-gradient(to bottom, ${theme.background.top}, ${theme.background.bottom})` }}
    >
      <Stars />
      <div className="absolute inset-0">
        <GlobeClient />
      </div>
    </main>
  );
}
