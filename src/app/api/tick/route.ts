import { getCloudflareContext } from "@opennextjs/cloudflare";
import { runAlerts } from "@/lib/alerts";
import { purgeOldLinePhotos } from "@/lib/photos";

type Env = Parameters<typeof runAlerts>[0] & { CRON_SECRET?: string };

/**
 * The hourly look for things to tell the owner (src/lib/alerts.ts). Cloudflare's timer (`triggers.crons` in
 * wrangler.jsonc, run by worker.ts) calls this with the CRON_SECRET; nobody else can. For a test, with the secret:
 * `?dry=1` shows what would be sent without sending or remembering it, and `?at=2026-11-22T13:30:00Z` pretends it is then.
 */
export async function GET(request: Request) {
  const env = getCloudflareContext().env as unknown as Env;
  if (!env.CRON_SECRET || request.headers.get("x-curtaindesk-cron") !== env.CRON_SECRET) return new Response("Not found", { status: 404 });
  const query = new URL(request.url).searchParams;
  if (query.get("dry") !== "1") await purgeOldLinePhotos();
  const at = query.get("at") ? new Date(query.get("at")!) : undefined;
  return Response.json(await runAlerts(env, { at: at && !isNaN(at.getTime()) ? at : undefined, dry: query.get("dry") === "1" }));
}
