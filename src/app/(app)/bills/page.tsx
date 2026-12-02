import Link from "next/link";
import { MoneyTabs } from "@/components/money-tabs";
import { PeriodBar } from "@/components/period-bar";
import { requireUser } from "@/lib/auth";
import { showDate, today } from "@/lib/dates";
import { all, first } from "@/lib/db";
import { fmt, rs } from "@/lib/money";
import { periodQuery, readPeriod } from "@/lib/period";
import { customerLabel, getSettings } from "@/lib/settings";

type Row = {
  id: number;
  seq: number;
  bill_date: string;
  amount: number;
  method: string;
  status: string;
  estimate_seq: number;
  name: string;
  place: string;
};

const PAGE = 40;

export default async function BillsPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; period?: string; at?: string; from?: string; to?: string }> }) {
  await requireUser();
  const s = await getSettings();
  const query = await searchParams;
  const { q = "", page = "1" } = query;
  const pageNo = Math.max(Number(page) || 1, 1);
  const now = today(s.timezone);
  // By the date the money came in: everything unless he picks a week, a month, a year or his own dates
  const range = readPeriod(query, now, "all");
  const period = periodQuery(range, "all");
  const FROM = `FROM bills b JOIN estimates e ON e.id = b.estimate_id JOIN customers c ON c.id = e.customer_id
     WHERE (?1 = '' OR c.name LIKE '%' || ?1 || '%' OR c.place LIKE '%' || ?1 || '%' OR c.phone LIKE '%' || ?1 || '%'
            OR b.seq = CAST(?1 AS INTEGER))
       AND (?2 = '' OR b.bill_date >= ?2) AND (?3 = '' OR b.bill_date <= ?3)`;
  const [rows, sum] = await Promise.all([
    all<Row>(
      `SELECT b.id, b.seq, b.bill_date, b.amount, b.method, b.status, e.seq AS estimate_seq, c.name, c.place ${FROM}
       ORDER BY b.bill_date DESC, b.seq DESC LIMIT ?4 OFFSET ?5`,
      q.trim(),
      range.from,
      range.to,
      PAGE + 1,
      (pageNo - 1) * PAGE,
    ),
    // What the bills shown add up to. Cancelled bills are listed but are not money received.
    first<{ v: number; n: number }>(
      `SELECT COALESCE(SUM(CASE WHEN b.status = 'active' THEN b.amount END), 0) AS v, COALESCE(SUM(b.status = 'active'), 0) AS n ${FROM}`,
      q.trim(),
      range.from,
      range.to,
    ),
  ]);
  const link = (p: number) => `/bills?${new URLSearchParams({ q, ...period, page: String(p) })}`;

  return (
    <div className="space-y-6">
      <MoneyTabs active="/bills" />
      <div className="space-y-3">
      <p className="text-sm text-muted">Every bill raised. To raise a new one, open the estimate.</p>
      <form>
        {Object.entries(period).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
        <input className="input rounded-full" name="q" defaultValue={q} type="search" placeholder="Search by name, place, phone or bill number" />
      </form>
      <PeriodBar range={range} path="/bills" today={now} keep={{ q }} />
      {(sum?.n ?? 0) > 0 && (
        <p className="text-sm text-muted">
          <span className="font-semibold text-good tabular-nums">{rs(sum?.v ?? 0, s.currency)}</span> received on {sum?.n} bill{sum?.n === 1 ? "" : "s"}
          {range.period !== "all" && <> · {range.label}</>}
        </p>
      )}
      </div>
      <div>
        {rows.length === 0 && <p className="py-10 text-center text-muted">{q || range.period !== "all" ? "Nothing matches." : "No bills yet."}</p>}
        {rows.slice(0, PAGE).map((row) => (
          <Link key={row.id} href={`/bills/${row.id}`} className="row -mx-2 rounded-xl px-2">
            <div className="min-w-0">
              <div className="truncate font-semibold">{customerLabel(row)}</div>
              <div className="text-sm text-muted">
                Bill {s.bill_prefix}{row.seq} · {showDate(row.bill_date)} · {row.method}
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className={`font-semibold tabular-nums ${row.status === "cancelled" ? "text-muted line-through" : ""}`}>{fmt(row.amount, s.currency)}</div>
              <div className="text-xs text-muted">{row.status === "cancelled" ? "Cancelled" : `Estimate ${s.quote_prefix}${row.estimate_seq}`}</div>
            </div>
          </Link>
        ))}
      </div>
      <div className="flex gap-2">
        {pageNo > 1 && <Link className="btn btn-quiet" href={link(pageNo - 1)}>← Newer</Link>}
        {rows.length > PAGE && <Link className="btn btn-quiet" href={link(pageNo + 1)}>Older →</Link>}
      </div>
    </div>
  );
}
