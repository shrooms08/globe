import type { MetadataRoute } from "next";
import { HOME_DESCRIPTION, HOME_TITLE } from "@/lib/share";
import { theme } from "@/theme";

export default function manifest(): MetadataRoute.Manifest {
  const icon = (size: number, purpose: "any" | "maskable") => ({ src: `/brand/app-icon-${size}.png`, sizes: `${size}x${size}`, type: "image/png", purpose });
  return {
    name: HOME_TITLE, short_name: "Globe", description: HOME_DESCRIPTION, start_url: "/", display: "standalone",
    theme_color: theme.background.sky, background_color: theme.background.deepSpace,
    icons: [icon(192, "any"), icon(512, "any"), icon(512, "maskable")],
  };
}
