import { getUser } from "@/lib/auth";
import { readPhoto } from "@/lib/photos";

/** A product's photo. The address carries `?v=` (the product's photo_v), so it can be kept by the phone for a year. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getUser())) return new Response("Not found", { status: 404 });
  const base64 = await readPhoto(Number((await params).id));
  if (!base64) return new Response("Not found", { status: 404 });
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return new Response(bytes, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable" } });
}
