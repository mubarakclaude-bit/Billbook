// Notifications to the owner's phone (Web Push), sent straight from the app with no outside service.
// Every phone's browser has a free push service (Google's for Android, Apple's for iPhone); the app sends each
// message to it encrypted, signed with the shop's own key pair (VAPID), as RFC 8291 and RFC 8292 describe.
// The public key is `VAPID_PUBLIC_KEY` (a plain variable); the private one is the secret `VAPID_PRIVATE_KEY`.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { db } from "./db";

export type PushMessage = { title: string; body: string; url: string };
type Sub = { id: number; endpoint: string; p256dh: string; auth: string };
type PushEnv = { VAPID_PUBLIC_KEY?: string; VAPID_PRIVATE_KEY?: string };

const enc = new TextEncoder();

function b64u(bytes: Uint8Array): string {
  let text = "";
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function unb64u(text: string): Uint8Array<ArrayBuffer> {
  const plain = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4));
  return Uint8Array.from(plain, (c) => c.charCodeAt(0));
}

function join(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

/** The message, encrypted so only that phone can read it (aes128gcm, RFC 8291). */
export async function encrypt(sub: Sub, payload: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const phoneKey = unb64u(sub.p256dh);
  const ours = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const ourPublic = new Uint8Array(await crypto.subtle.exportKey("raw", ours.publicKey) as ArrayBuffer);
  const phone = await crypto.subtle.importKey("raw", phoneKey, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: phone }, ours.privateKey, 256));
  const ikm = await hkdf(unb64u(sub.auth), shared, join(enc.encode("WebPush: info\0"), phoneKey, ourPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  // One record: the message, then 0x02 to mark the last record
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, join(payload, new Uint8Array([2]))));
  // Header: salt, record size 4096, then our public key
  return join(salt, new Uint8Array([0, 0, 16, 0, ourPublic.length]), ourPublic, sealed);
}

/** The shop's signature for one push service (VAPID, RFC 8292). */
export async function vapid(endpoint: string, publicKey: string, privateKey: string): Promise<string> {
  const pub = unb64u(publicKey);
  const key = await crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", d: privateKey, x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ext: true },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const part = (value: object) => b64u(enc.encode(JSON.stringify(value)));
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: "https://curtaindesk.billbook.workers.dev",
  })}`;
  const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(unsigned)));
  return `vapid t=${unsigned}.${b64u(signature)}, k=${publicKey}`;
}

/** Sends one message to every phone the owner turned notifications on for. Returns how many it reached. */
export async function sendToOwner(env: PushEnv, message: PushMessage): Promise<number> {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return 0;
  const { results: subs } = await db().prepare(
    "SELECT p.id, p.endpoint, p.p256dh, p.auth FROM push_subs p JOIN users u ON u.id = p.user_id WHERE u.role = 'owner'",
  ).all<Sub>();
  const payload = enc.encode(JSON.stringify(message));
  const sent = await Promise.all(
    subs.map(async (sub) => {
      try {
        const response = await fetch(sub.endpoint, {
          method: "POST",
          headers: {
            Authorization: await vapid(sub.endpoint, env.VAPID_PUBLIC_KEY!, env.VAPID_PRIVATE_KEY!),
            "Content-Encoding": "aes128gcm",
            "Content-Type": "application/octet-stream",
            TTL: String(24 * 3600),
            Urgency: "normal",
          },
          body: await encrypt(sub, payload),
        });
        // The phone turned them off or the app was removed: forget it
        if (response.status === 404 || response.status === 410) await db().prepare("DELETE FROM push_subs WHERE id = ?").bind(sub.id).run();
        return response.ok;
      } catch {
        return false;
      }
    }),
  );
  return sent.filter(Boolean).length;
}

/** From a page or action: sends in the background, so the screen never waits for it and a failure never shows. */
export function notifyOwner(message: PushMessage) {
  const { env, ctx } = getCloudflareContext();
  const sending = sendToOwner(env as unknown as PushEnv, message).catch(() => 0);
  if (ctx?.waitUntil) ctx.waitUntil(sending);
}
