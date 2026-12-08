import { PhotoThumb } from "@/components/photo";
import { qtyOn } from "@/lib/features";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { ActionForm, Submit } from "@/components/forms";
import { stageOf } from "@/components/rows";
import { AddJobExpense } from "@/components/job-costs";
import { deleteEstimateAction, deleteExpenseAction, recordStockUseAction, removeUseAction, setEstimateStatusAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { showDate, today } from "@/lib/dates";
import { all } from "@/lib/db";
import { getCustomerOf, getEstimate, getLines } from "@/lib/estimates";
import { fmtQty, rs } from "@/lib/money";
import { customerLabel, getSettings } from "@/lib/settings";
import { stockList } from "@/lib/stock";

type Bill = { id: number; seq: number; bill_date: string; amount: number; method: string; status: string };

type Used = { id: number; move_date: string; qty: number; unit_price: number; name: string; unit: string };
type Spent = { id: number; exp_date: string; category: string; description: string; amount: number };

const STEPS = ["Estimate", "Agreed", "Paid"];

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const [s, showQty] = await Promise.all([getSettings(), qtyOn()]);
  const id = Number((await params).id);
  const [estimate, customer, lines, bills, used, spent, stock] = await Promise.all([
    getEstimate(id),
    getCustomerOf(id),
    getLines(id),
    all<Bill>("SELECT id, seq, bill_date, amount, method, status FROM bills WHERE estimate_id = ? ORDER BY seq", id),
    // What this job took from stock, and the expenses tagged to it. A record only: never printed, never added to Money out twice.
    all<Used>(
      `SELECT m.id, m.move_date, -m.qty AS qty, m.unit_price, s.name, s.unit FROM stock_moves m JOIN stock s ON s.id = m.stock_id
       WHERE m.estimate_id = ? AND m.kind = 'use' ORDER BY m.id`,
      id,
    ),
    all<Spent>("SELECT id, exp_date, category, description, amount FROM expenses WHERE estimate_id = ? ORDER BY id", id),
    stockList(),
  ]);
  if (!estimate) notFound();
  const number = `${s.quote_prefix}${estimate.seq}`;
  const billed = bills.filter((bill) => bill.status === "active").reduce((sum, bill) => sum + bill.amount, 0);
  const balance = estimate.total - billed;
  const stage = stageOf(estimate.status, estimate.total, billed);
  const cancelled = stage === "cancelled";
  const step = stage === "paid" ? 2 : stage === "waiting" || cancelled ? 0 : 1;
  const money = (minor: number) => rs(minor, s.currency);
  const jobCost = used.reduce((sum, u) => sum + Math.round(u.qty * u.unit_price), 0) + spent.reduce((sum, e) => sum + e.amount, 0);
  // Cloth on the estimate that is in stock and not yet recorded as used: offered as one-tap entries
  const suggestions = lines.flatMap((line) => {
    const item = stock.find((st) => st.name.toLowerCase() === line.description.toLowerCase());
    return item && !used.some((u) => u.name.toLowerCase() === item.name.toLowerCase()) ? [{ item, qty: line.qty }] : [];
  });

  return (
    <div className="space-y-6">
      <header>
        <BackLink href="/estimates">Estimates</BackLink>
        <h1 className="h1 mt-1">{customer ? customerLabel(customer) : "Estimate"}</h1>
        <p className="mt-1 text-muted">
          Estimate {number} · {showDate(estimate.est_date)}
          {customer?.phone && <> · <a href={`tel:${customer.phone}`} className="underline underline-offset-2">{customer.phone}</a></>}
        </p>
      </header>

      {/* Where the job stands, and its money, in one glance */}
      <section className="card space-y-5">
        {cancelled ? (
          <p className="font-semibold text-muted">This estimate is cancelled.</p>
        ) : (
          <ol className="grid grid-cols-3 gap-2 text-center text-xs font-semibold">
            {STEPS.map((label, i) => (
              <li key={label} className={i <= step ? "text-ink" : "text-[#8e8e93]"}>
                <div className={`mb-2 h-1.5 rounded-full ${i <= step ? (step === 2 ? "bg-good" : "bg-ink") : "bg-soft"}`} />
                {label}
              </li>
            ))}
          </ol>
        )}
        <div>
          <div className="text-sm text-muted">{stage === "paid" ? "Paid in full" : stage === "waiting" || cancelled ? "Estimate total" : "Balance to collect"}</div>
          <div className={`text-4xl font-bold tracking-[-0.02em] tabular-nums ${stage === "paid" ? "text-good" : balance > 0 && step === 1 ? "text-wait" : ""}`}>
            {money(stage === "agreed" || stage === "part" ? balance : estimate.total)}
          </div>
          {step > 0 && (
            <div className="mt-1 text-sm text-muted">
              Received <span className="font-semibold text-ink tabular-nums">{money(billed)}</span> of <span className="tabular-nums">{money(estimate.total)}</span>
            </div>
          )}
        </div>
        {step > 0 && <div className="meter"><span style={{ width: `${Math.round((billed / estimate.total) * 100)}%` }} /></div>}
        {stage === "paid" && (
          <Link href={`/estimates/${estimate.id}/statement`} className="link inline-block text-sm">Zero-balance statement</Link>
        )}

        {!cancelled && balance > 0 && (
          <Link href={`/estimates/${estimate.id}/bill`} className="btn btn-primary w-full py-3.5 text-base">
            {stage === "waiting" ? "Customer agreed · Raise a bill" : "Raise a bill"}
          </Link>
        )}
        {stage === "waiting" && (
          <ActionForm action={setEstimateStatusAction} className="text-center">
            <input type="hidden" name="id" value={estimate.id} />
            <input type="hidden" name="status" value="confirmed" />
            <Submit className="link text-sm">Agreed, but no money received yet</Submit>
          </ActionForm>
        )}
      </section>

      <section className="scroll-row print:hidden">
        <Link className="btn shrink-0" href={`/estimates/${estimate.id}/doc`}>View and send estimate</Link>
        {!cancelled && <Link className="btn btn-quiet shrink-0" href={`/estimates/${estimate.id}/edit`}>Edit</Link>}
      </section>

      {/* The story of the job, oldest first */}
      <section className="card">
        <h2 className="h2 mb-4">Timeline</h2>
        <ol className="relative space-y-5 border-l border-line pl-6">
          <li className="relative">
            <span className="absolute top-1.5 -left-[1.6875rem] h-2.5 w-2.5 rounded-full bg-ink ring-4 ring-white" />
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-semibold">Estimate given</span>
              <span className="font-semibold tabular-nums">{money(estimate.total)}</span>
            </div>
            <div className="text-sm text-muted">{showDate(estimate.est_date)}</div>
          </li>
          {bills.map((bill) => (
            <li key={bill.id} className="relative">
              <span className={`absolute top-1.5 -left-[1.6875rem] h-2.5 w-2.5 rounded-full ring-4 ring-white ${bill.status === "cancelled" ? "bg-[#aeaeb2]" : "bg-good"}`} />
              <Link href={`/bills/${bill.id}`} className="flex items-baseline justify-between gap-3">
                <span className="font-semibold underline underline-offset-2">Bill {s.bill_prefix}{bill.seq}</span>
                <span className={`font-semibold tabular-nums ${bill.status === "cancelled" ? "text-muted line-through" : "text-good"}`}>+ {money(bill.amount)}</span>
              </Link>
              <div className="text-sm text-muted">{showDate(bill.bill_date)} · {bill.method}{bill.status === "cancelled" && " · Cancelled"}</div>
            </li>
          ))}
          {!cancelled && (
            <li className="relative">
              <span className={`absolute top-1.5 -left-[1.6875rem] h-2.5 w-2.5 rounded-full ring-4 ring-white ${balance > 0 ? "border-2 border-[#aeaeb2] bg-white" : "bg-good"}`} />
              <div className="flex items-baseline justify-between gap-3">
                <span className={balance > 0 ? "text-muted" : "font-semibold text-good"}>{balance > 0 ? (step === 0 ? "Waiting for the customer to agree" : "Still to collect") : "Paid in full"}</span>
                {balance > 0 && step > 0 && <span className="font-semibold text-wait tabular-nums">{money(balance)}</span>}
              </div>
            </li>
          )}
        </ol>
      </section>

      {/* For his eyes only: what the job cost him. Not on the estimate or any bill. */}
      {!cancelled && (
        <section className="card space-y-4">
          <div>
            <h2 className="h2">Expenses on this job</h2>
            <p className="text-sm text-muted">Your own record. The customer never sees this.</p>
          </div>
          {(used.length > 0 || spent.length > 0) && (
            <div>
              {used.map((u) => (
                <div key={`u${u.id}`} className="flex items-center justify-between gap-3 border-b border-line py-2.5">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{u.name}</div>
                    <div className="text-sm text-muted tabular-nums">From stock · {fmtQty(u.qty)} {u.unit} × {money(u.unit_price)}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-semibold tabular-nums">{money(Math.round(u.qty * u.unit_price))}</div>
                    <form action={removeUseAction}>
                      <input type="hidden" name="id" value={u.id} />
                      <Submit className="cursor-pointer text-xs text-muted underline" confirm={`Remove ${u.name} from this job? It goes back into stock.`}>Remove</Submit>
                    </form>
                  </div>
                </div>
              ))}
              {spent.map((e) => (
                <div key={`e${e.id}`} className="flex items-center justify-between gap-3 border-b border-line py-2.5">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{e.category || e.description || "Expense"}</div>
                    <div className="truncate text-sm text-muted">Paid · in Money out · {showDate(e.exp_date)}{e.category && e.description && ` · ${e.description}`}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-semibold tabular-nums">{money(e.amount)}</div>
                    <form action={deleteExpenseAction}>
                      <input type="hidden" name="id" value={e.id} />
                      <Submit className="cursor-pointer text-xs text-muted underline" confirm="Delete this expense? It is also removed from Money out.">Delete</Submit>
                    </form>
                  </div>
                </div>
              ))}
              <div className="grid grid-cols-3 gap-2 pt-3 text-center">
                <div><div className="text-xs text-muted">Estimate</div><div className="font-semibold tabular-nums">{money(estimate.total)}</div></div>
                <div><div className="text-xs text-muted">Expenses</div><div className="font-semibold tabular-nums">{money(jobCost)}</div></div>
                <div><div className="text-xs text-muted">Left</div><div className={`font-bold tabular-nums ${estimate.total - jobCost < 0 ? "text-brand-dark" : "text-good"}`}>{money(estimate.total - jobCost)}</div></div>
              </div>
            </div>
          )}
          {suggestions.length > 0 && (
            <div className="space-y-2">
              {suggestions.map(({ item, qty }) => (
                <ActionForm key={item.id} action={recordStockUseAction}>
                  <input type="hidden" name="estimate_id" value={estimate.id} />
                  <input type="hidden" name="stock_id" value={item.id} />
                  <input type="hidden" name="qty" value={qty} />
                  <Submit className="chip w-full justify-between bg-soft">
                    <span className="truncate">Use {fmtQty(qty)} {item.unit} of {item.name}</span>
                    <span className="shrink-0 text-muted">{fmtQty(item.on_hand)} in stock</span>
                  </Submit>
                </ActionForm>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <AddJobExpense estimateId={estimate.id} stock={stock} currency={s.currency} today={today(s.timezone)} />
          </div>
        </section>
      )}

      <section className="card">
        <h2 className="h2 mb-2">What is in it</h2>
        {lines.map((line, i) => (
          <div key={i} className="flex items-start gap-3 border-b border-line py-3 last:border-0">
            <div className="min-w-0 flex-1">
              <div className="font-medium">{line.description}</div>
              {line.photo_src && <PhotoThumb src={line.photo_src} name={line.description} className="my-2 w-36" />}
              <div className="text-sm text-muted tabular-nums">
                {showQty ? `${fmtQty(line.qty)} ${line.unit} × ${money(line.rate)}${line.note ? ` · ${line.note}` : ""}` : line.note}
              </div>
            </div>
            <div className="shrink-0 font-semibold tabular-nums">{money(line.amount)}</div>
          </div>
        ))}
        {(estimate.discount > 0 || estimate.tax_amount > 0) && (
          <div className="space-y-1 pt-3 text-sm text-muted">
            {estimate.discount > 0 && <div className="flex justify-between"><span>Discount</span><span className="tabular-nums">− {money(estimate.discount)}</span></div>}
            {estimate.tax_amount > 0 && <div className="flex justify-between"><span>{estimate.tax_name} {estimate.tax_rate}%</span><span className="tabular-nums">{money(estimate.tax_amount)}</span></div>}
          </div>
        )}
      </section>

      {cancelled && bills.length === 0 && (
        <ActionForm action={deleteEstimateAction} className="print:hidden">
          <input type="hidden" name="id" value={estimate.id} />
          <Submit className="link text-sm text-brand-dark" confirm={`Delete estimate ${number} for good? This cannot be undone.`}>
            Delete this estimate for good
          </Submit>
        </ActionForm>
      )}

      {billed === 0 && (
        <ActionForm action={setEstimateStatusAction} className="print:hidden">
          <input type="hidden" name="id" value={estimate.id} />
          {cancelled ? (
            <>
              <input type="hidden" name="status" value="open" />
              <Submit className="link text-sm">Restore this estimate</Submit>
            </>
          ) : (
            <>
              <input type="hidden" name="status" value="cancelled" />
              <Submit className="link text-sm text-muted" confirm={`Cancel estimate ${number}? It stays in the records but is no longer counted.`}>
                Cancel this estimate
              </Submit>
            </>
          )}
        </ActionForm>
      )}
    </div>
  );
}
