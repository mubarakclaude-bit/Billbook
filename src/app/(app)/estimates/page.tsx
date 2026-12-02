import Link from "next/link";
import { PeriodBar } from "@/components/period-bar";
import { EstimateRow } from "@/components/rows";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/dates";
import { all, first } from "@/lib/db";
import { ESTIMATE_ROW_SQL, type EstimateRow as Row } from "@/lib/estimates";
import { periodQuery, readPeriod } from "@/lib/period";
import { getSettings } from "@/lib/settings";

const PAGE = 40;
const BILLED = "(SELECT COALESCE(SUM(amount), 0) FROM bills WHERE estimate_id = e.id AND status = 'active')";

// A job moves left to right through these stages
const STAGES = [
  { value: "", label: "All", where: "", count: "COUNT(*)" },
  { value: "waiting", label: "Waiting", where: "AND e.status = 'open'", count: "SUM(e.status = 'open')" },
  { value: "collect", label: "To collect", where: "AND e.status = 'confirmed' AND e.total > billed", count: `SUM(e.status = 'confirmed' AND e.total > ${BILLED})` },
  { value: "paid", label: "Paid", where: "AND e.status = 'confirmed' AND e.total <= billed", count: `SUM(e.status = 'confirmed' AND e.total <= ${BILLED})` },
] as const;

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; show?: string; page?: string; period?: string; at?: string; from?: string; to?: string }>;
}) {
  await requireUser();
  const s = await getSettings();
  const query = await searchParams;
  const { q = "", show = "", page = "1" } = query;
  const pageNo = Math.max(Number(page) || 1, 1);
  const now = today(s.timezone);
  // By the estimate's date: everything unless he picks a week, a month, a year or his own dates
  const range = readPeriod(query, now, "all");
  const period = periodQuery(range, "all");
  // "Raise a bill" lands here: every estimate that can still be billed, agreed or not yet
  const billable = show === "billable";
  const stage = billable
    ? { value: "billable", label: "", where: "AND e.status <> 'cancelled' AND e.total > billed", count: "" }
    : (STAGES.find((item) => item.value === show) ?? STAGES[0]);

  const countsQuery = first<Record<string, number>>(
    `SELECT ${STAGES.map((item, i) => `COALESCE(${item.count}, 0) AS c${i}`).join(", ")} FROM estimates e
     WHERE (?1 = '' OR e.est_date >= ?1) AND (?2 = '' OR e.est_date <= ?2)`,
    range.from,
    range.to,
  );
  const rowsQuery = all<Row>(
    `${ESTIMATE_ROW_SQL}
     WHERE (?1 = '' OR c.name LIKE '%' || ?1 || '%' OR c.place LIKE '%' || ?1 || '%' OR c.phone LIKE '%' || ?1 || '%'
            OR e.seq = CAST(?1 AS INTEGER)) ${stage.where}
       AND (?4 = '' OR e.est_date >= ?4) AND (?5 = '' OR e.est_date <= ?5)
     ORDER BY e.est_date DESC, e.seq DESC LIMIT ?2 OFFSET ?3`,
    q.trim(),
    PAGE + 1,
    (pageNo - 1) * PAGE,
    range.from,
    range.to,
  );
  const [counts, rows] = await Promise.all([countsQuery, rowsQuery]);
  const link = (params: Record<string, string>) => `/estimates?${new URLSearchParams({ q, show, ...period, ...params })}`;

  return (
    <div className="space-y-6">
      {/* The tab bar already says where he is, so the title is for screen readers only */}
      <h1 className="sr-only">Estimates</h1>
      <div className="space-y-3">
      <form>
        {show && <input type="hidden" name="show" value={show} />}
        {Object.entries(period).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
        <input className="input rounded-full" name="q" defaultValue={q} type="search" placeholder="Search name, place or number" />
      </form>
      <PeriodBar range={range} path="/estimates" today={now} keep={{ q, show }} />
      {billable && <p className="font-medium">Which estimate did you receive money for?</p>}
      <div className="scroll-row">
        {STAGES.map((item, i) => (
          <Link key={item.value} href={link({ show: item.value, page: "1" })} className={`chip shrink-0 ${stage.value === item.value ? "border-ink bg-ink text-white" : ""}`}>
            {item.label}
            <span className={`tabular-nums ${stage.value === item.value ? "text-white/60" : "text-muted"}`}>{counts?.[`c${i}`] ?? 0}</span>
          </Link>
        ))}
      </div>
      </div>
      <div>
        {rows.length === 0 ? (
          <div className="py-14 text-center">
            <p className="text-muted">{q || show || range.period !== "all" ? "Nothing here." : "No estimates yet."}</p>
            <Link href="/estimates/new" className="btn btn-primary mt-4">+ New estimate</Link>
          </div>
        ) : (
          rows.slice(0, PAGE).map((row) => <EstimateRow key={row.id} row={row} s={s} />)
        )}
      </div>
      <Link href="/estimates/old" className="link inline-block text-sm text-muted">Add a balance from before the app</Link>
      <div className="flex gap-2">
        {pageNo > 1 && <Link className="btn btn-quiet" href={link({ page: String(pageNo - 1) })}>← Newer</Link>}
        {rows.length > PAGE && <Link className="btn btn-quiet" href={link({ page: String(pageNo + 1) })}>Older →</Link>}
      </div>
    </div>
  );
}
