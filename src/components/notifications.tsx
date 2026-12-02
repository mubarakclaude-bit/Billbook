"use client";

import { useEffect, useState, useTransition } from "react";
import { removePushAction, saveNotifyAction, savePushAction, testPushAction } from "@/lib/actions";
import { NOTIFY_KINDS } from "@/lib/notify-kinds";

export type State = "checking" | "unsupported" | "iphone-install" | "blocked" | "off" | "on";

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const plain = atob(base64url.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((base64url.length + 3) % 4));
  return Uint8Array.from(plain, (c) => c.charCodeAt(0));
}

/**
 * Notifications on this phone: when a calculator user saves, and each morning what is left to collect.
 * On an iPhone they work only once CurtainDesk is added to the Home Screen and opened from there.
 */
/** Asks the phone for permission and signs it up. Shared by the switch here and the prompt on Home. */
export async function enablePush(publicKey: string): Promise<"blocked" | "off" | { ok?: string; error?: string }> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";
  await navigator.serviceWorker.register("/sw.js");
  const registration = await navigator.serviceWorker.ready;
  const sub =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
  return savePushAction(sub.toJSON());
}

/** Works out whether this phone can have notifications and whether they are on. */
export async function pushState(): Promise<State> {
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const installed = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return iphone && !installed ? "iphone-install" : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ? "on" : "off";
}

function Switch({ on, label, busy, onClick, small }: { on: boolean; label: string; busy?: boolean; onClick: () => void; small?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={busy}
      onClick={onClick}
      className={`relative shrink-0 cursor-pointer rounded-full transition ${small ? "h-7 w-11" : "h-8 w-13"} ${on ? "bg-good" : "bg-[#d1d1d6]"}`}
    >
      <span className={`absolute top-1 rounded-full bg-white shadow transition-all ${small ? "h-5 w-5" : "h-6 w-6"} ${on ? (small ? "left-5" : "left-6") : "left-1"}`} />
    </button>
  );
}

export function Notifications({ publicKey, off: savedOff }: { publicKey: string; off: string[] }) {
  const [state, setState] = useState<State>("checking");
  const [off, setOff] = useState(savedOff);
  const [, saving] = useTransition();

  function toggle(kind: string) {
    const next = off.includes(kind) ? off.filter((k) => k !== kind) : [...off, kind];
    setOff(next);
    saving(() => saveNotifyAction(next));
  }
  const [message, setMessage] = useState<{ ok?: string; error?: string }>({});
  const [busy, start] = useTransition();

  useEffect(() => {
    pushState().then(setState, () => setState("unsupported"));
  }, []);

  function turnOn() {
    setMessage({});
    start(async () => {
      try {
        const result = await enablePush(publicKey);
        if (result === "blocked" || result === "off") return setState(result);
        setMessage(result);
        if (!result.error) setState("on");
      } catch {
        setMessage({ error: "Could not turn them on. Check your internet and try again." });
      }
    });
  }

  function turnOff() {
    setMessage({});
    start(async () => {
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        const sub = await registration?.pushManager.getSubscription();
        if (sub) {
          await removePushAction(sub.endpoint);
          await sub.unsubscribe();
        }
        setState("off");
      } catch {
        setMessage({ error: "Could not turn them off. Try again." });
      }
    });
  }

  if (!publicKey || state === "checking") return null;
  return (
    <section className="card space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Notifications on this phone</h2>
          <p className="text-sm text-muted">Money to collect, follow-ups, stock, the day&apos;s entries and more. Pick what you want below.</p>
        </div>
        {(state === "on" || state === "off") && (
          <Switch on={state === "on"} label="Notifications on this phone" busy={busy} onClick={state === "on" ? turnOff : turnOn} />
        )}
      </div>
      {state === "iphone-install" && (
        <p className="rounded-xl bg-soft px-3 py-2.5 text-sm">
          On an iPhone: tap the Share button in Safari, then <strong>Add to Home Screen</strong>. Open CurtainDesk from the Home Screen and turn this on here.
        </p>
      )}
      {state === "unsupported" && <p className="text-sm text-muted">This browser cannot show notifications. Use Chrome on Android, or CurtainDesk added to an iPhone&apos;s Home Screen.</p>}
      {state === "blocked" && <p className="text-sm text-muted">Notifications are blocked for CurtainDesk. Allow them in the phone&apos;s settings for this site, then come back.</p>}
      {state === "on" && (
        <ul className="divide-y divide-line">
          {NOTIFY_KINDS.map(([kind, label, hint]) => (
            <li key={kind} className="flex items-center justify-between gap-3 py-2.5">
              <div>
                <div className="text-[15px] font-medium">{label}</div>
                <div className="text-sm text-muted">{hint}</div>
              </div>
              <Switch small on={!off.includes(kind)} label={label} onClick={() => toggle(kind)} />
            </li>
          ))}
        </ul>
      )}
      {state === "on" && (
        <button
          type="button"
          className="link text-sm"
          disabled={busy}
          onClick={() => start(async () => setMessage(await testPushAction().catch(() => ({ error: "Could not send. Check your internet." }))))}
        >
          Send a test notification
        </button>
      )}
      {message.ok && <p className="text-sm font-medium text-good" role="status">{message.ok}</p>}
      {message.error && <p className="text-sm font-medium text-brand-dark" role="alert">{message.error}</p>}
    </section>
  );
}

/** The on/off switch alone, for the Notifications section in More. */
export function PushToggle({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<State>("checking");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  useEffect(() => {
    pushState().then(setState, () => setState("unsupported"));
  }, []);
  if (!publicKey || state === "checking") return null;
  const on = state === "on";
  function flip() {
    setError("");
    start(async () => {
      try {
        if (on) {
          const registration = await navigator.serviceWorker.getRegistration();
          const sub = await registration?.pushManager.getSubscription();
          if (sub) {
            await removePushAction(sub.endpoint);
            await sub.unsubscribe();
          }
          return setState("off");
        }
        const result = await enablePush(publicKey);
        if (result === "blocked" || result === "off") return setState(result);
        if (result.error) return setError(result.error);
        setState("on");
      } catch {
        setError("Could not change it. Check your internet and try again.");
      }
    });
  }
  const hint =
    state === "blocked" ? "Blocked. Allow notifications for this site in the phone's settings."
    : state === "iphone-install" ? "On iPhone: Share → Add to Home Screen, then open CurtainDesk from there."
    : state === "unsupported" ? "This browser cannot show notifications."
    : on ? "On for this phone" : "Off for this phone";
  return (
    <div className="card space-y-1">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="font-semibold">Notifications on this phone</div>
          <div className="text-sm text-muted">{hint}</div>
        </div>
        {(state === "on" || state === "off") && <Switch on={on} label="Notifications on this phone" busy={busy} onClick={flip} />}
      </div>
      {error && <p className="text-sm font-medium text-brand-dark" role="alert">{error}</p>}
    </div>
  );
}
