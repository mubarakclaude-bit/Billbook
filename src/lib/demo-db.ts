// Demo mode: a small SQLite database kept in the server's memory, filled with made-up data on first use.
// It answers the same calls as Cloudflare D1, so the rest of the app does not know the difference.
// Nothing is saved anywhere: when the server restarts, the sample data comes back and changes are gone.
import { SEED } from "./demo-seed";

type Param = string | number | null;
type SqlDb = {
  run(sql: string, params?: Param[]): void;
  exec(sql: string): unknown;
  prepare(sql: string): { bind(p: Param[]): void; step(): boolean; getAsObject(): Record<string, unknown>; free(): void };
  getRowsModified(): number;
};

// worker.ts loads the SQLite engine once and hands it over here (importing it here would put a second copy in the bundle)
const g = globalThis as unknown as { __demoDb?: Promise<SqlDb>; __initSqlJs?: () => Promise<{ Database: new () => SqlDb }> };

function open(): Promise<SqlDb> {
  g.__demoDb ??= (async () => {
    const SQL = await g.__initSqlJs!();
    const d = new SQL.Database();
    d.exec("PRAGMA foreign_keys = ON");
    d.exec(SEED);
    return d;
  })();
  return g.__demoDb;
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
    return this.exec<unknown>(await open());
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
