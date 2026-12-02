import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { EstimateRow, stageOf } from "@/components/rows";
import { ActionForm, Submit } from "@/components/forms";
import { Icon, icons } from "@/components/icons";
import { deleteCustomerAction, saveCustomerAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { showDate } from "@/lib/dates";
import { all, first } from "@/lib/db";
import { ESTIMATE_ROW_SQL, whatsappLink, type EstimateRow as Row } from "@/lib/estimates";
import { rs } from "@/lib/money";
import { getSettings } from "@/lib/settings";

type Customer = { id: number; name: string; place: string; phone: string; notes: string };
type Payment = { id: number; seq: number; bill_date: string; amount: number; method: string; estimate_id: number; estimate_seq: number };

/** The customer's whole account at a glance: what all their jobs come to, what they paid, and what is left on each. */
export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const s = await getSettings();
  const customerId = Number((await params).id);
  // Everything about the customer in one go
  const [customer, estimates, payments] = await Promise.all([
    first<Customer>("SELECT * FROM customers WHERE id = ?", customerId),
    all<Row>(`${ESTIMATE_ROW_SQL} WHERE e.customer_id = ? ORDER BY e.est_date DESC, e.id DESC LIMIT 200`, customerId),
    all<Payment>(
      `SELECT b.id, b.seq, b.bill_date, b.amount, b.method, e.id AS estimate_id, e.seq AS estimate_seq
       FROM bills b JOIN estimates e ON e.id = b.estimate_id
       WHERE e.customer_id = ? AND b.status = 'active' ORDER BY b.bill_date DESC, b.seq DESC LIMIT 200`,
      customerId,
    ),
  ]);
  if (!customer) notFound();
  const money = (minor: number) => rs(minor, s.currency);

  const agreed = estimates.filter((row) => row.status === "confirmed");
  const agreedTotal = agreed.reduce((sum, row) => sum + row.total, 0);
  const received = agreed.reduce((sum, row) => sum + row.billed, 0);
  const balance = agreed.reduce((sum, row) => sum + Math.max(row.total - row.billed, 0), 0);
  const share = agreedTotal > 0 ? Math.min(Math.round((received / agreedTotal) * 100), 100) : 0;
  // Jobs grouped by where they stand: money still to come first, then those waiting for a yes, then paid ones
  const groups = [
    { title: "Still to pay", rows: estimates.filter((r) => ["agreed", "part"].includes(stageOf(r.status, r.total, r.billed))).sort((a, b) => b.total - b.billed - (a.total - a.billed)) },
    { title: "Waiting for a yes", rows: estimates.filter((r) => stageOf(r.status, r.total, r.billed) === "waiting") },
    { title: "Paid in full", rows: estimates.filter((r) => stageOf(r.status, r.total, r.billed) === "paid") },
    { title: "Cancelled", rows: estimates.filter((r) => r.status === "cancelled") },
  ].filter((group) => group.rows.length > 0);
  const waitingTotal = estimates.filter((r) => r.status === "open").reduce((sum, row) => sum + row.total, 0);
  // How the customer pays
  const byMethod = [...payments.reduce((map, p) => map.set(p.method, (map.get(p.method) ?? 0) + p.amount), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const firstDate = estimates.length ? estimates[estimates.length - 1].est_date : "";
  const lastPayment = payments[0]?.bill_date ?? "";
  const owing = groups.find((group) => group.title === "Still to pay")?.rows ?? [];
  const reminder = `Hello ${customer.name}, this is ${s.shop_name}. A balance of ${money(balance)} is pending${owing.length === 1 ? ` on estimate ${s.quote_prefix}${owing[0].seq}` : ` on ${owing.length} estimates`}. Thank you.`;

  return (
    <div className="space-y-6">
      <header>
        <BackLink href="/customers">Customers</BackLink>
        <h1 className="h1 mt-1">{customer.name}</h1>
        <p className="text-muted">{[customer.place, customer.phone].filter(Boolean).join(" · ")}</p>
        {customer.notes && <p className="mt-1 text-sm">{customer.notes}</p>}
      </header>

      <div className="flex flex-wrap gap-2">
        <Link href={`/estimates/new?customer=${customer.id}`} className="btn btn-primary">+ New estimate</Link>
        {customer.phone && <a href={`tel:${customer.phone}`} className="btn btn-quiet">Call</a>}
      </div>

      {estimates.length > 0 && (
        <section className="space-y-3">
          {/* The one answer first: how much this customer still has to pay, across every job */}
          {balance > 0 ? (
            <div className="rounded-[1.75rem] bg-wait-soft p-5">
              <div className="text-sm text-wait">Still to pay{owing.length > 1 ? ` on ${owing.length} jobs` : ""}</div>
              <div className="text-4xl font-bold tracking-[-0.02em] text-wait tabular-nums">{money(balance)}</div>
              <div className="mt-2 text-sm">
                Paid <span className="font-semibold tabular-nums">{money(received)}</span> of <span className="tabular-nums">{money(agreedTotal)}</span> agreed · {share}%
              </div>
              <div className="meter mt-2 bg-white"><span style={{ width: `${share}%` }} /></div>
              <a href={whatsappLink(customer.phone, reminder)} target="_blank" rel="noreferrer" className="chip mt-4 bg-white">
                <Icon d={icons.chat} className="h-4 w-4" /> Remind on WhatsApp
              </a>
            </div>
          ) : agreedTotal > 0 ? (
            <div className="rounded-[1.75rem] bg-good-soft p-5">
              <div className="text-sm text-good">All paid up</div>
              <div className="text-4xl font-bold tracking-[-0.02em] text-good tabular-nums">{money(received)}</div>
              <div className="mt-2 text-sm">Paid in full on every agreed job</div>
            </div>
          ) : (
            <div className="rounded-[1.75rem] bg-white p-5">
              <div className="text-sm text-muted">Nothing agreed yet</div>
              <div className="text-4xl font-bold tracking-[-0.02em] tabular-nums">{money(waitingTotal)}</div>
              <div className="mt-2 text-sm text-muted">waiting for a yes</div>
            </div>
          )}

          {/* The rest of the account, one fact a line */}
          <dl className="card divide-y divide-line py-1">
            {[
              ["Jobs", `${estimates.filter((r) => r.status !== "cancelled").length}${estimates.some((r) => r.status === "cancelled") ? ` (and ${estimates.filter((r) => r.status === "cancelled").length} cancelled)` : ""}`],
              ...(agreedTotal > 0 && waitingTotal > 0 ? [["Waiting for a yes", money(waitingTotal)]] : []),
              ...(lastPayment ? [["Last payment", showDate(lastPayment)]] : []),
              ["Customer since", showDate(firstDate)],
            ].map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-3 py-3">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {groups.map((group) => (
        <section key={group.title} className="card">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="h2">{group.title}</h2>
            <span className="text-sm text-muted tabular-nums">{group.rows.length}</span>
          </div>
          <div className="mt-1">{group.rows.map((row) => <EstimateRow key={row.id} row={row} s={s} />)}</div>
        </section>
      ))}
      {estimates.length === 0 && <p className="card text-muted">No estimates yet for {customer.name}.</p>}

      {payments.length > 0 && (
        <section className="card">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="h2">Payments received</h2>
            <span className="text-sm font-semibold text-good tabular-nums">{money(payments.reduce((sum, p) => sum + p.amount, 0))}</span>
          </div>
          {byMethod.length > 0 && <p className="mt-0.5 text-sm text-muted">{byMethod.map(([method, amount]) => `${method} ${money(amount)}`).join(" · ")}</p>}
          <div className="mt-2">
            {payments.slice(0, 20).map((p) => (
              <Link key={p.id} href={`/bills/${p.id}`} className="flex items-center justify-between gap-3 border-b border-line py-3 last:border-0">
                <div className="min-w-0">
                  <div className="font-medium">Bill {s.bill_prefix}{p.seq} <span className="text-muted">· Estimate {s.quote_prefix}{p.estimate_seq}</span></div>
                  <div className="text-sm text-muted">{showDate(p.bill_date)} · {p.method}</div>
                </div>
                <div className="shrink-0 font-semibold text-good tabular-nums">+ {money(p.amount)}</div>
              </Link>
            ))}
          </div>
          {payments.length > 20 && <Link href={`/bills?q=${encodeURIComponent(customer.name)}`} className="link mt-3 inline-block text-sm">See all {payments.length} payments</Link>}
        </section>
      )}

      <details className="card">
        <summary className="cursor-pointer font-semibold">Edit details</summary>
        <ActionForm action={saveCustomerAction} className="mt-4 grid gap-3 sm:grid-cols-3">
          <input type="hidden" name="id" value={customer.id} />
          <label><span className="label">Name</span><input className="input" name="name" defaultValue={customer.name} required /></label>
          <label><span className="label">Place</span><input className="input" name="place" defaultValue={customer.place} /></label>
          <label><span className="label">Phone</span><input className="input" name="phone" defaultValue={customer.phone} inputMode="tel" /></label>
          <label className="sm:col-span-3"><span className="label">Notes</span><textarea className="input" name="notes" rows={2} defaultValue={customer.notes} /></label>
          <div><Submit>Save</Submit></div>
        </ActionForm>
        {estimates.length === 0 && (
          <ActionForm action={deleteCustomerAction} className="mt-4">
            <input type="hidden" name="id" value={customer.id} />
            <Submit className="link text-sm text-muted" confirm="Delete this customer?">Delete customer</Submit>
          </ActionForm>
        )}
      </details>
    </div>
  );
}
