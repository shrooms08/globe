// /country/FR (or fr): Globe with that country open. ?event=<eventId> also opens that market. A country that isn't there, or has
// no live markets, gives Home with a short note.
import { withThe } from "@/lib/globe-data";
import { COUNTRY_CENTRES } from "@/server/country-centres";
import { pageDetails } from "@/server/page-details";
import { getCountry, getData } from "@/server/store";
import GlobePage from "../../globe-page";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }>; searchParams: Promise<{ event?: string | string[] }> };

async function find(params: Props["params"]) {
  const code = (await params).code.toUpperCase();
  return { code, country: (await getData()).globe.countries.find((c) => c.code === code && c.activeEvents > 0) ?? null };
}

export const generateMetadata = async ({ params }: Props) => pageDetails((await find(params)).country);

export default async function CountryPage({ params, searchParams }: Props) {
  const { code, country } = await find(params);
  if (!country) {
    const known = Object.hasOwn(COUNTRY_CENTRES, code) ? COUNTRY_CENTRES[code].name : null;
    return <GlobePage note={known ? `No live markets in ${withThe(known)} right now` : "That link doesn't match a country"} />;
  }
  const { event } = await searchParams;
  const eventId = typeof event === "string" && (await getCountry(code))?.events.some((e) => e.eventId === event) ? event : null;
  return <GlobePage link={{ code, eventId }} />;
}
