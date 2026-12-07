// Product photos. The phone crops each one to 4:3 and shrinks it (src/components/photo-field.tsx), so a photo is
// about 100 KB of JPEG. Real mode keeps it in the database (table item_photos); demo mode, which has no database,
// keeps it in the free KV store. Both are read and written only here.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { cookies } from "next/headers";
import { first, isDemo, run } from "./db";

/** The photo feature is switched on or off per device in More (cookie, on unless set to "off"). */
export const PHOTOS_COOKIE = "curtaindesk_photos";
export async function photosOn(): Promise<boolean> {
  return (await cookies()).get(PHOTOS_COOKIE)?.value !== "off";
}

type Kv = { get(key: string): Promise<string | null>; put(key: string, value: string): Promise<void>; delete(key: string): Promise<void> };

export const PHOTO_RATIO = 4 / 3;
export const MAX_PHOTO_BYTES = 400_000;

function kv(): Kv {
  return (getCloudflareContext().env as unknown as { STATE: Kv }).STATE;
}

/** The photo as base64 text, or null when the product has none. */
export async function readPhoto(itemId: number): Promise<string | null> {
  if (isDemo()) return kv().get(`photo:${itemId}`);
  return (await first<{ data: string }>("SELECT data FROM item_photos WHERE item_id = ?", itemId))?.data ?? null;
}

export async function writePhoto(itemId: number, base64: string): Promise<void> {
  if (isDemo()) await kv().put(`photo:${itemId}`, base64);
  else await run("INSERT INTO item_photos (item_id, data) VALUES (?, ?) ON CONFLICT(item_id) DO UPDATE SET data = excluded.data", itemId, base64);
}

export async function deletePhoto(itemId: number): Promise<void> {
  if (isDemo()) await kv().delete(`photo:${itemId}`);
  else await run("DELETE FROM item_photos WHERE item_id = ?", itemId);
}

/** True when the bytes really start like a JPEG, so nothing else can be stored as a "photo". */
export function looksLikeJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}
