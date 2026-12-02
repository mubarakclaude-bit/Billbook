import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { notFound } from "next/navigation";
import { ActionForm, Submit } from "@/components/forms";
import { setStockAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { showDate } from "@/lib/dates";
import { all, first } from "@/lib/db";
import { fmtQty, rs, toMajor } from "@/lib/money";
import { customerLabel, getSettings } from "@/lib/settings";
import type { StockItem } from "@/lib/stock";

type Move = { id: number; move_date: string; qty: number; kind: "purchase" | "use" | "set"; unit_price: number; estimate_id: number | null; seq: number | null; name: string | null; place: string | null };

const KINDS = { purchase: "Bought", use: "Used", set: "Stock set" };

export default async function StockItemPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const s = await getSettings();
  const stockId = Number((await params).id);
  const [item, moves] = await Promise.all([
    first<StockItem>(
      `SELECT s.id, s.name, s.unit, s.last_price,
              ROUND(COALESCE((SELECT SUM(qty) FROM stock_moves WHERE stock_id = s.id), 0), 3) AS on_hand
       FROM stock s WHERE s.id = ?`,
      stockId,
    ),
    all<Move>(
      `SELECT m.id, m.move_date, m.qty, m.kind, m.unit_price, m.estimate_id, e.seq, c.name, c.place
       FROM stock_moves m LEFT JOIN estimates e ON e.id = m.estimate_id LEFT JOIN customers c ON c.id = e.customer_id
       WHERE m.stock_id = ? ORDER BY m.id DESC LIMIT 100`,
      stockId,
    ),
  ]);
  if (!item) notFound();
  const money = (minor: number) => rs(minor, s.currency);

  return (
    <div className="space-y-6">
      <div>
        <BackLink href="/stock">Stock</BackLink>
        <h1 className="h1 mt-1">{item.name}</h1>
      </div>

      <section className="card">
        <div className="text-sm text-muted">In hand</div>
        <div className={`text-4xl font-bold tracking-[-0.02em] tabular-nums ${item.on_hand <= 0 ? "text-wait" : ""}`}>
          {fmtQty(item.on_hand)} <span className="text-xl font-semibold text-muted">{item.unit}</span>
        </div>
        <div className="mt-1 text-sm text-muted tabular-nums">
          Last bought at {money(item.last_price)} per {item.unit}
          {item.on_hand > 0 && <> · worth {money(Math.round(item.on_hand * item.last_price))}</>}
        </div>
        {item.on_hand < 0 && <p className="mt-2 text-sm font-medium text-wait">More was used than the app knew about. Count the shelf and set the right amount below.</p>}
        <Link href={`/purchases?name=${encodeURIComponent(item.name)}`} className="btn btn-primary mt-4 w-full">Buy more</Link>
      </section>

      <details className="card">
        <summary className="cursor-pointer font-semibold">Set the amount in hand</summary>
        <p className="mt-2 text-sm text-muted">After counting the shelf, or for wastage. This is not counted as an expense.</p>
        <ActionForm action={setStockAction} className="mt-3 grid grid-cols-2 gap-3">
          <input type="hidden" name="stock_id" value={item.id} />
          <label><span className="label">In hand now ({item.unit})</span><input className="input" name="qty" inputMode="decimal" defaultValue={fmtQty(item.on_hand)} required /></label>
          <label><span className="label">Price per {item.unit} ({s.currency})</span><input className="input" name="price" inputMode="decimal" defaultValue={toMajor(item.last_price).replace(/\.00$/, "")} /></label>
          <Submit className="btn btn-primary col-span-2">Set stock</Submit>
        </ActionForm>
      </details>

      <section>
        <h2 className="h2 mb-1">History</h2>
        {moves.map((move) => (
          <div key={move.id} className="flex items-center justify-between gap-3 border-b border-line py-3">
            <div className="min-w-0">
              <div className="truncate font-semibold">
                {KINDS[move.kind]}
                {move.kind === "use" && move.estimate_id && (
                  <> for <Link href={`/estimates/${move.estimate_id}`} className="underline underline-offset-2">{move.name ? customerLabel({ name: move.name, place: move.place ?? "" }) : `estimate ${move.seq}`}</Link></>
                )}
              </div>
              <div className="text-sm text-muted tabular-nums">{showDate(move.move_date)}{move.kind !== "set" && ` · ${money(move.unit_price)} per ${item.unit}`}</div>
            </div>
            <div className={`shrink-0 font-semibold tabular-nums ${move.qty < 0 ? "" : "text-good"}`}>
              {move.qty > 0 ? "+ " : "− "}{fmtQty(Math.abs(move.qty))} {item.unit}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
