"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { BottomSheet } from "@/components/bottom-sheet";
import { deleteCalculationAction, duplicateCalculationAction, saveCalcRulesAction, saveCalculationAction } from "@/lib/actions";
import { DEFAULT_RULES, kindOf, linesFor, type Rounding, type Rules, type WindowRow } from "@/lib/curtain-calc";
import type { Customer, Item } from "@/lib/estimates";
import { fmt, fmtQty } from "@/lib/money";

export type Row = WindowRow;

/** A calculation saved for a customer, opened to be changed or turned into an estimate. */
export type SavedCalc = {
  id: number;
  name: string;
  place: string;
  phone: string;
  note: string;
  rows: Row[];
  /** "today", "3 days ago" */
  changed: string;
  estimateId: number | null;
  estimateSeq: number | null;
  /** The calculator user who saved it; empty when the owner did */
  savedBy?: string;
};

type Who = { name: string; place: string; phone: string; note: string };

// Bumped when the saved shape changes, so an old copy on a device is not misread
const STORE = "curtaindesk-calculator-v2";
// Bumped when the owner changes a rule, so a device that kept the old default picks up the new one
const RULES_VERSION = 2;
const ROUNDING: [Rounding, string][] = [
  ["exact", "Exact"],
  ["nearest", "Nearest whole"],
  ["half", "Up to next half"],
  ["up", "Up to next whole"],
];

type Stored = { rows: Row[]; rules: Rules; rulesVersion?: number };

export function load(): Stored | null {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "null");
  } catch {
    return null;
  }
}

/**
 * The rules this device works with. Rules changed by hand are kept, but the owner's rules of 2026-10-20
 * (at least 10 sq.ft, running feet to the nearest whole) replace the old defaults a device may still hold.
 */
export function startRules(stored: Stored | null): Rules {
  const rules = { ...DEFAULT_RULES, ...stored?.rules };
  if ((stored?.rulesVersion ?? 1) < 2) {
    rules.minArea = Math.max(Number(rules.minArea) || 0, DEFAULT_RULES.minArea);
    if (rules.feetRounding === "exact") rules.feetRounding = "nearest";
  }
  return rules;
}

/** The rules this device's calculator works with, shared by every device. */
export function deviceRules(): Rules {
  return startRules(load());
}

