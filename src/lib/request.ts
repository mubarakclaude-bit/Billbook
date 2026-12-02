import { cache } from "react";
import { cookies } from "next/headers";
import { db } from "./db";
import type { Settings } from "./settings";

export const SESSION_COOKIE = "arthouse_session";

/** Who is logged in. "owner" runs the shop; "calc" may use only the curtain calculator and Window Studio. */
export type SessionUser = { id: number; email: string; role: "owner" | "calc"; name: string; link_code: string | null };

export async function sha256(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Every page needs to know who is logged in and the shop's settings. Each database call is a trip
 * across the network, so both are fetched together, once per request.
 */
export const loadRequest = cache(async (): Promise<{ user: SessionUser | null; settings: Settings | null }> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const d = db();
  const settingsQuery = d.prepare("SELECT * FROM settings WHERE id = 1");
  if (!token) return { user: null, settings: await settingsQuery.first<Settings>() };
  const [session, settings] = await d.batch([
    d
      .prepare(
        `SELECT u.id, u.email, u.role, u.name, u.link_code FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`,
      )
      .bind(await sha256(token), Date.now()),
    settingsQuery,
  ]);
  return {
    user: (session.results[0] as SessionUser | undefined) ?? null,
    settings: (settings.results[0] as Settings | undefined) ?? null,
  };
});
