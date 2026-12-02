"use client";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { enablePush, pushState, type State } from "@/components/notifications";
import { haptic } from "@/lib/haptics";

const LATER = "curtaindesk-notify-later";

/**
 * A card on Home asking to turn notifications on, shown until they are on.
 * "Not now" hides it on this phone for a week.
 */
export function NotifyPrompt({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<State | "hidden">("hidden");
  const [error, setError] = useState("");
  const [busy, start] = useTransition();

  useEffect(() => {
    let later = 0;
    try {
      later = Number(localStorage.getItem(LATER)) || 0;
    } catch {}
    if (Date.now() < later) return;
    pushState().then((s) => setState(s === "on" || s === "unsupported" ? "hidden" : s), () => {});
  }, []);

  if (!publicKey || state === "hidden" || state === "checking") return null;

  function notNow() {
    try {
      localStorage.setItem(LATER, String(Date.now() + 7 * 86_400_000));
    } catch {}
    setState("hidden");
  }

  function turnOn() {
    haptic("tap");
    setError("");
    start(async () => {
      try {
        const result = await enablePush(publicKey);
        if (result === "blocked") return setState("blocked");
        if (result === "off") return;
        if (result.error) return setError(result.error);
        haptic("success");
        setState("hidden");
      } catch {
        setError("Could not turn them on. Check your internet and try again.");
      }
    });
  }

  return (
    <section className="card space-y-3 border border-brand/20 bg-blush">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand text-lg text-white" aria-hidden>🔔</span>
        <div>
          <h2 className="font-semibold">Turn on notifications</h2>
          <p className="text-sm text-muted">Get told about money to collect, payments received, estimates waiting and low stock, right on this phone.</p>
        </div>
      </div>
      {state === "iphone-install" && (
        <p className="rounded-xl bg-white px-3 py-2.5 text-sm">
          On iPhone: tap <strong>Share</strong> in Safari, then <strong>Add to Home Screen</strong>. Open CurtainDesk from there and tap Turn on.
        </p>
      )}
      {state === "blocked" && <p className="rounded-xl bg-white px-3 py-2.5 text-sm">Notifications are blocked. Allow them for this site in the browser or phone settings, then come back.</p>}
      {error && <p className="text-sm font-medium text-brand-dark" role="alert">{error}</p>}
      <div className="flex gap-2">
        {state === "off" && (
          <button type="button" className="btn btn-primary flex-1" disabled={busy} onClick={turnOn}>
            {busy ? "Turning on…" : "Turn on"}
          </button>
        )}
        {state !== "off" && <Link href="/notifications" className="btn flex-1">Open Notifications</Link>}
        <button type="button" className="btn btn-quiet" onClick={notNow}>Not now</button>
      </div>
    </section>
  );
}
