// Share images: the planet with a few words over it, made here from the data the store already holds. Nothing is fetched:
// the fonts are in this folder. Each image is kept for 10 minutes, and they are made one at a time.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { createElement } from "react";
import sharp from "sharp";
import { getData } from "../store";
import { CountryCard, HomeCard } from "./card";
import { drawPlanet, HEIGHT, SCALE, WIDTH } from "./planet";

const FRESH_MS = 10 * 60_000;
const QUALITY = 84;
const HOME = { lat: 26, lon: 12, r: 0.6, cx: 0.73, cy: 0.56 };
const COUNTRY = { r: 1.25, cx: 0.78, cy: 0.92 };
const SOUTH = 8; // degrees: the country sits above the middle of the planet

const file = (...parts: string[]) => readFile(path.join(/*turbopackIgnore: true*/ process.cwd(), ...parts));
let assets: Promise<{ fonts: ConstructorParameters<typeof ImageResponse>[1] extends infer O ? NonNullable<NonNullable<O> extends { fonts?: infer F } ? F : never> : never; symbol: string }> | null = null;
const loadAssets = () =>
  (assets ??= (async () => {
    const font = async (name: string, weight: 600 | 700 | 800) => ({ name, weight, style: "normal" as const, data: await file("src/server/share/fonts", `${name.toLowerCase()}-${weight}.ttf`) });
    return {
      fonts: await Promise.all([font("Gabarito", 700), font("Gabarito", 800), font("Figtree", 600), font("Figtree", 700)]),
      symbol: `data:image/svg+xml;base64,${(await file("public/brand/globe-symbol.svg")).toString("base64")}`,
    };
  })().catch((err) => { assets = null; throw err; }));

/** code: null for Home. plain: without numbers that go out of date (the saved fallback). */
export async function makeShareImage(code: string | null, plain = false): Promise<Buffer<ArrayBuffer>> {
  const { globe } = await getData();
  const { fonts, symbol } = await loadAssets();
  const country = code ? globe.countries.find((c) => c.code === code) : undefined;
  const planet = await drawPlanet(globe, country ? { ...COUNTRY, lat: country.lat - SOUTH, lon: country.lng } : HOME, country?.code ?? null);
  const card = country ? createElement(CountryCard, { country, symbol }) : createElement(HomeCard, { data: plain ? null : globe, symbol });
  const words = await new ImageResponse(card, { width: WIDTH, height: HEIGHT, fonts }).arrayBuffer();
  const out = await sharp(planet, { raw: { width: WIDTH * SCALE, height: HEIGHT * SCALE, channels: 3 } }).resize(WIDTH, HEIGHT).composite([{ input: Buffer.from(words) }]).jpeg({ quality: QUALITY, mozjpeg: true }).toBuffer();
  return Buffer.from(out);
}

const kept = new Map<string, { at: number; image: Promise<Buffer<ArrayBuffer>> }>();
let last: Promise<unknown> = Promise.resolve();
export function shareImage(code: string | null): Promise<Buffer<ArrayBuffer>> {
  const key = code ?? "";
  const have = kept.get(key);
  if (have && Date.now() - have.at < FRESH_MS) return have.image;
  const image = last.then(() => makeShareImage(code));
  last = image.catch(() => {});
  kept.set(key, { at: Date.now(), image });
  image.catch(() => kept.delete(key));
  return image;
}
