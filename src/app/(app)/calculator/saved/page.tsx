import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { SortSelect } from "@/components/sort-select";
import { requireAnyUser } from "@/lib/auth";
import { onlyMine } from "@/lib/calculations";
import { all } from "@/lib/db";
import { rs } from "@/lib/money";
import { customerLabel, getSettings } from "@/lib/settings";
import { ago, daysSince } from "@/lib/tips";

type Saved = { id: number; name: string; place: string; phone: string; note: string; total: number; kinds: string; windows: number; updated_at: string; estimate_id: number | null; estimate_seq: number | null; saved_by: string };

// How the list can be ordered, said plainly
const SORTS = [
  ["changed", "Last changed", "c.updated_at DESC, c.id DESC"],
  ["new", "Newest first", "c.created_at DESC, c.id DESC"],
  ["old", "Oldest first", "c.created_at, c.id"],
  ["name", "Customer name", "c.name COLLATE NOCASE, c.id DESC"],
  ["big", "Biggest amount", "c.total DESC, c.id DESC"],
] as const;
const SHOW = [
  ["", "All"],
  ["open", "No estimate yet"],
  ["done", "Estimate made"],
] as const;

export default async function SavedCalculationsPage({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string; show?: string; sort?: string }> }) {
  const user = await requireAnyUser();
  const owner = user.role === "owner";
  const mine = onlyMine(user);
  const s = await getSettings();
  const { q = "", kind = "", show = "", sort = "changed" } = await searchParams;
  const order = SORTS.find(([value]) => value === sort) ?? SORTS[0];
  const status = show === "open" ? "AND e.id IS NULL" : show === "done" ? "AND e.id IS NOT NULL" : "";
  const [rows, kinds] = await Promise.all([
    all<Saved>(
      `SELECT c.id, c.name, c.place, c.phone, c.note, c.total, c.kinds, c.windows, c.updated_at, c.saved_by, e.id AS estimate_id, e.seq AS estimate_seq
       FROM calculations c LEFT JOIN estimates e ON e.id = c.estimate_id
       WHERE (?1 = '' OR c.name LIKE '%' || ?1 || '%' OR c.place LIKE '%' || ?1 || '%' OR c.phone LIKE '%' || ?1 || '%' OR c.note LIKE '%' || ?1 || '%')
         AND (?2 = '' OR instr('|' || c.kinds || '|', '|' || ?2 || '|') > 0) ${status}${mine}
       ORDER BY ${order[2]} LIMIT 200`,
      q.trim(),
      kind,
    ),
    // Every curtain type used in a saved calculation, for the chips
    all<{ kinds: string }>(`SELECT DISTINCT kinds FROM calculations c WHERE kinds <> ''${mine}`),
  ]);
  const allKinds = [...new Set(kinds.flatMap((k) => k.kinds.split("|")))].sort((a, b) => a.localeCompare(b));
  const link = (params: Record<string, string>) => `/calculator/saved?${new URLSearchParams(Object.entries({ q, kind, show, sort, ...params }).filter(([, v]) => v))}`;

  return (
    <div className="space-y-6">
      <header>
        <BackLink href="/calculator">Calculator</BackLink>
        <h1 className="h1 mt-1">Saved calculations</h1>
        <p className="mt-1 text-muted">{owner ? "Open one to change the sizes or make its estimate." : "The calculations you saved. Open one to change the sizes."}</p>
      </header>

      <div className="space-y-3">
        <form>
          {kind && <input type="hidden" name="kind" value={kind} />}
          {show && <input type="hidden" name="show" value={show} />}
          {sort && <input type="hidden" name="sort" value={sort} />}
          <input className="input rounded-full" name="q" defaultValue={q} type="search" placeholder="Search name, place, phone or note" />
        </form>
        {owner && <div className="scroll-row">
          <div className="flex w-fit shrink-0 rounded-full bg-soft p-1" role="group" aria-label="Estimate made or not">
            {SHOW.map(([value, label]) => (
              <Link key={value} href={link({ show: value })} aria-current={show === value ? "true" : undefined} className={`flex min-h-10 items-center rounded-full px-3.5 text-sm font-semibold whitespace-nowrap ${show === value ? "bg-white text-ink" : "text-muted"}`}>
                {label}
              </Link>
            ))}
          </div>
        </div>}
        {allKinds.length > 1 && (
          <div className="scroll-row" role="group" aria-label="Curtain type">
            <Link href={link({ kind: "" })} className={`chip shrink-0 ${!kind ? "border-ink bg-ink text-white" : ""}`}>All types</Link>
            {allKinds.map((k) => (
              <Link key={k} href={link({ kind: k })} className={`chip shrink-0 ${kind === k ? "border-ink bg-ink text-white" : ""}`}>{k}</Link>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-muted">{rows.length} {rows.length === 1 ? "calculation" : "calculations"}</span>
          <SortSelect value={order[0]} options={SORTS.map(([value, label]) => [value, label])} />
        </div>
      </div>

      <div>
        {rows.length === 0 && (
          <p className="py-10 text-center text-muted">{q || kind || show ? "Nothing matches." : "Nothing saved yet. In the calculator, tap Save for later."}</p>
        )}
        {rows.map((row) => (
          <Link key={row.id} href={`/calculator?calc=${row.id}`} className="block border-b border-line py-4 last:border-0 hover:bg-soft -mx-3 rounded-2xl px-3">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="truncate font-semibold">{customerLabel(row)}</div>
                <div className="truncate text-sm text-muted">{row.kinds.split("|").filter(Boolean).join(", ") || "No type"} · {row.windows} window{row.windows === 1 ? "" : "s"}</div>
                {row.note && <div className="truncate text-sm">{row.note}</div>}
              </div>
              <div className="shrink-0 text-right">
                <div className="font-semibold tabular-nums">{rs(row.total, s.currency)}</div>
                {owner && <span className={`badge ${row.estimate_id ? "bg-good-soft text-good" : "bg-soft text-ink"}`}>{row.estimate_id ? `Estimate ${s.quote_prefix}${row.estimate_seq}` : "No estimate yet"}</span>}
              </div>
            </div>
            <div className="mt-1 text-xs text-muted">
              Changed {ago(daysSince(row.updated_at))}
              {owner && row.saved_by && <> · <span className="font-semibold text-ink">Saved by {row.saved_by}</span></>}
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
