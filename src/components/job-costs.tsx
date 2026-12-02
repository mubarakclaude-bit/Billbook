"use client";

import { useActionState, useState } from "react";
import { BottomSheet } from "@/components/bottom-sheet";
import { Message } from "@/components/forms";
import { addExpenseAction, recordStockUseAction } from "@/lib/actions";
import { fmtQty, rs } from "@/lib/money";
import type { StockItem } from "@/lib/stock";

/**
 * Adds a cost to a job. Something from stock was paid for when it was bought, so it is only
 * recorded against the job. Anything else is new money spent, so it also goes to Money out.
 */
export function AddJobExpense({ estimateId, stock, currency, today }: { estimateId: number; stock: StockItem[]; currency: string; today: string }) {
  const [open, setOpen] = useState(false);
  const [other, setOther] = useState(false);
  const [paid, paidAction, paying] = useActionState(async (previous: { error?: string; ok?: string }, form: FormData) => {
    const result = await addExpenseAction(previous, form);
    if (result.ok) {
      setOther(false);
      setOpen(false);
    }
    return result;
  }, {});
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<StockItem | null>(null);
  const [qty, setQty] = useState("");
  const [state, action, pending] = useActionState(async (previous: { error?: string; ok?: string }, form: FormData) => {
    const result = await recordStockUseAction(previous, form);
    if (result.ok) {
      setPicked(null);
      setQty("");
      setSearch("");
      // A warning (stock below zero) stays on screen; a plain success closes the panel
      if (result.ok === "Recorded.") setOpen(false);
    }
    return result;
  }, {});

  const wanted = search.trim().toLowerCase();
  const shown = stock.filter((item) => item.name.toLowerCase().includes(wanted));
  const amount = Number(qty) > 0 && picked ? Math.round(Number(qty) * picked.last_price) : 0;
  const short = picked && Number(qty) > picked.on_hand;

  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>Add an expense</button>
      {open && (
        <BottomSheet
          title={picked ? picked.name : other ? "Not in stock" : "Add an expense"}
          onClose={() => {
            setOpen(false);
            setPicked(null);
            setOther(false);
          }}
        >
          {other ? (
            <form action={paidAction} className="space-y-3">
              <input type="hidden" name="estimate_id" value={estimateId} />
              <input type="hidden" name="exp_date" value={today} />
              <p className="text-sm text-muted">Travel, tea, labour, or anything bought just for this job. It is added to Money out as well.</p>
              <label className="block">
                <span className="label">What was it</span>
                <input className="input" name="category" maxLength={50} required autoFocus autoComplete="off" placeholder="Travel" />
              </label>
              <label className="block">
                <span className="label">Amount ({currency})</span>
                <input className="input" name="amount" inputMode="decimal" required autoComplete="off" placeholder="0" />
              </label>
              <Message state={paid} />
              <button type="submit" className="btn btn-primary w-full py-3.5 text-base" disabled={paying}>{paying ? "Saving…" : "Add expense"}</button>
              <button type="button" className="link mx-auto block text-sm text-muted" onClick={() => setOther(false)}>Choose from stock</button>
            </form>
          ) : !picked ? (
            <>
              <Message state={state} />
              <button type="button" className="mt-1 flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-2.5 text-left text-white" onClick={() => setOther(true)}>
                <span className="font-medium">Something not in stock</span>
                <span className="shrink-0 text-sm text-white/70">Goes to Money out</span>
              </button>
              <p className="mt-4 mb-1 text-sm text-muted">From stock: already paid for, so not counted again</p>
              <input className="input rounded-full" type="search" placeholder="Search stock" aria-label="Search stock" value={search} onChange={(e) => setSearch(e.target.value)} />
              <div className="mt-2 max-h-[50dvh] space-y-1.5 overflow-y-auto">
                {stock.length === 0 && <p className="py-6 text-center text-sm text-muted">Nothing in stock yet. Things you buy from the Stock tab show here.</p>}
                {shown.map((item) => (
                  <button key={item.id} type="button" className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-white px-4 py-2.5 text-left" onClick={() => setPicked(item)}>
                    <span className="min-w-0 truncate font-medium">{item.name}</span>
                    <span className={`shrink-0 text-sm tabular-nums ${item.on_hand <= 0 ? "text-wait" : "text-muted"}`}>{fmtQty(item.on_hand)} {item.unit}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <form action={action}>
              <input type="hidden" name="estimate_id" value={estimateId} />
              <input type="hidden" name="stock_id" value={picked.id} />
              <div className="py-2 text-center">
                <label className="flex items-baseline justify-center gap-2">
                  <input
                    className="min-w-0 bg-transparent text-right text-[2.75rem] leading-tight font-bold tracking-[-0.02em] tabular-nums outline-none placeholder:text-[#c7c7cc]"
                    style={{ width: `${Math.max(qty.length, 1) + 0.5}ch` }}
                    name="qty"
                    inputMode="decimal"
                    autoComplete="off"
                    autoFocus
                    aria-label="How much was used"
                    placeholder="0"
                    value={qty}
                    onChange={(e) => setQty(e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1"))}
                  />
                  <span className="text-lg text-muted">{picked.unit}</span>
                </label>
                <div className={`mt-1 text-sm tabular-nums ${short ? "font-medium text-wait" : "text-muted"}`}>
                  {short ? `Only ${fmtQty(picked.on_hand)} ${picked.unit} shown in stock. You can still record it.` : `${fmtQty(picked.on_hand)} ${picked.unit} in stock`}
                  {amount > 0 && <> · costs {rs(amount, currency)}</>}
                </div>
              </div>
              <Message state={state} />
              <button type="submit" className="btn btn-primary mt-2 w-full py-3.5 text-base" disabled={pending || !(Number(qty) > 0)}>
                {pending ? "Saving…" : "Record as used"}
              </button>
              <button type="button" className="link mx-auto mt-3 block text-sm text-muted" onClick={() => setPicked(null)}>Choose something else</button>
            </form>
          )}
        </BottomSheet>
      )}
    </>
  );
}
