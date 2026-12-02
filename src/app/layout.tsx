import type { Metadata } from "next";
import { theme } from "@/theme";
import "./globals.css";

// Small inline favicon (sea disc with a land patch), built from the theme so colours stay in src/theme.ts.
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="15" fill="${theme.sea}"/><path d="M9 11l6-3 5 4-2 6-6 2-4-4z" fill="${theme.land[0]}"/></svg>`;

export const metadata: Metadata = {
  title: "Globe",
  description: "Prediction market activity by country",
  icons: { icon: `data:image/svg+xml,${encodeURIComponent(icon)}` },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="m-0 overflow-hidden antialiased">{children}</body>
    </html>
  );
}
