"use client";

import { useState } from "react";
import { ActionForm, Submit } from "@/components/forms";
import { addPurchaseAction } from "@/lib/actions";
import { parseMoney, rs, toMajor } from "@/lib/money";
import { oddPrice, RULES } from "@/lib/tips";

export type Known = { name: string; price: number; unit: string; category: string; cloth: boolean };

/**
 * One purchase: what was bought and its price, with a count or length if useful.
 * Names used before (and the shop's cloths) are suggested under the box, so the same thing is always spelled the same.
 */
export function PurchaseForm({ known, currency, today, start = "", tips = false }: { known: Known[]; currency: string; today: string; start?: string; tips?: boolean }) {
  // "Buy more" on a stock item opens this form with that item and its last price filled in
  const first = known.find((k) => k.name.toLowerCase() === start.trim().toLowerCase());
  const [name, setName] = useState(first?.name ?? start);
  const [price, setPrice] = useState(first ? toMajor(first.price).replace(/\.00$/, "") : "");
  const [qty, setQty] = useState("");
  // Bought by count (pieces, boxes) or by length (metres)
  const [chosen, setMeasure] = useState<"count" | "length">(first && /^m/i.test(first.unit) ? "length" : "count");
  const [category, setCategory] = useState("");
  const [picked, setPicked] = useState(Boolean(first));

  const typed = name.trim().toLowerCase();
  const matches = typed && !picked ? known.filter((k) => k.name.toLowerCase().includes(typed)).slice(0, 5) : [];
  const cloth = known.find((k) => k.cloth && k.name.toLowerCase() === typed);
  // A cloth is always bought by length, even when its name was typed by hand
  const measure = cloth ? "length" : chosen;
  const unit = measure === "length" ? "Mtr" : "Nos.";
  const priceMinor = parseMoney(price);
  // What this cost the last time it was bought, to catch a slip such as 2100 for 210
  const last = tips ? known.find((k) => k.name.toLowerCase() === typed)?.price : undefined;
  const total = priceMinor !== null ? Math.round(priceMinor * (Number(qty) > 0 ? Number(qty) : 1)) : 0;

  return (
    // The key clears the boxes after a purchase is added
    <ActionForm
      action={async (state, form) => {
        const result = await addPurchaseAction(state, form);
        if (result.ok) {
          setName("");
          setPrice("");
          setQty("");
          setMeasure("count");
          setCategory("");
          setPicked(false);
        }
        return result;
      }}
      className="card grid grid-cols-2 gap-3"
    >
      <div className="col-span-2">
        <label className="label" htmlFor="purchase-name">What did you buy</label>
        <input
          className="input"
          id="purchase-name"
          name="name"
          autoComplete="off"
          placeholder="e.g. Screws 2 inch, Dimout"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setPicked(false);
          }}
          required
        />
        {matches.length > 0 && (
          <div className="mt-1.5 space-y-1">
            {matches.map((k) => (
              <button
                key={k.name}
                type="button"
                className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-soft px-4 py-2 text-left text-sm"
                onClick={() => {
                  setName(k.name);
                  setPrice(toMajor(k.price).replace(/\.00$/, ""));
                  setMeasure(/^m/i.test(k.unit) ? "length" : "count");
                  setCategory(k.category);
                  setPicked(true);
                }}
              >
                <span className="truncate font-medium">{k.name}</span>
                <span className="shrink-0 text-muted tabular-nums">{rs(k.price, currency)}{k.unit && ` / ${k.unit}`}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <input type="hidden" name="unit" value={unit} />
      <label className="col-span-2">
        <span className="label">Price ({currency}) {measure === "length" ? "per metre" : "each"}</span>
        <input className="input" name="price" inputMode="decimal" placeholder="0" value={price} onChange={(e) => setPrice(e.target.value)} required />
        {oddPrice(priceMinor, last, RULES.buyTimes) && (
          <span className="mt-1.5 block text-sm font-medium text-wait" role="alert">Last time this was {rs(last ?? 0, currency)}. Is {rs(priceMinor ?? 0, currency)} right?</span>
        )}
      </label>
      <label>
        <span className="label">Bought by</span>
        <select className="input" aria-label="Bought by count or length" disabled={Boolean(cloth)} value={measure} onChange={(e) => setMeasure(e.target.value === "length" ? "length" : "count")}>
          <option value="count">Count</option>
          <option value="length">Length</option>
        </select>
      </label>
      <label>
        <span className="label">{measure === "length" ? "Metres" : "How many"}</span>
        <input className="input" name="qty" inputMode="decimal" placeholder="Leave empty if not stocked" value={qty} onChange={(e) => setQty(e.target.value)} />
      </label>
      <label className="col-span-2">
        <span className="label">Date</span>
        <input className="input" name="exp_date" type="date" defaultValue={today} max={today} required />
      </label>
      {!cloth && (
        <label className="col-span-2">
          <span className="label">Kind (optional)</span>
          <input className="input" name="category" list="purchase-kinds" placeholder="Fittings, Hardware, Tools" value={category} onChange={(e) => setCategory(e.target.value)} />
        </label>
      )}
      <datalist id="purchase-kinds">{[...new Set(known.filter((k) => !k.cloth && k.category).map((k) => k.category))].map((c) => <option key={c} value={c} />)}</datalist>
      {cloth && <p className="col-span-2 text-sm text-muted">This is one of your cloths. Its purchase price and selling price will be updated to match.</p>}
      <div className="col-span-2 flex items-center justify-between gap-3">
        <div>
          <div className="text-xs text-muted">Total</div>
          <div className="text-xl font-bold tabular-nums">{rs(total, currency)}</div>
        </div>
        <Submit className="btn btn-primary px-8 py-3.5 text-base">Add purchase</Submit>
      </div>
    </ActionForm>
  );
}
