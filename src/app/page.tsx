import { pageDetails } from "@/server/page-details";
import GlobePage from "./globe-page";

export const dynamic = "force-dynamic";

export const generateMetadata = () => pageDetails(null);
export default function Home() {
  return <GlobePage />;
}
