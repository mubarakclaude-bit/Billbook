// The app's worker as OpenNext builds it, plus Cloudflare's hourly timer for the automatic notifications.
// The timer calls the app's own /api/tick with a secret, so all the work happens in the app's code.
// Built by `opennextjs-cloudflare build` before wrangler bundles this file (left out of tsconfig for that reason)
import app from "./.open-next/worker.js";
import initSqlJs from "sql.js/dist/sql-asm.js";
import { SEED_DB_BASE64 } from "./src/lib/demo-seed";

// Demo mode keeps its data in an in-memory SQLite (src/lib/demo-db.ts). It is opened here, once, when the worker starts,
// from a ready-made database file (built by demo/build-seed.mjs); building it from SQL at start-up is too slow for the free plan.
const SQL = (await (initSqlJs as unknown as () => Promise<{ Database: new (data: Uint8Array) => { exec(sql: string): unknown } }>)());
const demo = new SQL.Database(Uint8Array.from(atob(SEED_DB_BASE64), (c) => c.charCodeAt(0)));
demo.exec("PRAGMA foreign_keys = ON");
(globalThis as unknown as { __demoDb: unknown }).__demoDb = Promise.resolve(demo);

type Env = { CRON_SECRET?: string };
type Ctx = { waitUntil(promise: Promise<unknown>): void };

const worker = {
  fetch: app.fetch,
  async scheduled(_event: unknown, env: Env, ctx: Ctx) {
    const request = new Request("https://curtaindesk.billbook.workers.dev/api/tick", { headers: { "x-curtaindesk-cron": env.CRON_SECRET ?? "" } });
    ctx.waitUntil(app.fetch(request, env, ctx));
  },
};

export default worker;
