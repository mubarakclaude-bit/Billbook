// Demo mode: a small SQLite database kept in the server's memory, filled with made-up data on first use.
// It answers the same calls as Cloudflare D1, so the rest of the app does not know the difference.
// Shop records are not saved: when the server restarts, the sample data comes back and changes are gone.
// Only the notification state (phones signed up, what was already told, which kinds are off) is kept, in the
// STATE key-value store, so notifications keep working across restarts.
import { getCloudflareContext } from "@opennextjs/cloudflare";

type Param = string | number | null;
type SqlDb = {
  run(sql: string, params?: Param[]): void;
  exec(sql: string): unknown;
  prepare(sql: string): { bind(p: Param[]): void; step(): boolean; getAsObject(): Record<string, unknown>; free(): void };
  getRowsModified(): number;
};

// worker.ts builds the database (and imports the SQLite engine once, so the bundle has a single copy)
const g = globalThis as unknown as { __demoDb?: Promise<SqlDb>; __stateLoaded?: Promise<void> };

/** The database is built once when the worker starts (worker.ts), not during a visit: a visit has only 10 ms of CPU on the free plan. */
async function open(): Promise<SqlDb> {
  if (!g.__demoDb) throw new Error("Demo database was not started");
  const d = await g.__demoDb;
  g.__stateLoaded ??= loadState(d);
  await g.__stateLoaded;
  return d;
}

type Kv = { get(key: string): Promise<string | null>; put(key: string, value: string): Promise<void> };
type State = { subs: [number, string, string, string][]; notices: [string, string][]; off: string; photos?: [number, number][] };
const KEPT = /\b(push_subs|notices)\b|UPDATE settings SET notify_off|UPDATE items SET photo_v/i;

function kv(): Kv | undefined {
  try {
    return (getCloudflareContext().env as { STATE?: Kv }).STATE;
  } catch {
    return undefined;
  }
}

function rows(d: SqlDb, sql: string): unknown[][] {
  const stmt = d.prepare(sql);
  const out: unknown[][] = [];
  while (stmt.step()) out.push(Object.values(stmt.getAsObject()));
  stmt.free();
  return out;
}

async function loadState(d: SqlDb) {
  const raw = await kv()?.get("state").catch(() => null);
  if (!raw) return;
  const state = JSON.parse(raw) as State;
  for (const [user, endpoint, p256dh, auth] of state.subs ?? [])
    d.run("INSERT OR IGNORE INTO push_subs (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)", [user, endpoint, p256dh, auth]);
  for (const [key, at] of state.notices ?? []) d.run("INSERT OR IGNORE INTO notices (key, sent_at) VALUES (?, ?)", [key, at]);
  d.run("UPDATE settings SET notify_off = ? WHERE id = 1", [state.off ?? ""]);
  for (const [item, v] of state.photos ?? []) d.run("UPDATE items SET photo_v = ? WHERE id = ?", [v, item]);
}

async function saveState(d: SqlDb) {
  const store = kv();
  if (!store) return;
  const off = rows(d, "SELECT notify_off FROM settings WHERE id = 1")[0]?.[0] ?? "";
  const state = {
    subs: rows(d, "SELECT user_id, endpoint, p256dh, auth FROM push_subs"),
    notices: rows(d, "SELECT key, sent_at FROM notices"),
    off,
    photos: rows(d, "SELECT id, photo_v FROM items WHERE photo_v <> 0"),
  };
  await store.put("state", JSON.stringify(state));
}

type Meta = { last_row_id: number; changes: number };
type Result<T> = { results: T[]; success: true; meta: Meta };

class Statement {
  constructor(readonly sql: string, readonly params: Param[] = []) {}
  bind(...params: Param[]) {
    return new Statement(this.sql, params);
  }
  /** Runs against an open database; used by every public method and by batch. */
  exec<T>(d: SqlDb): Result<T> {
    const stmt = d.prepare(this.sql);
    const results: T[] = [];
    try {
      stmt.bind(this.params.map((p) => (p === undefined ? null : p)));
      while (stmt.step()) results.push(stmt.getAsObject() as T);
    } finally {
      stmt.free();
    }
    const changes = d.getRowsModified();
    let last = 0;
    if (/^\s*(insert|replace)/i.test(this.sql)) {
      const r = d.prepare("SELECT last_insert_rowid() AS id");
      r.step();
      last = Number(r.getAsObject().id);
      r.free();
    }
    return { results, success: true, meta: { last_row_id: last, changes } };
  }
  async all<T>() {
    return this.exec<T>(await open());
  }
  async run() {
    const d = await open();
    const result = this.exec<unknown>(d);
    if (KEPT.test(this.sql)) await saveState(d);
    return result;
  }
  async first<T>(column?: string): Promise<T | null> {
    const row = (await this.all<Record<string, unknown>>()).results[0];
    if (!row) return null;
    return (column ? row[column] : row) as T;
  }
}

export const demoDb = {
  prepare: (sql: string) => new Statement(sql),
  async batch(statements: Statement[]) {
    const d = await open();
    d.exec("BEGIN");
    try {
      const out = statements.map((s) => s.exec<unknown>(d));
      d.exec("COMMIT");
      if (statements.some((s) => KEPT.test(s.sql))) await saveState(d);
      return out;
    } catch (e) {
      d.exec("ROLLBACK");
      throw e;
    }
  },
  async exec(sql: string) {
    (await open()).exec(sql);
    return { count: 1, duration: 0 };
  },
} as unknown as D1Database;
