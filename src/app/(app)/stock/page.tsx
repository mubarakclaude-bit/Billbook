import { SearchBox } from "@/components/search-box";
import { matches } from "@/lib/search";
import Link from "next/link";
import { ActionForm, Submit } from "@/components/forms";
import { setStockAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { all } from "@/lib/db";
import { fmtQty, rs } from "@/lib/money";
import { getSettings } from "@/lib/settings";
import { stockList } from "@/lib/stock";

/** Counts as "running low" at or below this many units left */
const LOW_AT = 5;

export default async function StockPage({ searchParams }: { searchParams: Promise<{ q?: string; show?: string }> }) {
  await requireUser();
  const s = await getSettings();
  const { q = "", show = "" } = await searchParams;
  const [items, cloths] = await Promise.all([
    stockList(),
    all<{ name: string }>("SELECT name FROM items WHERE category = 'cloth' AND active = 1 ORDER BY position, id"),
  ]);
  const money = (minor: number) => rs(minor, s.currency);
  const value = items.reduce((sum, item) => sum + Math.max(item.on_hand, 0) * item.last_price, 0);
  const out = items.filter((item) => item.on_hand <= 0);
  const low = items.filter((item) => item.on_hand > 0 && item.on_hand <= LOW_AT).length;
  const shown = items.filter((item) => matches(`${item.name} ${item.unit}`, q) && (show === "out" ? item.on_hand <= 0 : show === "low" ? item.on_hand > 0 && item.on_hand <= LOW_AT : true));
  const FILTERS = [["", "All", items.length], ["out", "Finished", out.length], ["low", "Running low", low]] as const;
  const link = (value: string) => `/stock?${new URLSearchParams(Object.entries({ q, show: value }).filter(([, v]) => v))}`;

  return (
    <div className="space-y-6">
      {/* The tab bar already says where he is, so the title is for screen readers only; Buy sits on the stock card */}
      <h1 className="sr-only">Stock</h1>

      {/* The whole shelf at a glance */}
      <section className="grid grid-cols-3 gap-2">
        <div className="col-span-3 flex items-start justify-between gap-3 rounded-[1.75rem] bg-ink p-5 text-white sm:col-span-1 sm:block">
          <div className="min-w-0">
            <div className="text-sm text-[#a4a4a5]">Stock is worth</div>
            <div className="text-3xl font-bold tracking-[-0.02em] tabular-nums">{money(Math.round(value))}</div>
            <div className="text-xs text-[#a4a4a5]">at the latest buying prices</div>
          </div>
          <Link href="/purchases" className="btn btn-primary shrink-0 sm:mt-4">+ Buy</Link>
        </div>
        <Link href="/stock" className="card col-span-3 flex items-center justify-between sm:col-span-1 sm:block">
          <div className="text-sm text-muted">Items in stock</div>
          <div className="text-2xl font-bold tabular-nums">{items.length - out.length}</div>
        </Link>
        <Link href="/stock?show=out" className="card col-span-3 flex items-center justify-between sm:col-span-1 sm:block">
          <div className="text-sm text-muted">Finished or to check</div>
          <div className={`text-2xl font-bold tabular-nums ${out.length ? "text-wait" : ""}`}>{out.length}</div>
        </Link>
      </section>

      <div className="space-y-3">
        <SearchBox placeholder="Search stock" />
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
        {items.length === 0 && (
          <p className="py-8 text-center text-muted">Nothing in stock yet. Tap Buy when you purchase something, or add what you already have below.</p>
        )}
        {items.length > 0 && shown.length === 0 && <p className="py-8 text-center text-muted">Nothing matches.</p>}
        {shown.map((item) => (
          <Link key={item.id} href={`/stock/${item.id}`} className="row -mx-3 rounded-2xl px-3">
            <div className="min-w-0">
              <div className="truncate font-semibold">{item.name}</div>
              <div className="text-sm text-muted tabular-nums">{money(item.last_price)} per {item.unit}</div>
            </div>
            <div className="shrink-0 text-right">
              <div className={`font-semibold tabular-nums ${item.on_hand <= 0 ? "text-wait" : ""}`}>{fmtQty(item.on_hand)} {item.unit}</div>
              <div className="text-xs text-muted tabular-nums">
                {item.on_hand < 0 ? "Check the shelf" : item.on_hand === 0 ? "Finished" : money(Math.round(item.on_hand * item.last_price))}
              </div>
            </div>
          </Link>
        ))}
      </div>

      <details className="card">
        <summary className="cursor-pointer font-semibold">Add something you already have</summary>
        <p className="mt-2 text-sm text-muted">For stock bought before you started using the app. This is not counted as an expense.</p>
        <ActionForm action={setStockAction} className="mt-3 grid grid-cols-2 gap-3">
          <label className="col-span-2">
            <span className="label">Item</span>
            <input className="input" name="name" list="cloth-names" placeholder="e.g. Clamp 1 inch, Dimout" required />
            <datalist id="cloth-names">{cloths.map((c) => <option key={c.name} value={c.name} />)}</datalist>
          </label>
          <label>
            <span className="label">Kept by</span>
            <select className="input" name="unit" defaultValue="Nos.">
              <option value="Nos.">Count</option>
              <option value="Mtr">Length (metres)</option>
            </select>
          </label>
          <label><span className="label">In hand now</span><input className="input" name="qty" inputMode="decimal" placeholder="0" required /></label>
          <label className="col-span-2"><span className="label">Price each or per metre ({s.currency}, optional)</span><input className="input" name="price" inputMode="decimal" /></label>
          <Submit className="btn btn-primary col-span-2">Add to stock</Submit>
        </ActionForm>
      </details>
    </div>
  );
}
