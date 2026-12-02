import type { Metadata } from "next";
import { Figtree, Gabarito } from "next/font/google";
import { theme } from "@/theme";
import "./globals.css";

// Self-hosted at build time by next/font (no runtime requests to Google).
const gabarito = Gabarito({ subsets: ["latin"], variable: "--font-gabarito", display: "swap" });
const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree", display: "swap" });

// Small inline favicon (sea disc with a land patch), built from the theme so colours stay in src/theme.ts.
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="15" fill="${theme.planet.sea.sea}"/><path d="M9 11l6-3 5 4-2 6-6 2-4-4z" fill="${theme.planet.land.meadow}"/></svg>`;

export const metadata: Metadata = {
  title: "Globe",
  description: "Prediction market activity by country",
  icons: { icon: `data:image/svg+xml,${encodeURIComponent(icon)}` },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${gabarito.variable} ${figtree.variable}`}>
      <body className="m-0 overflow-hidden antialiased" style={{ fontFamily: "var(--font-figtree), sans-serif" }}>
        {children}
      </body>
    </html>
  );
}
