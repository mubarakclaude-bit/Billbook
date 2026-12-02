import Link from "next/link";
import { ActionForm, Submit } from "@/components/forms";
import { addExpenseAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { showDate, today } from "@/lib/dates";
import { all } from "@/lib/db";
import { rs } from "@/lib/money";
import { getSettings } from "@/lib/settings";

type Recent = { id: number; exp_date: string; category: string; description: string; amount: number };

export default async function AddExpensePage({ searchParams }: { searchParams: Promise<{ estimate?: string }> }) {
  await requireUser();
  const s = await getSettings();
  const now = today(s.timezone);
  const fromEstimate = Number((await searchParams).estimate) || 0;
  const [jobs, categories, recent] = await Promise.all([
    // Estimates he might be spending on: the newest that are not cancelled
    all<{ id: number; seq: number; name: string; place: string }>(
      `SELECT e.id, e.seq, c.name, c.place FROM estimates e JOIN customers c ON c.id = e.customer_id
       WHERE e.status <> 'cancelled' ORDER BY e.id DESC LIMIT 60`,
    ),
    all<{ category: string }>("SELECT DISTINCT category FROM expenses WHERE kind = 'expense' AND category <> '' ORDER BY category LIMIT 50"),
    all<Recent>("SELECT id, exp_date, category, description, amount FROM expenses WHERE kind = 'expense' ORDER BY id DESC LIMIT 5"),
  ]);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Add expense</h1>
        <p className="mt-1 text-muted">
          Rent, wages, travel, tea and other costs. For things bought for the work, use <Link href="/purchases" className="link">Buy</Link> under Stock.
        </p>
      </div>
      {/* The key empties the boxes after each expense is added */}
      <ActionForm key={recent[0]?.id ?? 0} action={addExpenseAction} className="card grid grid-cols-2 gap-3">
        <label className="col-span-2"><span className="label">Amount ({s.currency})</span><input className="input text-xl font-semibold" name="amount" inputMode="decimal" placeholder="0" required autoFocus /></label>
        <label className="col-span-2">
          <span className="label">For</span>
          <input className="input" name="category" list="categories" placeholder="Rent, wages, transport" required />
          <datalist id="categories">{categories.map((c) => <option key={c.category} value={c.category} />)}</datalist>
        </label>
        <label className="col-span-2">
          <span className="label">For which estimate (optional)</span>
          <select className="input" name="estimate_id" defaultValue={fromEstimate || ""}>
            <option value="">Not for one estimate</option>
            {jobs.map((job) => <option key={job.id} value={job.id}>{job.name}{job.place && `, ${job.place}`} · {s.quote_prefix}{job.seq}</option>)}
          </select>
        </label>
        {fromEstimate > 0 && <input type="hidden" name="back" value="1" />}
        <label><span className="label">Details (optional)</span><input className="input" name="description" /></label>
        <label><span className="label">Date</span><input className="input" name="exp_date" type="date" defaultValue={now} max={now} required /></label>
        <Submit className="btn btn-primary col-span-2 py-3.5 text-base">Add expense</Submit>
      </ActionForm>

      {recent.length > 0 && (
        <section>
          <div className="mb-1 flex items-baseline justify-between">
            <h2 className="h2">Just added</h2>
            <Link href="/expenses" className="text-sm font-medium text-muted">All money out</Link>
          </div>
          {recent.map((e) => (
            <div key={e.id} className="flex items-center justify-between gap-3 border-b border-line py-3">
              <div className="min-w-0">
                <div className="truncate font-semibold">{e.category || "Expense"}</div>
                <div className="truncate text-sm text-muted">{showDate(e.exp_date)}{e.description && ` · ${e.description}`}</div>
              </div>
              <div className="shrink-0 font-semibold tabular-nums">{rs(e.amount, s.currency)}</div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
