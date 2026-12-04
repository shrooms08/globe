// Title, description and link-preview tags for Home and the country pages.

import type { Metadata } from "next";
import { headers } from "next/headers";
import type { GlobeCountry } from "@/lib/globe-data";
import { countryDescription, countryTitle, HOME_DESCRIPTION, HOME_TITLE } from "@/lib/share";

/** The address visitors use: PUBLIC_BASE_URL, or what the host in front of this server says it was asked for. */
async function baseUrl(): Promise<string> {
  const set = process.env.PUBLIC_BASE_URL?.trim();
  if (set && URL.canParse(set)) return set;
  const h = await headers();
  const first = (name: string) => h.get(name)?.split(",")[0].trim();
  const host = first("x-forwarded-host") || first("host") || "";
  const protocol = first("x-forwarded-proto") === "https" ? "https" : "http";
  return /^[\w.-]+(:\d+)?$/.test(host) ? `${protocol}://${host}` : "http://localhost:3001";
}

/** country: null for Home. */
export async function pageDetails(country: GlobeCountry | null): Promise<Metadata> {
  const title = country ? countryTitle(country) : HOME_TITLE;
  const description = country ? countryDescription(country) : HOME_DESCRIPTION;
  const url = country ? `/country/${country.code}` : "/";
  const images = [{ url: `/share/${country?.code ?? "home"}.jpg`, width: 1200, height: 630, type: "image/jpeg", alt: country ? `${country.name} on Globe` : HOME_TITLE }];
  return {
    metadataBase: new URL(await baseUrl()),
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", siteName: "Globe", title, description, url, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