export default function Calculator({
  items,
  customers = [],
  currency,
  saved,
  savedCount = 0,
  owner = true,
  shopRules = null,
}: {
  items: Item[];
  customers?: Customer[];
  currency: string;
  saved?: SavedCalc;
  savedCount?: number;
  /** False for a calculator user: no estimates, only saving */
  owner?: boolean;
  /** The shop's rules, followed by everyone; null until the owner's calculator has sent them */
  shopRules?: Rules | null;
}) {
  // "Type" is one of the shop's curtain types; cloths come from its cloth list
  const measured = items.filter((item) => item.category === "curtain" && kindOf(item.unit));
  const cloths = items.filter((item) => item.category === "cloth");
  const blank = (key: number, from?: Row): Row => ({
    key,
    room: "",
    width: "",
    height: from?.height ?? "",
    unit: from?.unit ?? "in",
    count: "1",
    itemId: from?.itemId ?? String(measured[0]?.id ?? ""),
    clothId: from?.clothId ?? String(cloths[0]?.id ?? ""),
    panels: "",
  });

  const [stored] = useState(load);
  // A saved calculation opens with its own windows; otherwise the windows left on this device
  const [rows, setRows] = useState<Row[]>(() => (saved?.rows.length ? saved.rows : stored?.rows?.length ? stored.rows : [blank(1)]));
  // Everyone works with the shop's rules. Until there are any, the owner's device sends its own (below).
  const [rules, setRules] = useState<Rules>(() => shopRules ?? startRules(stored));
  const sentRules = useRef(shopRules ? JSON.stringify(shopRules) : "");
  useEffect(() => {
    if (!owner) return;
    const json = JSON.stringify(rules);
    if (json === sentRules.current) return;
    // A short wait, so typing a number sends only the finished value
    const timer = setTimeout(() => {
      sentRules.current = json;
      saveCalcRulesAction(rules).catch(() => {
        sentRules.current = "";
      });
    }, 800);
    return () => clearTimeout(timer);
  }, [rules, owner]);
  const router = useRouter();
  // What the saved calculation looked like when last saved, to tell whether there are changes to save
  const [baseline, setBaseline] = useState(() => JSON.stringify(saved?.rows ?? []));
  const [who, setWho] = useState<Who>({ name: saved?.name ?? "", place: saved?.place ?? "", phone: saved?.phone ?? "", note: saved?.note ?? "" });
  const [sheet, setSheet] = useState(false);
  const [message, setMessage] = useState<{ ok?: string; error?: string }>({});
  const [saving, startSaving] = useTransition();
  const unsaved = Boolean(saved) && JSON.stringify(rows) !== baseline;

  // Kept on this device so a half-measured house is still there after a phone call. While a saved
  // calculation is open its windows are saved on purpose, so the windows left on the device stay as they were.
  useEffect(() => {
    try {
      const draft = saved ? (load()?.rows ?? []) : rows;
      localStorage.setItem(STORE, JSON.stringify({ rows: draft, rules, rulesVersion: RULES_VERSION }));
    } catch {
      // Storage can be full or switched off; the calculator still works without it
    }
  }, [rows, rules, saved]);

  const change = (key: number, patch: Partial<Row>) => setRows((all) => all.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const rule = <K extends keyof Rules>(name: K, value: Rules[K]) => setRules((r) => ({ ...r, [name]: value }));
  // The line-building lives in curtain-calc.ts, kept apart from the screen
  const { worked, lines, total, panels } = linesFor(rows, items, rules);

  function makeEstimate() {
    const payload = lines.map((line) => ({
      description: line.item.name,
      note: line.note || line.item.note,
      qty: line.qty,
      unit: line.item.unit,
      rate: line.item.rate,
    }));
    // From a saved calculation the estimate starts with its customer, and remembers where it came from
    const from: Record<string, string> = saved ? { calc: String(saved.id), name: who.name, place: who.place, phone: who.phone } : {};
    router.push(`/estimates/new?${new URLSearchParams({ lines: JSON.stringify(payload), ...from })}`);
  }

  function save() {
    setMessage({});
    const kinds = [...new Set(worked.filter((w) => w.item && w.result).map((w) => w.item!.name))];
    const windows = worked.filter((w) => w.result).reduce((sum, w) => sum + Math.max(Math.floor(Number(w.row.count)) || 1, 1), 0);
    startSaving(async () => {
      try {
        const result = await saveCalculationAction({ id: saved?.id, ...who, rows, total, kinds, windows });
        if (result.error) return setMessage({ error: result.error });
        setSheet(false);
        if (saved) {
          setBaseline(JSON.stringify(rows));
          setMessage({ ok: result.ok });
          router.refresh();
        } else {
          // The windows now live in the saved calculation, so the device's own copy starts empty again
          try {
            localStorage.setItem(STORE, JSON.stringify({ rows: [], rules, rulesVersion: RULES_VERSION }));
          } catch {}
          if (result.href) router.replace(result.href);
        }
      } catch {
        setMessage({ error: "Not saved. Check your internet and try again." });
      }
    });
  }

  const typed = who.name.trim().toLowerCase();
  const matches = typed ? customers.filter((c) => `${c.name} ${c.place} ${c.phone}`.toLowerCase().includes(typed) && c.name.toLowerCase() !== typed).slice(0, 4) : [];

  if (measured.length === 0) {
    return <p className="card text-muted">Add a product priced per Ft or per Sq.ft under Products, and it will appear here.</p>;
  }

  return (
    <div className="space-y-6">
      {saved && (
        <section className="rounded-[1.75rem] bg-blush p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold tracking-wide text-brand-dark uppercase">Saved calculation</div>
              <div className="text-lg font-bold">{[who.name, who.place].filter(Boolean).join(", ")}</div>
              <div className="text-sm text-muted">{[who.phone, `changed ${saved.changed}`].filter(Boolean).join(" · ")}</div>
              {owner && saved.savedBy && <div className="mt-1 text-sm font-semibold">Saved by {saved.savedBy}</div>}
              {who.note && <div className="mt-1 text-sm">{who.note}</div>}
              {owner && saved.estimateId && (
                <Link href={`/estimates/${saved.estimateId}`} className="link mt-1 inline-block text-sm">Estimate {saved.estimateSeq} was made from it</Link>
              )}
            </div>
            <button type="button" className="link shrink-0 text-sm" onClick={() => setSheet(true)}>Change details</button>
          </div>
        </section>
      )}

      <section className="space-y-3">
        {worked.map(({ row, item, result }, index) => (
          <div key={row.key} className="card space-y-3 p-4">
            <div className="flex items-center gap-2">
              <input className="min-w-0 flex-1 bg-transparent font-semibold outline-none placeholder:font-normal placeholder:text-[#8e8e93]" placeholder={`Window ${index + 1}: room name`} aria-label="Room" value={row.room} onChange={(e) => change(row.key, { room: e.target.value })} />
              {rows.length > 1 && (
                <button type="button" className="cursor-pointer rounded-full p-2 text-muted hover:bg-soft hover:text-ink" aria-label="Remove window" onClick={() => setRows((all) => all.filter((r) => r.key !== row.key))}>
                  ✕
                </button>
              )}
            </div>
            <div className="grid grid-cols-[1fr_1fr_0.8fr_0.9fr] items-end gap-2">
              <label><span className="label">Width</span><input className="input px-3" inputMode="decimal" value={row.width} onChange={(e) => change(row.key, { width: e.target.value })} /></label>
              <label><span className="label">Height</span><input className="input px-3" inputMode="decimal" value={row.height} onChange={(e) => change(row.key, { height: e.target.value })} /></label>
              <label><span className="label">Qty</span><input className="input px-3" inputMode="numeric" value={row.count} onChange={(e) => change(row.key, { count: e.target.value })} /></label>
              <label>
                <span className="label">In</span>
                <select className="input px-2" aria-label="Measured in" value={row.unit} onChange={(e) => change(row.key, { unit: e.target.value === "cm" ? "cm" : "in" })}>
                  <option value="in">inch</option>
                  <option value="cm">cm</option>
                </select>
              </label>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <label>
                <span className="label">Type</span>
                <select className="input px-3" value={row.itemId} onChange={(e) => change(row.key, { itemId: e.target.value, panels: "" })}>
                  {measured.map((m) => <option key={m.id} value={m.id}>{m.name} (per {m.unit})</option>)}
                </select>
              </label>
              {Boolean(item?.needs_cloth) && (
                <label>
                  <span className="label">Cloth</span>
                  <select className="input px-3" value={row.clothId} onChange={(e) => change(row.key, { clothId: e.target.value })}>
                    <option value="">No cloth</option>
                    {cloths.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
              )}
            </div>
            {result && item && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-soft px-3 py-2 text-sm">
                {/* This window's price, worked out by the same code as the total */}
                <strong className="order-last ml-auto text-base tabular-nums">{fmt(linesFor([row], items, rules).total, currency)}</strong>
                <span><strong className="tabular-nums">{fmtQty(result.qty)}</strong> {item.unit}</span>
                {Boolean(item.needs_cloth) && (
                  <>
                    <label className="flex items-center gap-2">
                      <input className="w-16 rounded-lg border border-[#d1d1d6] bg-white px-2 py-1 text-center font-bold tabular-nums outline-none focus:border-ink" inputMode="decimal" aria-label="Panels" placeholder={fmtQty(result.panels / Math.max(Number(row.count) || 1, 1))} value={row.panels} onChange={(e) => change(row.key, { panels: e.target.value })} />
                      panels{Number(row.count) > 1 ? " each" : ""}
                    </label>
                    {row.clothId && <span><strong className="tabular-nums">{fmtQty(Math.round(result.clothMetres * 100) / 100)}</strong> m cloth</span>}
                  </>
                )}
              </div>
            )}
          </div>
        ))}
        <button type="button" className="btn w-full" onClick={() => setRows((all) => [...all, blank(Math.max(...all.map((r) => r.key)) + 1, all[all.length - 1])])}>
          + Add window
        </button>
      </section>

      {lines.length > 0 && (
        <section className="card space-y-3">
          <h2 className="h2">Total for the job</h2>
          {lines.map((line) => (
            <div key={line.item.id} className="flex items-baseline justify-between gap-3 border-b border-line pb-2 text-sm last:border-0">
              <div className="min-w-0">
                <div className="font-semibold">{line.item.name}</div>
                <div className="text-muted tabular-nums">{fmtQty(line.qty)} {line.item.unit} × {fmt(line.item.rate, currency)}</div>
              </div>
              <div className="font-semibold tabular-nums">{fmt(line.amount, currency)}</div>
            </div>
          ))}
          <div className="flex items-baseline justify-between text-lg font-bold">
            <span>Total{panels > 0 && <span className="ml-2 text-sm font-normal text-muted">{fmtQty(panels)} panels</span>}</span>
            <span className="tabular-nums">{fmt(total, currency)}</span>
          </div>
          {owner && <button type="button" className="btn btn-primary w-full py-3.5 text-base" onClick={makeEstimate}>Make an estimate with these</button>}
          {/* For a customer who has not decided yet: keep it under their name, change it later, make the estimate then */}
          <button type="button" className={`btn w-full ${owner ? "" : "btn-primary py-3.5 text-base"}`} disabled={saving || (Boolean(saved) && !unsaved)} onClick={() => (saved ? save() : setSheet(true))}>
            {saving ? "Saving…" : saved ? (unsaved ? "Save changes" : "Saved") : owner ? "Save for later" : "Save"}
          </button>
          {message.ok && <p className="text-center text-sm font-medium text-good" role="status">{message.ok}</p>}
          {message.error && !sheet && <p className="text-center text-sm font-medium text-brand-dark" role="alert">{message.error}</p>}
          {unsaved && !saving && <p className="text-center text-sm text-wait">Changes not saved yet</p>}
          {!saved && (
            <button type="button" className="link mx-auto block text-sm text-muted" onClick={() => window.confirm("Clear all windows?") && setRows([blank(1)])}>Clear all windows</button>
          )}
        </section>
      )}

      <div className="space-y-2">
        <Link href="/calculator/saved" className="flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3">
          <span className="font-semibold">Saved calculations</span>
          <span className="shrink-0 text-sm text-muted">{savedCount > 0 ? `${savedCount} saved ›` : "None yet ›"}</span>
        </Link>
        {saved && (
          <div className="flex items-center justify-between gap-3 px-1">
            <span className="flex gap-4">
              <Link href="/calculator" className="link text-sm text-muted">Start a new calculation</Link>
              <form action={duplicateCalculationAction}>
                <input type="hidden" name="id" value={saved.id} />
                <button className="link text-sm text-muted" disabled={unsaved} title={unsaved ? "Save your changes first" : undefined}>Duplicate</button>
              </form>
            </span>
            <form action={deleteCalculationAction}>
              <input type="hidden" name="id" value={saved.id} />
              <button className="link text-sm text-muted" onClick={(e) => !window.confirm(`Delete the saved calculation for ${who.name}?`) && e.preventDefault()}>Delete this one</button>
            </form>
          </div>
        )}
      </div>

      {sheet && (
        <BottomSheet title={saved ? "Customer details" : owner ? "Save for later" : "Save"} onClose={() => setSheet(false)}>
          <div className="space-y-2">
            {!saved && <p className="text-sm text-muted">{owner ? "Keep this calculation under the customer\u2019s name. You can change the sizes later and make the estimate when they decide." : "Keep this calculation under the customer\u2019s name. The shop sees it straight away."}</p>}
            <input className="input" placeholder="Customer name" aria-label="Customer name" autoComplete="off" autoFocus value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} />
            {matches.map((c) => (
              <button key={c.id} type="button" className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-white px-4 py-2 text-left text-sm" onClick={() => setWho({ ...who, name: c.name, place: c.place, phone: c.phone })}>
                <span className="truncate font-medium">{c.name}</span>
                <span className="shrink-0 text-muted">{[c.place, c.phone].filter(Boolean).join(" · ")}</span>
              </button>
            ))}
            <input className="input" placeholder="Place" aria-label="Place" value={who.place} onChange={(e) => setWho({ ...who, place: e.target.value })} />
            <input className="input" placeholder="Phone (optional)" aria-label="Phone" inputMode="tel" value={who.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} />
            <input className="input" placeholder="Note (optional), e.g. waiting for colour choice" aria-label="Note" value={who.note} onChange={(e) => setWho({ ...who, note: e.target.value })} />
            {message.error && <p className="text-sm font-medium text-brand-dark" role="alert">{message.error}</p>}
            <button type="button" className="btn btn-primary mt-2 w-full py-3.5 text-base" disabled={saving || !who.name.trim()} onClick={save}>
              {saving ? "Saving…" : saved ? "Save" : "Save calculation"}
            </button>
          </div>
        </BottomSheet>
      )}

      <details className="card">
        <summary className="cursor-pointer font-semibold">{owner ? "How it calculates (change the rules)" : "How it calculates"}</summary>
        {owner ? <p className="mt-2 text-sm text-muted">These rules are the shop&apos;s: every calculator user follows them.</p> : <p className="mt-2 text-sm text-muted">The shop sets these rules.</p>}
        {owner && <div className="mt-4 grid grid-cols-2 gap-3">
          <label><span className="label">Curtains: one panel covers (inches)</span><input className="input px-3" inputMode="decimal" value={rules.panelCoverIn} onChange={(e) => rule("panelCoverIn", Number(e.target.value) || 0)} /></label>
          <label><span className="label">Roman blinds: one panel covers (inches)</span><input className="input px-3" inputMode="decimal" value={rules.romanCoverIn} onChange={(e) => rule("romanCoverIn", Number(e.target.value) || 0)} /></label>
          <label><span className="label">Added to each panel&apos;s length (cm)</span><input className="input px-3" inputMode="decimal" value={rules.extraCm} onChange={(e) => rule("extraCm", Number(e.target.value) || 0)} /></label>
          <label><span className="label">Smallest blind charged (sq.ft)</span><input className="input px-3" inputMode="decimal" value={rules.minArea} onChange={(e) => rule("minArea", Number(e.target.value) || 0)} /></label>
          {(
            [
              ["panelRounding", "Round panels"],
              ["feetRounding", "Round running feet"],
              ["areaRounding", "Round sq.ft"],
              ["clothRounding", "Round cloth metres"],
            ] as const
          ).map(([name, label]) => (
            <label key={name}>
              <span className="label">{label}</span>
              <select className="input px-3" value={rules[name]} onChange={(e) => rule(name, e.target.value as Rounding)}>
                {ROUNDING.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
              </select>
            </label>
          ))}
        </div>}
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted">
          <li>Pleat, ripple fold and eyelet (per running foot): running feet is the window width. Panels are the width divided by what one panel covers.</li>
          <li>Roman blinds (per sq.ft): width × height for the price, and panels are the width divided by what one Roman panel covers.</li>
          <li>Cloth: panels × (window height + the added length), in metres.</li>
          <li>Running feet are rounded to the nearest whole foot: 20.4 is 20, 20.6 is 21.</li>
          <li>Blinds per sq.ft, Roman blinds too: width × height, never less than the smallest blind charged (10 sq.ft a window).</li>
        </ul>
        {owner && <button type="button" className="link mt-3 text-sm" onClick={() => setRules(DEFAULT_RULES)}>Reset the rules</button>}
      </details>
    </div>
  );
}
