import { getUser } from "@/lib/auth";
import { readLinePhoto } from "@/lib/photos";

/** A photo added to one estimate line. Its id never changes what it shows, so the phone may keep it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getUser())) return new Response("Not found", { status: 404 });
  const base64 = await readLinePhoto((await params).id);
  if (!base64) return new Response("Not found", { status: 404 });
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return new Response(bytes, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" } });
}
