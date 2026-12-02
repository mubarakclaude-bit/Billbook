import { getCloudflareContext } from "@opennextjs/cloudflare";

import { demoDb } from "./demo-db";

/** True when the app runs on made-up data kept in memory, with no database and no login. */
export function isDemo(): boolean {
  return !!(getCloudflareContext().env as { DEMO_MODE?: string }).DEMO_MODE;
}

export function db(): D1Database {
  return isDemo() ? demoDb : getCloudflareContext().env.DB;
}

type Param = string | number | null;

export async function all<T>(sql: string, ...params: Param[]): Promise<T[]> {
  const { results } = await db().prepare(sql).bind(...params).all<T>();
  return results;
}

export async function first<T>(sql: string, ...params: Param[]): Promise<T | null> {
  return db().prepare(sql).bind(...params).first<T>();
}

export async function run(sql: string, ...params: Param[]) {
  return db().prepare(sql).bind(...params).run();
}
