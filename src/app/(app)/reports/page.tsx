import Link from "next/link";
import { MoneyTabs } from "@/components/money-tabs";
import { MoneyChart } from "@/components/profit-chart";
import { requireUser } from "@/lib/auth";
import { monthLabel, shiftMonth, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { compact, fmt, rs } from "@/lib/money";
import { getSettings } from "@/lib/settings";

const RANGES = [
  ["6", "6 months"],
  ["12", "12 months"],
] as const;

type Row = { m: string; v: number; n: number };

/** How a figure moved against the period before. "Up is good" for money in, the opposite for money out. */
function Change({ now, before, upIsGood = true, onDark }: { now: number; before: number; upIsGood?: boolean; onDark?: boolean }) {
  if (before === 0 || now === before) return null;
  const up = now > before;
  const percent = Math.min(Math.round((Math.abs(now - before) / Math.abs(before)) * 100), 999);
  const good = up === upIsGood;
  const tone = onDark ? (good ? "bg-[#263b2b] text-[#7ee29a]" : "bg-[#3d2c1d] text-[#f5b77a]") : good ? "text-good" : "text-wait";
  return (
    <span className={`text-xs font-semibold whitespace-nowrap ${onDark ? `rounded-full px-2.5 py-1 ${tone}` : tone}`}>
      {up ? "▲" : "▼"} {percent}%
    </span>
  );
}

/** A month-by-month strip under a figure; the latest month is the dark one. */
function Strip({ values, color }: { values: number[]; color: string }) {
  const tallest = Math.max(...values, 1);
  return (
    <div className="mt-2 flex h-7 items-end gap-[3px]" aria-hidden>
      {values.map((value, i) => (
        <span key={i} className="flex-1 rounded-t-[3px]" style={{ height: `${Math.max((value / tallest) * 100, 8)}%`, background: i === values.length - 1 ? color : "#d1d1d6" }} />
      ))}
    </div>
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ months?: string }> }) {
  await requireUser();
  const s = await getSettings();
  const count = (await searchParams).months === "12" ? 12 : 6;
  const current = today(s.timezone).slice(0, 7);
  const months = Array.from({ length: count }, (_, i) => shiftMonth(current, i - count + 1));
  const from = `${months[0]}-01`;
  const before = `${shiftMonth(months[0], -count)}-01`;

  const d = db();
  const byMonth = (table: string, date: string, amount: string, where: string) =>
    d.prepare(`SELECT substr(${date}, 1, 7) AS m, COALESCE(SUM(${amount}), 0) AS v, COUNT(*) AS n FROM ${table} WHERE ${where} AND ${date} >= ?1 GROUP BY m`).bind(from);
  const earlier = (table: string, date: string, amount: string, where: string) =>
    d.prepare(`SELECT '' AS m, COALESCE(SUM(${amount}), 0) AS v, COUNT(*) AS n FROM ${table} WHERE ${where} AND ${date} >= ?1 AND ${date} < ?2`).bind(before, from);

  // One trip to the database for every figure on the page
  const [est, rec, exp, recBefore, expBefore, cohort, agreed, top, pace] = await d.batch<Row>([
    byMonth("estimates", "est_date", "total", "status <> 'cancelled'"),
    byMonth("bills", "bill_date", "amount", "status = 'active'"),
    byMonth("expenses", "exp_date", "amount", "1 = 1"),
    earlier("bills", "bill_date", "amount", "status = 'active'"),
    earlier("expenses", "exp_date", "amount", "1 = 1"),
    // What became of the estimates made in this period: v = agreed, n = billed so far (whenever the bill was raised)
    d
      .prepare(
        `SELECT '' AS m, COALESCE(SUM(CASE WHEN status = 'confirmed' THEN total END), 0) AS v,
           COALESCE((SELECT SUM(b.amount) FROM bills b JOIN estimates e ON e.id = b.estimate_id
                     WHERE b.status = 'active' AND e.status = 'confirmed' AND e.est_date >= ?1), 0) AS n
         FROM estimates WHERE est_date >= ?1`,
      )
      .bind(from),
    // All agreed work, whenever it was estimated: v = its value, n = collected so far
    d.prepare(
      `SELECT '' AS m, COALESCE(SUM(total), 0) AS v,
         COALESCE((SELECT SUM(b.amount) FROM bills b JOIN estimates e ON e.id = b.estimate_id
                   WHERE b.status = 'active' AND e.status = 'confirmed'), 0) AS n
       FROM estimates WHERE status = 'confirmed'`,
    ),
    // Products by the value estimated in this period (m carries the name)
    d
      .prepare(
        `SELECT l.description AS m, SUM(l.amount) AS v, COUNT(*) AS n FROM estimate_lines l JOIN estimates e ON e.id = l.estimate_id
         WHERE e.status <> 'cancelled' AND e.est_date >= ?1 GROUP BY l.description ORDER BY v DESC LIMIT 4`,
      )
      .bind(from),
    // v = average days from estimate to its first bill, n = how many estimates that covers
    d
      .prepare(
        `SELECT '' AS m, COALESCE(AVG(julianday(first_bill) - julianday(est_date)), 0) AS v, COUNT(*) AS n FROM (
           SELECT e.est_date, (SELECT MIN(bill_date) FROM bills WHERE estimate_id = e.id AND status = 'active') AS first_bill
           FROM estimates e WHERE e.est_date >= ?1) WHERE first_bill IS NOT NULL`,
      )
      .bind(from),
  ]);

  const series = (rows: D1Result<Row>) => months.map((m) => rows.results.find((row) => row.m === m)?.v ?? 0);
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const one = (rows: D1Result<Row>) => rows.results[0] ?? { m: "", v: 0, n: 0 };
  const estimated = series(est);
  const received = series(rec);
  const expenses = series(exp);
  const profit = months.map((_, i) => received[i] - expenses[i]);
  const estimateCount = sum(est.results.map((row) => row.n));
  const prev = { rec: one(recBefore).v, exp: one(expBefore).v };
  const collectedShare = one(agreed).v > 0 ? Math.round((one(agreed).n / one(agreed).v) * 100) : 0;
  const toCollect = Math.max(one(agreed).v - one(agreed).n, 0);
  const bestMonth = received.indexOf(Math.max(...received));
  const money = (minor: number) => rs(minor, s.currency);

  const short = months.map((m) => monthLabel(m).slice(0, 3));
  const full = months.map(monthLabel);
  const stages = [
    { label: "Estimates given", value: sum(estimated), color: "#c7c7cc" },
    { label: "Customer agreed", value: one(cohort).v, color: "#f0a04b" },
    { label: "Money received", value: one(cohort).n, color: "var(--color-good)" },
  ];
  const widest = Math.max(stages[0].value, 1);
  const facts = [
    ["Best month", sum(received) > 0 ? monthLabel(months[bestMonth]).split(" ")[0] : "None yet"],
    ["Average job", estimateCount ? compact(Math.round(sum(estimated) / estimateCount), s.currency) : "None yet"],
    ["First payment", one(pace).n ? `${Math.max(Math.round(one(pace).v), 0)} day${Math.round(one(pace).v) === 1 ? "" : "s"}` : "None yet"],
  ];

  return (
    <div className="space-y-4">
      <MoneyTabs active="/reports" />
      <div className="flex w-fit rounded-full bg-soft p-1">
        {RANGES.map(([value, label]) => (
          <Link key={value} href={`/reports?months=${value}`} className={`flex min-h-9 items-center rounded-full px-4 text-sm font-semibold ${String(count) === value ? "bg-white text-ink" : "text-muted"}`}>
            {label}
          </Link>
        ))}
      </div>

      {/* The one answer first: did the shop make money, and which way is it heading */}
      <section className="rounded-[1.75rem] bg-ink p-5 pb-3 text-white">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm text-[#a4a4a5]">Profit · last {count} months</div>
            <div className="text-4xl font-bold tracking-[-0.02em] tabular-nums">{money(sum(profit))}</div>
          </div>
          <Change now={sum(profit)} before={prev.rec - prev.exp} onDark />
        </div>
        <div className="text-xs text-[#a4a4a5]">Money in minus money out{prev.rec - prev.exp !== 0 && `, against the ${count} months before`}</div>
        <MoneyChart labels={short} fullLabels={full} moneyIn={received} moneyOut={expenses} currency={s.currency} />
      </section>

      <section className="grid grid-cols-2 gap-3">
        <div className="card">
          <div className="flex items-center gap-2 text-sm text-muted">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-good-soft text-good" aria-hidden>↙</span>Money in
          </div>
          <div className="mt-2 text-xl font-bold tabular-nums" title={fmt(sum(received), s.currency)}>{compact(sum(received), s.currency)}</div>
          <Change now={sum(received)} before={prev.rec} />
          <Strip values={received} color="var(--color-good)" />
        </div>
        <div className="card">
          <div className="flex items-center gap-2 text-sm text-muted">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-soft" aria-hidden>↗</span>Money out
          </div>
          <div className="mt-2 text-xl font-bold tabular-nums" title={fmt(sum(expenses), s.currency)}>{compact(sum(expenses), s.currency)}</div>
          <Change now={sum(expenses)} before={prev.exp} upIsGood={false} />
          <Strip values={expenses} color="var(--color-ink)" />
        </div>
      </section>

      <section className="card flex items-center gap-4">
        <svg viewBox="0 0 100 100" className="h-24 w-24 shrink-0" role="img" aria-label={`${collectedShare}% of agreed work collected`}>
          <circle cx="50" cy="50" r="40" fill="none" stroke="var(--color-wait-soft)" strokeWidth="12" />
          {collectedShare > 0 && (
            <circle cx="50" cy="50" r="40" fill="none" stroke="var(--color-good)" strokeWidth="12" strokeLinecap="round" strokeDasharray={`${(251.3 * collectedShare) / 100} 251.3`} transform="rotate(-90 50 50)" />
          )}
          <text x="50" y="49" textAnchor="middle" fontSize="20" fontWeight="700" fill="var(--color-ink)">{collectedShare}%</text>
          <text x="50" y="64" textAnchor="middle" fontSize="9" fill="var(--color-muted)">collected</text>
        </svg>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">All agreed work</h2>
          <div className="mt-2 flex justify-between gap-2 text-sm">
            <span className="text-muted"><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-good" />Collected</span>
            <span className="font-semibold tabular-nums">{money(one(agreed).n)}</span>
          </div>
          <Link href="/estimates?show=collect" className="mt-1.5 flex justify-between gap-2 text-sm">
            <span className="text-muted"><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#f0a04b]" />To collect</span>
            <span className="font-semibold text-wait tabular-nums underline underline-offset-2">{money(toCollect)}</span>
          </Link>
        </div>
      </section>

      <section className="card">
        <h2 className="font-semibold">From estimate to money</h2>
        <p className="mb-3 text-xs text-muted">Estimates made in the last {count} months</p>
        <div className="space-y-3">
          {stages.map((stage) => (
            <div key={stage.label}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                <span>{stage.label}</span>
                <span className="tabular-nums">
                  <span className="font-semibold">{money(stage.value)}</span> <span className="text-muted">{Math.round((stage.value / widest) * 100)}%</span>
                </span>
              </div>
              <div className="meter h-2"><span style={{ width: `${(stage.value / widest) * 100}%`, background: stage.color }} /></div>
            </div>
          ))}
        </div>
      </section>

      {top.results.length > 0 && (
        <section className="card">
          <h2 className="mb-2 font-semibold">What sells most</h2>
          {top.results.map((item) => (
            <div key={item.m} className="flex items-center gap-3 py-1.5 text-sm">
              <span className="w-[42%] shrink-0 truncate">{item.m}</span>
              <div className="meter h-2 flex-1"><span style={{ width: `${(item.v / top.results[0].v) * 100}%`, background: "var(--color-ink)" }} /></div>
              <span className="w-14 shrink-0 text-right font-semibold tabular-nums">{compact(item.v, s.currency)}</span>
            </div>
          ))}
        </section>
      )}

      <section className="grid grid-cols-3 gap-2">
        {facts.map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-white p-3">
            <div className="text-xs text-muted">{label}</div>
            <div className="truncate text-sm font-semibold tabular-nums">{value}</div>
          </div>
        ))}
      </section>

      <details className="card">
        <summary className="cursor-pointer font-semibold">Month by month</summary>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-ink text-xs tracking-wide uppercase">
                <th className="py-2 pr-3 font-semibold">Month</th>
                <th className="num py-2 pl-3 font-semibold">Estimates</th>
                <th className="num py-2 pl-3 font-semibold">In</th>
                <th className="num py-2 pl-3 font-semibold">Out</th>
                <th className="num py-2 pl-3 font-semibold">Profit</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m, i) => (
                <tr key={m} className="border-b border-line">
                  <td className="py-2 pr-3 whitespace-nowrap">{full[i]}</td>
                  <td className="num py-2 pl-3">{money(estimated[i])}</td>
                  <td className="num py-2 pl-3">{money(received[i])}</td>
                  <td className="num py-2 pl-3">{money(expenses[i])}</td>
                  <td className="num py-2 pl-3 font-semibold">{money(profit[i])}</td>
                </tr>
              ))}
              <tr className="font-bold">
                <td className="py-2 pr-3">Total</td>
                <td className="num py-2 pl-3">{money(sum(estimated))}</td>
                <td className="num py-2 pl-3">{money(sum(received))}</td>
                <td className="num py-2 pl-3">{money(sum(expenses))}</td>
                <td className="num py-2 pl-3">{money(sum(profit))}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
