"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useKeyboardInset } from "@/components/bottom-sheet";
import { raiseBillAction } from "@/lib/actions";
import { haptic } from "@/lib/haptics";
import { parseMoney, rs, toMajor } from "@/lib/money";

const METHODS = ["Cash", "UPI", "Bank transfer", "Cheque"];

function isRedirect(problem: unknown): boolean {
  return typeof problem === "object" && problem !== null && String((problem as { digest?: unknown }).digest ?? "").startsWith("NEXT_REDIRECT");
}

/** Raising a bill is one question: how much money came in. The amount is the screen; the rest has sensible defaults. */
export function BillForm({
  estimateId,
  customer,
  total,
  balance,
  currency,
  today,
}: {
  estimateId: number;
  customer: string;
  total: number;
  balance: number;
  currency: string;
  today: string;
}) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState(METHODS[0]);
  const [date, setDate] = useState(today);
  const [error, setError] = useState("");
  // Set when the same bill was raised a moment ago: he is asked before a second one is made
  const [repeat, setRepeat] = useState<{ text: string; href?: string; ask: boolean } | null>(null);
  const [saving, startSaving] = useTransition();

  const keyboard = useKeyboardInset();
  const value = parseMoney(amount) ?? 0;
  const over = value > balance;
  const ready = value > 0 && !over && !saving;
  const half = Math.round(total / 2 / 100) * 100;
  function pick(minor: number) {
    setAmount(toMajor(minor).replace(/\.00$/, ""));
    setRepeat(null);
  }
  function raise(again = false) {
    if (!ready) return;
    setError("");
    setRepeat(null);
    const form = new FormData();
    if (again) form.set("again", "1");
    form.set("estimate_id", String(estimateId));
    form.set("amount", amount);
    form.set("bill_date", date);
    form.set("method", method);
    haptic("tap");
    startSaving(async () => {
      try {
        const result = await raiseBillAction({}, form);
        if (result?.confirm || result?.error) haptic("error");
        if (result?.confirm) setRepeat({ text: result.confirm, href: result.href, ask: true });
        else if (result?.error && result.href) setRepeat({ text: result.error, href: result.href, ask: false });
        else if (result?.error) setError(result.error);
      } catch (problem) {
        if (isRedirect(problem)) {
          haptic("success");
          throw problem;
        }
        haptic("error");
        setError("Not saved. Check your internet and try again.");
      }
    });
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4">
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3">
        <div className="min-w-0">
          <div className="text-xs text-muted">Received from</div>
          <div className="truncate font-semibold">{customer}</div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-xs text-muted">Balance</div>
          <div className="font-semibold text-wait tabular-nums">{rs(balance, currency)}</div>
        </div>
      </div>

      {/* A real text box, so the phone's own number keyboard comes up */}
      <div className="py-2 text-center">
        <label className="flex items-baseline justify-center text-[2.75rem] leading-tight font-bold tracking-[-0.02em]">
          <span aria-hidden>{currency}</span>
          <input
            className="w-[7ch] min-w-0 bg-transparent text-left tabular-nums outline-none placeholder:text-[#c7c7cc]"
            style={{ width: `${Math.max(amount.length, 1) + 0.5}ch` }}
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
            autoFocus
            aria-label="Amount received"
            placeholder="0"
            value={amount}
            onChange={(e) => {
              // Digits and one decimal point only, whatever the keyboard offers
              const cleaned = e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1");
              setAmount(cleaned.slice(0, 10));
              setRepeat(null);
            }}
            onKeyDown={(e) => e.key === "Enter" && !repeat && raise()}
          />
        </label>
        <div className={`mt-1 h-5 text-sm ${over || error ? "font-medium text-wait" : "text-muted"}`} role={over || error ? "alert" : undefined}>
          {error || (over ? "That is more than the balance" : value > 0 ? `${rs(value, currency)} received · balance after this: ${rs(balance - value, currency)}` : "Type the amount you received")}
        </div>
      </div>

      <div className="flex flex-wrap justify-center gap-2">
        {half > 0 && half < balance && (
          <button type="button" className="chip" onClick={() => pick(half)}>
            Half · {rs(half, currency)}
          </button>
        )}
        <button type="button" className="chip" onClick={() => pick(balance)}>
          {balance === total ? "Full amount" : "Full balance"}
        </button>
      </div>

      <div className="flex rounded-full bg-soft p-1" role="radiogroup" aria-label="Paid by">
        {METHODS.map((name) => (
          <button
            key={name}
            type="button"
            role="radio"
            aria-checked={method === name}
            className={`min-h-10 flex-1 cursor-pointer rounded-full text-sm font-semibold whitespace-nowrap ${method === name ? "bg-white text-ink" : "text-muted"}`}
            onClick={() => setMethod(name)}
          >
            {name === "Bank transfer" ? "Bank" : name}
          </button>
        ))}
      </div>

      <label className="mx-auto flex items-center gap-2 text-sm text-muted">
        Date
        <input className="rounded-full bg-white px-3 py-1.5 text-sm text-ink" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value || today)} />
      </label>

      {repeat ? (
        <div className="sticky z-10 rounded-[1.75rem] bg-wait-soft p-4" style={{ bottom: keyboard + 16 }} role="alert">
          <p className="text-sm font-medium text-wait">{repeat.text}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {repeat.href && <Link href={repeat.href} className="btn flex-1">Open that bill</Link>}
            {repeat.ask && (
              <button type="button" className="btn btn-primary flex-1" disabled={saving} onClick={() => raise(true)}>
                {saving ? "Saving…" : "Raise another"}
              </button>
            )}
          </div>
        </div>
      ) : (
        <button type="button" className="btn btn-primary sticky z-10 w-full py-3.5 text-base" style={{ bottom: keyboard + 16 }} disabled={!ready} onClick={() => raise()}>
          {saving ? "Saving…" : "Raise bill"}
        </button>
      )}
    </div>
  );
}
