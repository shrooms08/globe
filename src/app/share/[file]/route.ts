// GET /share/home.jpg and /share/FR.jpg: the images link previews show, 1200 x 630. If one can't be made, the saved home image.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getData } from "@/server/store";
import { shareImage } from "@/server/share/image";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const name = /^(home|[a-z]{2})\.jpg$/i.exec((await params).file)?.[1].toUpperCase();
  const country = name && name !== "HOME" ? (await getData()).globe.countries.some((c) => c.code === name && c.activeEvents > 0) : false;
  const headers = { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=600" };
  try {
    return new Response(await shareImage(country ? name! : null), { headers });
  } catch (err) {
    console.error("[share]", err);
    return new Response(await readFile(path.join(/*turbopackIgnore: true*/ process.cwd(), "public/brand/share-home.jpg")), { headers: { ...headers, "Cache-Control": "public, max-age=60" } });
  }
}
