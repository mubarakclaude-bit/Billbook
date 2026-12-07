import Link from "next/link";
import { ActionForm, Submit } from "@/components/forms";
import { saveCustomerAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { all } from "@/lib/db";
import { hay, matchSql, plainPhone } from "@/lib/search";
import { SearchBox } from "@/components/search-box";
import { fmt } from "@/lib/money";
import { getSettings } from "@/lib/settings";

type Row = { id: number; name: string; place: string; phone: string; balance: number };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; show?: string }> }) {
  await requireUser();
  const s = await getSettings();
  const { q = "", show = "" } = await searchParams;
  const m = matchSql(hay("c.name", "c.place", "c.phone", plainPhone("c.phone")), q, 1);
  const rows = await all<Row>(
    `SELECT c.id, c.name, c.place, c.phone,
            (SELECT COALESCE(SUM(total), 0) FROM estimates WHERE customer_id = c.id AND status = 'confirmed')
          - (SELECT COALESCE(SUM(b.amount), 0) FROM bills b JOIN estimates e ON e.id = b.estimate_id
             WHERE e.customer_id = c.id AND b.status = 'active') AS balance
     FROM customers c
     WHERE ${m.sql}
     ORDER BY c.name COLLATE NOCASE LIMIT 600`,
    ...m.params,
  );
  const owing = rows.filter((row) => row.balance > 0).length;
  const shown = show === "owing" ? rows.filter((row) => row.balance > 0) : show === "paid" ? rows.filter((row) => row.balance <= 0) : rows;
  const FILTERS = [["", "All", rows.length], ["owing", "To collect", owing], ["paid", "Paid up", rows.length - owing]] as const;
  const link = (value: string) => `/customers?${new URLSearchParams(Object.entries({ q, show: value }).filter(([, v]) => v))}`;
  return (
    <div className="space-y-6">
      <h1 className="h1">Customers</h1>
      <div className="space-y-3">
        <SearchBox placeholder="Search name, place or phone" />
        <div className="scroll-row">
          {FILTERS.map(([value, label, n]) => (
            <Link key={value} href={link(value)} className={`chip shrink-0 ${show === value ? "border-ink bg-ink text-white" : ""}`}>
              {label}
              <span className={`tabular-nums ${show === value ? "text-white/60" : "text-muted"}`}>{n}</span>
            </Link>
          ))}
        </div>
      </div>
      <div>
        {shown.length === 0 && <p className="py-10 text-center text-muted">{q || show ? "Nobody matches." : "Customers are added automatically when you make an estimate."}</p>}
        {shown.map((row) => (
          <Link key={row.id} href={`/customers/${row.id}`} className="row -mx-2 rounded-xl px-2">
            <div className="min-w-0">
              <div className="truncate font-semibold">{row.name}</div>
              <div className="text-sm text-muted">{[row.place, row.phone].filter(Boolean).join(" · ") || "No details"}</div>
            </div>
            {row.balance > 0 && (
              <div className="shrink-0 text-right">
                <div className="font-semibold text-wait tabular-nums">{fmt(row.balance, s.currency)}</div>
                <div className="text-xs text-muted">to collect</div>
              </div>
            )}
          </Link>
        ))}
      </div>
      <details className="card">
        <summary className="cursor-pointer font-semibold">+ Add a customer without an estimate</summary>
        <ActionForm action={saveCustomerAction} className="mt-4 grid gap-3 sm:grid-cols-3">
          <input className="input" name="name" placeholder="Name" aria-label="Name" required />
          <input className="input" name="place" placeholder="Place" aria-label="Place" />
          <input className="input" name="phone" placeholder="Phone" aria-label="Phone" inputMode="tel" />
          <div><Submit>Add customer</Submit></div>
        </ActionForm>
      </details>
    </div>
  );
}
