import { getCloudflareContext } from "@opennextjs/cloudflare";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { kindOn } from "./alerts";
import { first, run } from "./db";
import { notifyOwner } from "./push";
import { loadRequest, SESSION_COOKIE as COOKIE, sha256, type SessionUser } from "./request";

const SESSION_DAYS = 30;
// Kept low on purpose: Cloudflare's free plan allows about 10 ms of processing per request.
// Guessing is limited by the lockout below, not by hash cost.
const ITERATIONS = 10_000;
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

type User = {
  id: number;
  email: string;
  password_hash: string;
  salt: string;
  iterations: number;
  failed_attempts: number;
  locked_until: number;
  role: string;
  name: string;
  link_code: string | null;
  active: number;
};

function hex(bytes: ArrayBuffer | Uint8Array): string {
  return [...new Uint8Array(bytes as ArrayBuffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomHex(bytes: number): string {
  return hex(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function hashPassword(password: string, salt: string, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations },
    key,
    256,
  );
  return hex(bits);
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function hasUser(): Promise<boolean> {
  return (await first("SELECT 1 FROM users WHERE role = 'owner' LIMIT 1")) !== null;
}

export async function createUser(email: string, password: string): Promise<number> {
  const salt = randomHex(16);
  const hash = await hashPassword(password, salt, ITERATIONS);
  const result = await run(
    "INSERT INTO users (email, password_hash, salt, iterations) VALUES (?, ?, ?, ?)",
    email,
    hash,
    salt,
    ITERATIONS,
  );
  return result.meta.last_row_id;
}

export async function changePassword(userId: number, password: string) {
  const salt = randomHex(16);
  const hash = await hashPassword(password, salt, ITERATIONS);
  await run(
    "UPDATE users SET password_hash = ?, salt = ?, iterations = ? WHERE id = ?",
    hash,
    salt,
    ITERATIONS,
    userId,
  );
}

/**
 * Simple mode: when LOGIN_PIN is set (a Cloudflare secret, or `.dev.vars` locally), the login screen asks
 * only for that PIN. Remove the secret to go back to email and password.
 */
export function loginPin(): string | undefined {
  return (getCloudflareContext().env as { LOGIN_PIN?: string }).LOGIN_PIN || undefined;
}

/** Counts a wrong try and locks the login for a while after too many, so the secret cannot be guessed quickly. */
async function wrongTry(user: User, now: number) {
  const attempts = user.failed_attempts + 1;
  const lock = attempts >= MAX_ATTEMPTS;
  await run(
    "UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?",
    lock ? 0 : attempts,
    lock ? now + LOCK_MINUTES * 60_000 : 0,
    user.id,
  );
  // The owner hears at once when a login gets locked, so he knows someone tried
  if (lock) {
    const s = await first<{ notify_off: string }>("SELECT notify_off FROM settings WHERE id = 1");
    if (kindOn(s, "login")) {
      notifyOwner(
        user.role === "owner"
          ? { title: "Bill Book login locked", body: `Someone typed a wrong ${loginPin() ? "PIN" : "password"} ${MAX_ATTEMPTS} times. The login is locked for ${LOCK_MINUTES} minutes.`, url: "/more" }
          : { title: `${user.name || user.email} is locked out`, body: `${MAX_ATTEMPTS} wrong passwords on their calculator link. It opens again in ${LOCK_MINUTES} minutes.`, url: "/settings/calculator-users" },
      );
    }
  }
}

function lockedMessage(user: User, now: number): string | null {
  if (user.locked_until <= now) return null;
  return `Too many wrong tries. Try again in ${Math.ceil((user.locked_until - now) / 60_000)} minutes.`;
}

/** Returns the user id, or a message to show on the login screen. */
export async function checkLogin(email: string, password: string): Promise<number | string> {
  const wrong = "Wrong email or password.";
  const user = await first<User>("SELECT * FROM users WHERE email = ? AND role = 'owner'", email);
  if (!user) return wrong;
  const now = Date.now();
  const locked = lockedMessage(user, now);
  if (locked) return locked;
  const hash = await hashPassword(password, user.salt, user.iterations);
  if (!sameText(hash, user.password_hash)) {
    await wrongTry(user, now);
    return wrong;
  }
  await run("UPDATE users SET failed_attempts = 0, locked_until = 0 WHERE id = ?", user.id);
  return user.id;
}

/** PIN login for the shop's single user. Returns the user id, or a message to show. */
export async function checkPin(pin: string): Promise<number | string> {
  const expected = loginPin();
  if (!expected) return "PIN login is not switched on.";
  let user = await first<User>("SELECT * FROM users WHERE role = 'owner' ORDER BY id LIMIT 1");
  if (!user) {
    // No password can ever match this placeholder hash; the owner logs in by PIN only
    await run("INSERT INTO users (email, password_hash, salt, iterations) VALUES ('owner', 'pin-only', '', 1)");
    user = await first<User>("SELECT * FROM users WHERE role = 'owner' ORDER BY id LIMIT 1");
    if (!user) return "Could not create the login.";
  }
  const now = Date.now();
  const locked = lockedMessage(user, now);
  if (locked) return locked;
  if (!sameText(pin, expected)) {
    await wrongTry(user, now);
    return "Wrong PIN.";
  }
  await run("UPDATE users SET failed_attempts = 0, locked_until = 0 WHERE id = ?", user.id);
  return user.id;
}

export async function verifyPassword(userId: number, password: string): Promise<boolean> {
  const user = await first<User>("SELECT * FROM users WHERE id = ?", userId);
  if (!user) return false;
  return sameText(await hashPassword(password, user.salt, user.iterations), user.password_hash);
}

export async function startSession(userId: number) {
  const token = randomHex(32);
  const expires = Date.now() + SESSION_DAYS * 86_400_000;
  await run("DELETE FROM sessions WHERE expires_at < ?", Date.now());
  await run(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
    await sha256(token),
    userId,
    expires,
  );
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(expires),
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await run("DELETE FROM sessions WHERE token_hash = ?", await sha256(token));
  jar.delete(COOKIE);
}

export async function getUser(): Promise<SessionUser | null> {
  return (await loadRequest()).user;
}

/** Anyone logged in: the owner, or a calculator user. Only the calculator, Window Studio and their saving use this. */
export async function requireAnyUser(): Promise<SessionUser> {
  const user = await getUser();
  if (!user) redirect(loginPin() || (await hasUser()) ? "/login" : "/setup");
  return user;
}

/**
 * Every page and every action that touches shop data must call this first. Only the owner gets past it;
 * a calculator user is sent back to the calculator.
 */
export async function requireUser(): Promise<SessionUser> {
  const user = await requireAnyUser();
  if (user.role !== "owner") redirect("/calculator");
  return user;
}

// ---------- Calculator users ----------

/** A calculator user's sign-in. Returns the user id, or a message to show on their login screen. */
export async function checkCalcLogin(code: string, userName: string, password: string): Promise<number | string> {
  const wrong = "Wrong user name or password.";
  const user = await first<User>("SELECT * FROM users WHERE link_code = ? AND role = 'calc' AND active = 1", code);
  if (!user) return "This link is no longer in use. Ask the shop for a new one.";
  const now = Date.now();
  const locked = lockedMessage(user, now);
  if (locked) return locked;
  const hash = await hashPassword(password, user.salt, user.iterations);
  if (user.email !== userName.trim().toLowerCase() || !sameText(hash, user.password_hash)) {
    await wrongTry(user, now);
    return wrong;
  }
  await run("UPDATE users SET failed_attempts = 0, locked_until = 0 WHERE id = ?", user.id);
  return user.id;
}

/** Adds a calculator user with their own sign-in link. Returns an error message, or null when done. */
export async function createCalcUser(name: string, password: string): Promise<string | null> {
  const login = name.trim().toLowerCase();
  if (await first("SELECT 1 FROM users WHERE email = ?", login)) return "That user name is taken. Pick another.";
  const salt = randomHex(16);
  const hash = await hashPassword(password, salt, ITERATIONS);
  await run(
    "INSERT INTO users (email, password_hash, salt, iterations, role, name, link_code, active) VALUES (?, ?, ?, ?, 'calc', ?, ?, 1)",
    login,
    hash,
    salt,
    ITERATIONS,
    name.trim(),
    randomHex(12),
  );
  return null;
}

/** Signs a user out on every device (after removing them, or changing their password). */
export async function endSessionsOf(userId: number) {
  await run("DELETE FROM sessions WHERE user_id = ?", userId);
}

/** A fresh sign-in link; the old one stops working. */
export async function newLinkCode(userId: number) {
  await run("UPDATE users SET link_code = ? WHERE id = ? AND role = 'calc'", randomHex(12), userId);
}
