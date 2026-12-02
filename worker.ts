// The app's worker as OpenNext builds it, plus Cloudflare's hourly timer for the automatic notifications.
// The timer calls the app's own /api/tick with a secret, so all the work happens in the app's code.
// Built by `opennextjs-cloudflare build` before wrangler bundles this file (left out of tsconfig for that reason)
import app from "./.open-next/worker.js";
import initSqlJs from "sql.js/dist/sql-asm.js";

// Demo mode keeps its data in an in-memory SQLite (src/lib/demo-db.ts)
(globalThis as unknown as { __initSqlJs: unknown }).__initSqlJs = initSqlJs;

type Env = { CRON_SECRET?: string };
type Ctx = { waitUntil(promise: Promise<unknown>): void };

const worker = {
  fetch: app.fetch,
  async scheduled(_event: unknown, env: Env, ctx: Ctx) {
    const request = new Request("https://billbook.mubarakclaude.workers.dev/api/tick", { headers: { "x-billbook-cron": env.CRON_SECRET ?? "" } });
    ctx.waitUntil(app.fetch(request, env, ctx));
  },
};

export default worker;
