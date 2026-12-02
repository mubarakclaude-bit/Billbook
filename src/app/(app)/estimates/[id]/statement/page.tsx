import { notFound, redirect } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { PrintButton } from "@/components/forms";
import { ShareSheet } from "@/components/share-pdf";
import { SheetFooter, SheetHeader } from "@/components/sheet";
import { requireUser } from "@/lib/auth";
import { showDate, today } from "@/lib/dates";
import { all } from "@/lib/db";
import { getCustomerOf, getEstimate, getLines } from "@/lib/estimates";
import { fmt, fmtQty } from "@/lib/money";
import { customerLabel, getSettings } from "@/lib/settings";
import { rupeesInWords } from "@/lib/words";

type Bill = { id: number; seq: number; bill_date: string; amount: number; method: string };

/**
 * One page that shows a job is fully paid: the work, every payment received for it, and a balance of zero.
 * A customer who paid in parts holds several bills; this is the single paper that settles the account.
 * It is built from the records each time and stores nothing, and it exists only while nothing is left to pay.
 */
export default async function StatementPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const s = await getSettings();
  const id = Number((await params).id);
  const [estimate, customer, lines, bills] = await Promise.all([
    getEstimate(id),
    getCustomerOf(id),
    getLines(id),
    all<Bill>("SELECT id, seq, bill_date, amount, method FROM bills WHERE estimate_id = ? AND status = 'active' ORDER BY bill_date, seq", id),
  ]);
  if (!estimate) notFound();
  const received = bills.reduce((sum, bill) => sum + bill.amount, 0);
  if (estimate.status !== "confirmed" || bills.length === 0 || received < estimate.total) redirect(`/estimates/${id}`);

  const money = (minor: number) => fmt(minor, s.currency);
  const number = `${s.quote_prefix}${estimate.seq}`;
  const lastPayment = bills[bills.length - 1].bill_date;

  return (
    <div className="space-y-6">
      <div className="space-y-3 print:hidden">
        <BackLink href={`/estimates/${id}`}>Back</BackLink>
        <div className="flex flex-wrap items-center gap-2">
          <ShareSheet sheetId="sheet" filename={`CurtainDesk zero-balance statement ${number}.jpg`} format="jpeg" label="Send on WhatsApp" />
          <PrintButton />
        </div>
      </div>

      <article id="sheet" className="card @container p-0">
        <div className="space-y-8 p-5 @xl:p-10 print:p-0">
          <SheetHeader s={s} title="Zero-Balance Statement" number={number} date={showDate(today(s.timezone))} long />

          <section className="flex flex-col gap-4 @xl:flex-row @xl:justify-between">
            <div>
              <div className="label">Statement for</div>
              <div className="text-lg font-bold">{customer && customerLabel(customer)}</div>
              {customer?.phone && <div className="text-sm text-muted">{customer.phone}</div>}
            </div>
            <div className="text-sm @xl:text-right">
              <div className="label">For the work in</div>
              <div className="font-semibold">Estimate {number}</div>
              <div className="text-muted">dated {showDate(estimate.est_date)}</div>
            </div>
          </section>

          <section>
            <div className="label">Payments received</div>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-y border-ink text-xs tracking-wide uppercase">
                  <th className="py-2.5 pr-2 font-semibold">Bill</th>
                  <th className="py-2.5 pr-2 font-semibold">Date</th>
                  <th className="hidden py-2.5 pr-2 font-semibold @xl:table-cell">Paid by</th>
                  <th className="num py-2.5 pl-4 font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody>
                {bills.map((bill) => (
                  <tr key={bill.id} className="border-b border-line align-top">
                    <td className="py-2.5 pr-2 font-semibold">{s.bill_prefix}{bill.seq}</td>
                    <td className="py-2.5 pr-2">
                      {showDate(bill.bill_date)}
                      <div className="text-xs text-muted @xl:hidden">{bill.method}</div>
                    </td>
                    <td className="hidden py-2.5 pr-2 @xl:table-cell">{bill.method}</td>
                    <td className="num py-2.5 pl-4">{money(bill.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <div className="flex flex-col gap-6 @xl:flex-row @xl:items-start @xl:justify-between">
            <div className="max-w-xs text-sm">
              <div className="inline-block rounded-lg border-2 border-good px-3 py-1 text-sm font-bold tracking-widest text-good uppercase">Paid in full</div>
              <p className="mt-3">
                We confirm that the full amount of <strong>{money(estimate.total)}</strong>
                {s.currency.includes("₹") && <> ({rupeesInWords(estimate.total)})</>} for Estimate {number} has been received, the last payment on {showDate(lastPayment)}. No balance is due.
              </p>
            </div>
            <div className="w-full space-y-1.5 text-sm @xl:max-w-xs">
              <div className="flex justify-between"><span>Estimate total</span><span className="num">{money(estimate.total)}</span></div>
              <div className="flex justify-between"><span>Received in {bills.length} payment{bills.length === 1 ? "" : "s"}</span><span className="num">− {money(received)}</span></div>
              <div className="flex items-baseline justify-between border-t border-ink pt-2 text-lg font-bold">
                <span>Balance</span><span className="num">{money(Math.max(estimate.total - received, 0))}</span>
              </div>
            </div>
          </div>

          <section className="text-sm">
            <div className="label">Work covered by Estimate {number}</div>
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
    </div>
  );
}
