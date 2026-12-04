import type { Metadata, Viewport } from "next";
import { Figtree, Gabarito } from "next/font/google";
import { theme } from "@/theme";
import "./globals.css";

// Self-hosted at build time by next/font (no runtime requests to Google).
const gabarito = Gabarito({ subsets: ["latin"], variable: "--font-gabarito", display: "swap" });
const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree", display: "swap" });

// Titles and link previews are each page's own (server/page-details.ts).
export const metadata: Metadata = {
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48" },
      { url: "/brand/icon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/brand/icon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/brand/globe-symbol-small.svg", sizes: "any", type: "image/svg+xml" },
    ],
    apple: { url: "/brand/app-icon-180.png", sizes: "180x180" },
  },
};
export const viewport: Viewport = { themeColor: theme.background.sky };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${gabarito.variable} ${figtree.variable}`}>
      <body className="m-0 overflow-hidden antialiased" style={{ fontFamily: "var(--font-figtree), sans-serif" }}>
        {children}
      </body>
    </html>
  );
}
