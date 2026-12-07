import { SearchBox } from "@/components/search-box";
import { hay, matchSql } from "@/lib/search";
import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { Submit } from "@/components/forms";
import { PeriodBar } from "@/components/period-bar";
import { PurchaseForm, type Known } from "@/components/purchase-form";
import { deleteExpenseAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { showDate, today } from "@/lib/dates";
import { all, first } from "@/lib/db";
import { tipsOn } from "@/lib/insights";
import { fmtQty, rs } from "@/lib/money";
import { readPeriod } from "@/lib/period";
import { getSettings } from "@/lib/settings";

type Purchase = { id: number; exp_date: string; category: string; description: string; amount: number; qty: number | null; unit: string; unit_price: number };

export default async function PurchasesPage({ searchParams }: { searchParams: Promise<{ name?: string; find?: string; period?: string; at?: string; from?: string; to?: string }> }) {
  await requireUser();
  const s = await getSettings();
  const query = await searchParams;
  const now = today(s.timezone);
  // The list under the form: the latest purchases, or those of a week, a month, a year or his own dates
  const range = readPeriod(query, now, "all");
  const WHERE = "kind = 'purchase' AND (?1 = '' OR exp_date >= ?1) AND (?2 = '' OR exp_date <= ?2)";
  const find = query.find ?? "";
  const m = matchSql(hay("description", "category", "unit", "CAST(amount / 100 AS TEXT)"), find, 3);
  const [recent, sum, names, cloths] = await Promise.all([
    all<Purchase>(`SELECT id, exp_date, category, description, amount, qty, unit, unit_price FROM expenses WHERE ${WHERE} AND ${m.sql} ORDER BY exp_date DESC, id DESC LIMIT 60`, range.from, range.to, ...m.params),
    first<{ v: number; n: number }>(`SELECT COALESCE(SUM(amount), 0) AS v, COUNT(*) AS n FROM expenses WHERE ${WHERE}`, range.from, range.to),
    // Each name bought before, with the price, unit and kind from the last time
    all<{ name: string; price: number; unit: string; category: string }>(
      `SELECT description AS name, unit_price AS price, unit, category FROM expenses e
       WHERE kind = 'purchase' AND id = (SELECT MAX(id) FROM expenses WHERE kind = 'purchase' AND description = e.description COLLATE NOCASE)
       ORDER BY id DESC LIMIT 400`,
    ),
    all<{ name: string; price: number }>("SELECT name, cost AS price FROM items WHERE category = 'cloth' AND active = 1 ORDER BY position, id"),
  ]);
  const bought = new Set(names.map((n) => n.name.toLowerCase()));
  const known: Known[] = [
    ...names.map((n) => ({ ...n, cloth: cloths.some((c) => c.name.toLowerCase() === n.name.toLowerCase()) })),
    ...cloths.filter((c) => !bought.has(c.name.toLowerCase())).map((c) => ({ name: c.name, price: c.price, unit: "Mtr", category: "Cloth", cloth: true })),
  ];
  const money = (minor: number) => rs(minor, s.currency);

  return (
    <div className="space-y-6">
      <div>
        <BackLink href="/stock">Stock</BackLink>
        <h1 className="h1 mt-1">Buy</h1>
        <p className="mt-1 text-muted">Cloth, screws, fittings and anything else bought for the work. It counts as an expense, and with a count or length it goes into stock.</p>
      </div>
      <PurchaseForm known={known} currency={s.currency} today={now} start={query.name ?? ""} tips={await tipsOn()} />

      <section id="list" className="scroll-mt-20 space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="h2">{range.period === "all" ? "Recent purchases" : "Purchases"}</h2>
          <Link href="/expenses" className="text-sm font-medium text-muted">All money out</Link>
        </div>
        <SearchBox placeholder="Search purchases" param="find" />
        <PeriodBar range={range} path="/purchases" today={now} hash="#list" keep={{ find }} />
        {range.period !== "all" && (sum?.n ?? 0) > 0 && (
          <p className="text-sm text-muted">
            <span className="font-semibold text-ink tabular-nums">{money(sum?.v ?? 0)}</span> on {sum?.n} purchase{sum?.n === 1 ? "" : "s"} · {range.label}
            {(sum?.n ?? 0) > recent.length && <> · showing the latest {recent.length}</>}
          </p>
        )}
        <div>
        {recent.length === 0 && <p className="py-6 text-muted">{range.period === "all" ? "Nothing bought yet." : "Nothing bought in this period."}</p>}
        {recent.map((p) => (
          <div key={p.id} className="flex items-center justify-between gap-3 border-b border-line py-3.5">
            <div className="min-w-0">
              <div className="truncate font-semibold">{p.description}</div>
              <div className="truncate text-sm text-muted tabular-nums">
                {showDate(p.exp_date)}
                {p.qty !== null && ` · ${fmtQty(p.qty)} ${p.unit} × ${money(p.unit_price)}`}
                {p.category && p.category !== "Purchase" && ` · ${p.category}`}
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className="font-semibold tabular-nums">{money(p.amount)}</div>
              <form action={deleteExpenseAction}>
                <input type="hidden" name="id" value={p.id} />
                <Submit className="cursor-pointer text-xs text-muted underline" confirm={`Delete this purchase of ${p.description}?`}>Delete</Submit>
              </form>
            </div>
          </div>
        ))}
        </div>
      </section>
    </div>
  );
}
