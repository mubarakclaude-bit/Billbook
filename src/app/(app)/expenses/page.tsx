import Link from "next/link";
import { ActionForm, Submit } from "@/components/forms";
import { deleteExpenseAction, updateExpenseAction } from "@/lib/actions";
import { MoneyTabs } from "@/components/money-tabs";
import { PeriodBar } from "@/components/period-bar";
import { requireUser } from "@/lib/auth";
import { showDate, today } from "@/lib/dates";
import { all } from "@/lib/db";
import { fmt, rs, toMajor } from "@/lib/money";
import { readPeriod } from "@/lib/period";
import { SearchBox } from "@/components/search-box";
import { hay, matchSql } from "@/lib/search";
import { getSettings } from "@/lib/settings";

type Expense = { id: number; exp_date: string; category: string; description: string; amount: number; kind: string };

// A long period can hold thousands of expenses; the totals always cover all of them, the list shows the latest
const LIST = 150;

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ q?: string; cat?: string; month?: string; period?: string; at?: string; from?: string; to?: string }> }) {
  await requireUser();
  const s = await getSettings();
  const now = today(s.timezone);
  // This month unless he picks a week, a year, everything or his own dates
  const query = await searchParams;
  const { q = "", cat = "" } = query;
  const range = readPeriod(query, now, "month");
  const WHERE = "(?1 = '' OR exp_date >= ?1) AND (?2 = '' OR exp_date <= ?2)";
  const KIND = "CASE WHEN category <> '' THEN category WHEN kind = 'purchase' THEN 'Purchases' ELSE 'Other' END";
  const m = matchSql(hay("category", "description", "kind", "CAST(amount / 100 AS TEXT)", "exp_date"), q, 4);
  const [expenses, kinds, categories] = await Promise.all([
    // The list follows the search and the chosen kind; the totals above always cover the whole period
    all<Expense>(
      `SELECT * FROM expenses WHERE ${WHERE} AND (?3 = '' OR ${KIND} = ?3) AND ${m.sql} ORDER BY exp_date DESC, id DESC LIMIT ${LIST}`,
      range.from,
      range.to,
      cat,
      ...m.params,
    ),
    // Where the money went in this period, biggest first
    all<{ k: string; v: number; n: number }>(
      `SELECT ${KIND} AS k, SUM(amount) AS v, COUNT(*) AS n
       FROM expenses WHERE ${WHERE} GROUP BY k ORDER BY v DESC, k`,
      range.from,
      range.to,
    ),
    all<{ category: string }>("SELECT DISTINCT category FROM expenses WHERE category <> '' ORDER BY category LIMIT 50"),
  ]);
  const total = kinds.reduce((sum, kind) => sum + kind.v, 0);
  const count = kinds.reduce((sum, kind) => sum + kind.n, 0);
  const byKind = kinds.map((kind) => [kind.k, kind.v] as const);
  const step = (at: string) => `/expenses?${new URLSearchParams({ period: range.period, at })}`;
  const catLink = (value: string) => `/expenses?${new URLSearchParams(Object.entries({ q, cat: value, period: range.period, at: query.at ?? "", from: query.from ?? "", to: query.to ?? "" }).filter(([, v]) => v))}`;

  return (
    <div className="space-y-6">
      <MoneyTabs active="/expenses" />
      <datalist id="categories">{categories.map((c) => <option key={c.category} value={c.category} />)}</datalist>
      <PeriodBar range={range} path="/expenses" today={now} arrows={false} keep={{ q, cat }} />
      <section className="card">
        <div className="flex items-center gap-2">
          <div className="mr-auto">
            <div className="text-sm text-muted">Money out · {range.label}</div>
            <div className="text-3xl font-bold tracking-[-0.02em] tabular-nums">{rs(total, s.currency)}</div>
          </div>
          {range.prev && <Link href={step(range.prev)} className="chip bg-soft px-3" aria-label="Earlier">←</Link>}
          {range.next && <Link href={step(range.next)} className="chip bg-soft px-3" aria-label="Later">→</Link>}
        </div>
        {byKind.length > 0 && (
          <div className="mt-4 space-y-2.5">
            {byKind.map(([name, amount]) => (
              <div key={name}>
                <div className="mb-1 flex justify-between gap-3 text-sm">
                  <span className="truncate">{name}</span>
                  <span className="shrink-0 tabular-nums">
                    <span className="font-semibold">{rs(amount, s.currency)}</span> <span className="text-muted">{Math.round((amount / total) * 100)}%</span>
                  </span>
                </div>
                <div className="meter h-2"><span style={{ width: `${(amount / byKind[0][1]) * 100}%`, background: "var(--color-ink)" }} /></div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <h2 className="h2">Everything paid out</h2>
          <Link href="/more" className="text-sm font-medium text-muted">Add from More</Link>
        </div>
        <div className="mb-3 space-y-3">
          <SearchBox placeholder="Search what, where or how much" />
          {kinds.length > 1 && (
            <div className="scroll-row">
              <Link href={catLink("")} className={`chip shrink-0 ${!cat ? "border-ink bg-ink text-white" : ""}`}>All</Link>
              {kinds.map((kind) => (
                <Link key={kind.k} href={catLink(kind.k)} className={`chip shrink-0 ${cat === kind.k ? "border-ink bg-ink text-white" : ""}`}>{kind.k}</Link>
              ))}
            </div>
          )}
        </div>
        {expenses.length === 0 && <p className="py-6 text-muted">{q || cat ? "Nothing matches." : "Nothing was paid out in this period."}</p>}
        {expenses.map((expense) => (
          <details key={expense.id} className="border-b border-line">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4">
              <div className="min-w-0">
                <div className="truncate font-semibold">{expense.kind === "purchase" ? expense.description : expense.category || expense.description || "Expense"}</div>
                <div className="text-sm text-muted">{showDate(expense.exp_date)}{expense.kind === "purchase" ? ` · Purchase${expense.category && expense.category !== "Purchase" ? ` · ${expense.category}` : ""}` : expense.category && expense.description && ` · ${expense.description}`}</div>
              </div>
              <div className="shrink-0 font-semibold tabular-nums">{fmt(expense.amount, s.currency)}</div>
            </summary>
            <div className="pb-5">
              <ActionForm action={updateExpenseAction} className="grid grid-cols-2 gap-3">
                <input type="hidden" name="id" value={expense.id} />
                <label><span className="label">Amount ({s.currency})</span><input className="input" name="amount" inputMode="decimal" defaultValue={toMajor(expense.amount)} required /></label>
                <label><span className="label">For</span><input className="input" name="category" list="categories" defaultValue={expense.category} /></label>
                <label><span className="label">Details</span><input className="input" name="description" defaultValue={expense.description} /></label>
                <label><span className="label">Date</span><input className="input" name="exp_date" type="date" defaultValue={expense.exp_date} max={now} required /></label>
                <Submit className="btn btn-primary col-span-2">Save</Submit>
              </ActionForm>
              <form action={deleteExpenseAction} className="mt-3">
                <input type="hidden" name="id" value={expense.id} />
                <Submit className="link text-sm text-muted" confirm="Delete this expense?">Delete this expense</Submit>
              </form>
            </div>
          </details>
        ))}
        {count > expenses.length && (
          <p className="py-4 text-sm text-muted">Showing the latest {expenses.length} of {count}. The total above covers all of them. Choose a shorter period to see the rest.</p>
        )}
      </section>
    </div>
  );
}
