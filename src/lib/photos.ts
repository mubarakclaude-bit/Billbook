// Product photos. The phone crops each one to 4:3 and shrinks it (src/components/photo-field.tsx), so a photo is
// about 100 KB of JPEG. Real mode keeps it in the database (table item_photos); demo mode, which has no database,
// keeps it in the free KV store. Both are read and written only here.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { cookies } from "next/headers";
import { all, first, isDemo, run } from "./db";

/** The photo feature is switched on or off per device in More (cookie, on unless set to "off"). */
export const PHOTOS_COOKIE = "curtaindesk_photos";
export async function photosOn(): Promise<boolean> {
  return (await cookies()).get(PHOTOS_COOKIE)?.value !== "off";
}

type Kv = { get(key: string): Promise<string | null>; put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>; delete(key: string): Promise<void> };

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

// ---------- Photos on one estimate line (kept for 3 weeks) ----------

/** How long a photo added to an estimate is kept. The estimate itself is kept for good. */
export const LINE_PHOTO_DAYS = 21;
const LINE_PHOTO_ID = /^[a-f0-9]{16}$/;
export const isLinePhotoId = (value: unknown): value is string => typeof value === "string" && LINE_PHOTO_ID.test(value);

/** Keeps a photo for an estimate line and returns its id. Demo mode lets the free KV store forget it by itself. */
export async function writeLinePhoto(base64: string): Promise<string> {
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  if (isDemo()) await kv().put(`lp:${id}`, base64, { expirationTtl: LINE_PHOTO_DAYS * 86_400 });
  else await run("INSERT INTO estimate_photos (id, data) VALUES (?, ?)", id, base64);
  return id;
}

export async function readLinePhoto(id: string): Promise<string | null> {
  if (!isLinePhotoId(id)) return null;
  if (isDemo()) return kv().get(`lp:${id}`);
  return (await first<{ data: string }>("SELECT data FROM estimate_photos WHERE id = ?", id))?.data ?? null;
}

/** Which of these estimate photos still exist (the others have been removed after their 3 weeks). */
export async function liveLinePhotos(ids: string[]): Promise<Set<string>> {
  const wanted = [...new Set(ids.filter(isLinePhotoId))];
  if (wanted.length === 0) return new Set();
  if (isDemo()) {
    const found = await Promise.all(wanted.map(async (id) => ((await kv().get(`lp:${id}`)) ? id : null)));
    return new Set(found.filter((id): id is string => id !== null));
  }
  const rows = await all<{ id: string }>(`SELECT id FROM estimate_photos WHERE id IN (${wanted.map(() => "?").join(",")})`, ...wanted);
  return new Set(rows.map((row) => row.id));
}

/** Removes estimate photos older than 3 weeks. Run by the hourly timer. */
export async function purgeOldLinePhotos(): Promise<void> {
  if (isDemo()) return;
  await run(`DELETE FROM estimate_photos WHERE created_at < datetime('now', '-${LINE_PHOTO_DAYS} days')`);
}
