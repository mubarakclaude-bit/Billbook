import Link from "next/link";
import { ActionForm, Submit } from "@/components/forms";
import { saveCustomerAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { all } from "@/lib/db";
import { fmt } from "@/lib/money";
import { getSettings } from "@/lib/settings";

type Row = { id: number; name: string; place: string; phone: string; balance: number };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireUser();
  const s = await getSettings();
  const q = ((await searchParams).q ?? "").trim();
  const rows = await all<Row>(
    `SELECT c.id, c.name, c.place, c.phone,
            (SELECT COALESCE(SUM(total), 0) FROM estimates WHERE customer_id = c.id AND status = 'confirmed')
          - (SELECT COALESCE(SUM(b.amount), 0) FROM bills b JOIN estimates e ON e.id = b.estimate_id
             WHERE e.customer_id = c.id AND b.status = 'active') AS balance
     FROM customers c
     WHERE ?1 = '' OR c.name LIKE '%' || ?1 || '%' OR c.place LIKE '%' || ?1 || '%' OR c.phone LIKE '%' || ?1 || '%'
     ORDER BY c.name COLLATE NOCASE LIMIT 300`,
    q,
  );
  return (
    <div className="space-y-6">
      <h1 className="h1">Customers</h1>
      <form>
        <input className="input rounded-full" name="q" defaultValue={q} type="search" placeholder="Search by name, place or phone" />
      </form>
      <div>
        {rows.length === 0 && <p className="py-10 text-center text-muted">{q ? "Nobody matches your search." : "Customers are added automatically when you make an estimate."}</p>}
        {rows.map((row) => (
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
