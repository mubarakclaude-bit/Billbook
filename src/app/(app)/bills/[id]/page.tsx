import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { ActionForm, PrintButton, Submit } from "@/components/forms";
import { ShareSheet } from "@/components/share-pdf";
import { SheetFooter, SheetHeader } from "@/components/sheet";
import { setBillStatusAction, updateBillAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { showDate, today } from "@/lib/dates";
import { first } from "@/lib/db";
import { getCustomer, getEstimate, getLines } from "@/lib/estimates";
import { fmt, fmtQty, rs, toMajor } from "@/lib/money";
import { customerLabel, getSettings } from "@/lib/settings";
import { rupeesInWords } from "@/lib/words";

type Bill = {
  id: number;
  seq: number;
  estimate_id: number;
  bill_date: string;
  amount: number;
  method: string;
  note: string;
  status: "active" | "cancelled";
  work: string;
  estimate_total: number;
  earlier: number;
  all_billed: number;
};

type Work = { description: string; qty: number; unit: string };

async function workOf(saved: string, estimateId: number): Promise<Work[]> {
  try {
    const parsed: unknown = JSON.parse(saved);
    if (Array.isArray(parsed) && parsed.length) return parsed as Work[];
  } catch {
    // An empty copy means the bill predates the copy; use the estimate as it is now
  }
  return getLines(estimateId);
}

export default async function BillPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  await requireUser();
  const s = await getSettings();
  const bill = await first<Bill>(
    // "earlier" is what was billed on the same estimate before this bill; "all_billed" is everything billed on it
    `SELECT b.*, (SELECT COALESCE(SUM(amount), 0) FROM bills
                  WHERE estimate_id = b.estimate_id AND status = 'active' AND seq < b.seq) AS earlier,
                 (SELECT COALESCE(SUM(amount), 0) FROM bills WHERE estimate_id = b.estimate_id AND status = 'active') AS all_billed
     FROM bills b WHERE b.id = ?`,
    Number((await params).id),
  );
  if (!bill) notFound();
  const estimate = await getEstimate(bill.estimate_id);
  if (!estimate) notFound();
  const customer = await getCustomer(estimate.customer_id);
  // What the bill covered when it was raised; bills from before that copy existed fall back to the estimate
  const total = bill.estimate_total || estimate.total;
  const lines = await workOf(bill.work, estimate.id);
  const number = `${s.bill_prefix}${bill.seq}`;
  const estimateNumber = `${s.quote_prefix}${estimate.seq}`;
  const balance = total - bill.earlier - bill.amount;
  const money = (minor: number) => fmt(minor, s.currency);
  const cancelled = bill.status === "cancelled";
  const kind =
    bill.earlier === 0 && balance <= 0 ? "Full payment" : balance <= 0 ? "Final payment" : bill.earlier === 0 ? "Advance payment" : "Part payment";

  const justRaised = Boolean((await searchParams).new) && !cancelled;

  return (
    <div className="space-y-6">
      {justRaised && (
        <section className="card text-center print:hidden" role="status">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-good-soft text-3xl text-good" aria-hidden>✓</div>
          <h1 className="mt-3 text-xl font-bold">Bill {number} raised</h1>
          <div className="mt-1 text-4xl font-bold tracking-[-0.02em] tabular-nums">{rs(bill.amount, s.currency)}</div>
          <p className="mt-1 text-sm text-muted">
            {balance > 0 ? <>Balance left: <span className="font-semibold text-wait tabular-nums">{rs(balance, s.currency)}</span></> : "This estimate is now paid in full."}
          </p>
        </section>
      )}
      <div className="space-y-3 print:hidden">
        <BackLink href={`/estimates/${estimate.id}`}>Back</BackLink>
        <div className="flex flex-wrap items-center gap-2">
          <ShareSheet sheetId="sheet" filename={`CurtainDesk bill ${number}.jpg`} format="jpeg" label="Send on WhatsApp" />
          <PrintButton />
        </div>
        {/* Once the whole estimate is paid, one paper that shows every payment and nothing left to pay */}
        {!cancelled && estimate.status === "confirmed" && bill.all_billed >= estimate.total && (
          <Link href={`/estimates/${estimate.id}/statement`} className="link inline-block text-sm">Zero-balance statement</Link>
        )}
      </div>

      <article id="sheet" className="card @container p-0">
        <div className="space-y-8 p-5 @xl:p-10 print:p-0">
        <SheetHeader s={s} title="Bill" number={number} date={showDate(bill.bill_date)}>
          {cancelled && <span className="badge bg-soft text-muted">Cancelled</span>}
        </SheetHeader>
        {cancelled && <p className="text-center text-2xl font-bold tracking-widest text-muted">CANCELLED</p>}

        <section>
          <div className="label">Bill to</div>
          <div className="text-lg font-bold">{customer && customerLabel(customer)}</div>
          {customer?.phone && <div className="text-sm text-muted">{customer.phone}</div>}
        </section>

        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-y border-ink text-xs tracking-wide uppercase">
              <th className="py-2.5 pr-2 font-semibold">Description</th>
              <th className="num py-2.5 pl-4 font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-line align-top">
              <td className="py-3 pr-2">
                <div className="font-semibold">{kind} for Estimate {estimateNumber}</div>
                <div className="text-xs text-muted">
                  Estimate dated {showDate(estimate.est_date)} · Paid by {bill.method}{bill.note && ` · ${bill.note}`}
                </div>
              </td>
              <td className="num py-3 pl-4 text-base font-bold">{money(bill.amount)}</td>
            </tr>
          </tbody>
        </table>

        <div className="flex flex-col gap-6 @xl:flex-row @xl:items-start @xl:justify-between">
          <div className="max-w-xs text-sm">
            {s.currency.includes("₹") && (
              <>
                <div className="label">Amount in words</div>
                <div>{rupeesInWords(bill.amount)}</div>
              </>
            )}
          </div>
          <div className="w-full space-y-1.5 text-sm @xl:max-w-xs">
            <div className="flex justify-between"><span>Estimate total</span><span className="num">{money(total)}</span></div>
            {bill.earlier > 0 && <div className="flex justify-between"><span>Billed earlier</span><span className="num">− {money(bill.earlier)}</span></div>}
            <div className="flex justify-between font-semibold"><span>This bill</span><span className="num">− {money(bill.amount)}</span></div>
            <div className="flex items-baseline justify-between border-t border-ink pt-2 text-lg font-bold">
              <span>Balance</span><span className="num">{money(Math.max(balance, 0))}</span>
            </div>
          </div>
        </div>

        <section className="text-sm">
          <div className="label">Work covered by Estimate {estimateNumber}</div>
          <ul className="grid gap-x-8 gap-y-0.5 text-muted @xl:grid-cols-2">
            {lines.map((line, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span>{line.description}</span>
                <span className="num">{fmtQty(line.qty)} {line.unit}</span>
              </li>
            ))}
          </ul>
        </section>

        <SheetFooter s={s} />
        </div>
      </article>

      {!cancelled && (
        <details className="card print:hidden">
          <summary className="cursor-pointer font-semibold">Correct this bill</summary>
          <ActionForm action={updateBillAction} className="mt-4 grid grid-cols-2 gap-3">
            <input type="hidden" name="id" value={bill.id} />
            <label className="col-span-2"><span className="label">Amount received ({s.currency})</span><input className="input" name="amount" inputMode="decimal" defaultValue={toMajor(bill.amount)} required /></label>
            <label>
              <span className="label">Paid by</span>
              <select className="input" name="method" defaultValue={bill.method}>
                <option>Cash</option><option>UPI</option><option>Bank transfer</option><option>Cheque</option><option>Card</option>
              </select>
            </label>
            <label><span className="label">Date</span><input className="input" name="bill_date" type="date" defaultValue={bill.bill_date} max={today(s.timezone)} required /></label>
            <label className="col-span-2"><span className="label">Note (optional)</span><input className="input" name="note" defaultValue={bill.note} /></label>
            <Submit className="btn btn-primary col-span-2">Save correction</Submit>
          </ActionForm>
        </details>
      )}

      <ActionForm action={setBillStatusAction} className="print:hidden">
        <input type="hidden" name="id" value={bill.id} />
        {cancelled ? (
          <>
            <input type="hidden" name="status" value="active" />
            <Submit className="link text-sm">Restore this bill</Submit>
          </>
        ) : (
          <>
            <input type="hidden" name="status" value="cancelled" />
            <Submit className="link text-sm text-muted" confirm={`Cancel bill ${number}? The money will no longer be counted as received.`}>
              Cancel this bill
            </Submit>
          </>
        )}
      </ActionForm>
    </div>
  );
}
