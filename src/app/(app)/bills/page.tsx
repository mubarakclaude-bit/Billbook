import Link from "next/link";
import { MoneyTabs } from "@/components/money-tabs";
import { PeriodBar } from "@/components/period-bar";
import { SearchBox } from "@/components/search-box";
import { hay, matchSql, plainPhone } from "@/lib/search";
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

export default async function BillsPage({ searchParams }: { searchParams: Promise<{ q?: string; method?: string; page?: string; period?: string; at?: string; from?: string; to?: string }> }) {
  await requireUser();
  const s = await getSettings();
  const query = await searchParams;
  const { q = "", method = "", page = "1" } = query;
  const pageNo = Math.max(Number(page) || 1, 1);
  const now = today(s.timezone);
  // By the date the money came in: everything unless he picks a week, a month, a year or his own dates
  const range = readPeriod(query, now, "all");
  const period = periodQuery(range, "all");
  const m = matchSql(hay("c.name", "c.place", "c.phone", plainPhone("c.phone"), "CAST(b.seq AS TEXT)", "CAST(e.seq AS TEXT)", "b.method", "b.note", "CAST(b.amount / 100 AS TEXT)"), q, 7);
  const FROM = `FROM bills b JOIN estimates e ON e.id = b.estimate_id JOIN customers c ON c.id = e.customer_id
     WHERE ${m.sql}
       AND (?6 = '' OR b.method = ?6)
       AND (?2 = '' OR b.bill_date >= ?2) AND (?3 = '' OR b.bill_date <= ?3)`;
  const [rows, sum, methods] = await Promise.all([
    all<Row>(
      `SELECT b.id, b.seq, b.bill_date, b.amount, b.method, b.status, e.seq AS estimate_seq, c.name, c.place ${FROM}
       ORDER BY b.bill_date DESC, b.seq DESC LIMIT ?4 OFFSET ?5`,
      "",
      range.from,
      range.to,
      PAGE + 1,
      (pageNo - 1) * PAGE,
      method,
      ...m.params,
    ),
    // What the bills shown add up to. Cancelled bills are listed but are not money received.
    first<{ v: number; n: number }>(
      `SELECT COALESCE(SUM(CASE WHEN b.status = 'active' THEN b.amount END), 0) AS v, COALESCE(SUM(b.status = 'active'), 0) AS n ${FROM}`,
      "",
      range.from,
      range.to,
      0,
      0,
      method,
      ...m.params,
    ),
    all<{ method: string }>("SELECT method FROM bills GROUP BY method ORDER BY COUNT(*) DESC LIMIT 8"),
  ]);
  const link = (p: number) => `/bills?${new URLSearchParams(Object.entries({ q, method, ...period, page: String(p) }).filter(([, v]) => v))}`;
  const methodLink = (value: string) => `/bills?${new URLSearchParams(Object.entries({ q, method: value, ...period }).filter(([, v]) => v))}`;

  return (
    <div className="space-y-6">
      <MoneyTabs active="/bills" />
      <div className="space-y-3">
      <p className="text-sm text-muted">Every bill raised. To raise a new one, open the estimate.</p>
      <SearchBox placeholder="Search name, place, phone, bill number or amount" />
      <PeriodBar range={range} path="/bills" today={now} keep={{ q, method }} />
      {methods.length > 1 && (
        <div className="scroll-row">
          <Link href={methodLink("")} className={`chip shrink-0 ${!method ? "border-ink bg-ink text-white" : ""}`}>All</Link>
          {methods.map((item) => (
            <Link key={item.method} href={methodLink(item.method)} className={`chip shrink-0 ${method === item.method ? "border-ink bg-ink text-white" : ""}`}>{item.method}</Link>
          ))}
        </div>
      )}
      {(sum?.n ?? 0) > 0 && (
        <p className="text-sm text-muted">
          <span className="font-semibold text-good tabular-nums">{rs(sum?.v ?? 0, s.currency)}</span> received on {sum?.n} bill{sum?.n === 1 ? "" : "s"}
          {range.period !== "all" && <> · {range.label}</>}
        </p>
      )}
      </div>
      <div>
        {rows.length === 0 && <p className="py-10 text-center text-muted">{q || method || range.period !== "all" ? "Nothing matches." : "No bills yet."}</p>}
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
