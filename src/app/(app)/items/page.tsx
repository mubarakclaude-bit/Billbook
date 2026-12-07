import Link from "next/link";
import { ActionForm, Submit } from "@/components/forms";
import { photosOn } from "@/lib/photos";
import { Photo, PhotoBlank, PhotoField } from "@/components/photo";
import { removeItemAction, saveItemAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { SearchBox } from "@/components/search-box";
import { hay, matchSql } from "@/lib/search";
import { all } from "@/lib/db";
import type { Category } from "@/lib/estimates";
import { rs, toMajor } from "@/lib/money";
import { getSettings } from "@/lib/settings";

type Item = { id: number; name: string; note: string; unit: string; rate: number; cost: number; needs_cloth: number; photo_v: number };

const UNITS = ["Rft", "Sq.ft", "Mtr", "Nos.", "Ft"];
const TABS: { key: Category; label: string; hint: string; add: string }[] = [
  { key: "curtain", label: "Curtains", hint: "The curtain and blind types you make, priced per running foot or per sq.ft.", add: "Add a curtain type" },
  { key: "cloth", label: "Cloths", hint: "Type what you pay per metre. The selling price is worked out for you.", add: "Add a cloth" },
  { key: "other", label: "Other", hint: "Motors, tracks, remotes, installation and anything else you sell.", add: "Add a product" },
];

/** The boxes differ by category: a cloth only needs its name and what the shop pays for it. */
function Fields({ category, item, currency }: { category: Category; item?: Item; currency: string }) {
  return (
    <>
      <input type="hidden" name="category" value={category} />
      <label className="col-span-2"><span className="label">Name</span><input className="input" name="name" defaultValue={item?.name} required /></label>
      {category === "cloth" ? (
        <label className="col-span-2">
          <span className="label">Purchase price per metre ({currency})</span>
          <input className="input" name="rate" inputMode="decimal" defaultValue={item ? toMajor(item.cost) : ""} required />
        </label>
      ) : (
        <>
          <label><span className="label">Price ({currency})</span><input className="input" name="rate" inputMode="decimal" defaultValue={item ? toMajor(item.rate) : ""} required /></label>
          <label><span className="label">Per</span><input className="input" name="unit" list="units" defaultValue={item?.unit ?? (category === "curtain" ? "Rft" : "Nos.")} /></label>
        </>
      )}
      {category === "curtain" && (
        <label className="col-span-2 flex min-h-11 items-center gap-3">
          <input type="checkbox" name="needs_cloth" defaultChecked={item ? Boolean(item.needs_cloth) : true} className="h-5 w-5 accent-[var(--color-brand)]" />
          <span>Cloth is charged separately with this type</span>
        </label>
      )}
      {category === "other" && (
        <label className="col-span-2"><span className="label">Note (optional)</span><input className="input" name="note" defaultValue={item?.note} /></label>
      )}
    </>
  );
}

export default async function ItemsPage({ searchParams }: { searchParams: Promise<{ show?: string; q?: string }> }) {
  await requireUser();
  const [s, photos] = await Promise.all([getSettings(), photosOn()]);
  const { show, q = "" } = await searchParams;
  const m = matchSql(hay("name", "note", "category", "unit"), q, 2);
  const tab = TABS.find((t) => t.key === show) ?? TABS[0];
  // Searching looks through every category at once; with nothing typed the list shows the chosen category
  const searching = q.trim() !== "";
  const items = await all<Item & { category: Category }>(
    `SELECT id, name, note, unit, rate, cost, needs_cloth, photo_v, category FROM items
     WHERE active = 1 AND (?1 = '' OR category = ?1) AND ${m.sql} ORDER BY category = 'curtain' DESC, category = 'cloth' DESC, position, id LIMIT 200`,
    searching ? "" : tab.key,
    ...m.params,
  );
  const money = (minor: number) => rs(minor, s.currency);

  return (
    <div className="space-y-6">
      <h1 className="h1">Products</h1>
      <div className="space-y-3">
        <SearchBox placeholder="Search products, cloths and more" />
        {!searching && (
          <div className="flex rounded-full bg-soft p-1">
            {TABS.map((t) => (
              <Link key={t.key} href={`/items?show=${t.key}`} className={`flex min-h-10 flex-1 items-center justify-center rounded-full text-sm font-semibold ${tab.key === t.key ? "bg-white text-ink" : "text-muted"}`}>
                {t.label}
              </Link>
            ))}
          </div>
        )}
      </div>
      {!searching && (
        <>
          <p className="text-sm text-muted">
            {tab.hint}
            {tab.key === "cloth" && <> Selling price is the purchase price plus {money(s.cloth_margin)}; change that amount in Settings.</>}
          </p>
          <details className="card">
            <summary className="cursor-pointer font-semibold text-brand">+ {tab.add}</summary>
            <ActionForm action={saveItemAction} className="mt-4 grid grid-cols-2 gap-3">
              <Fields category={tab.key} currency={s.currency} />
              {photos && <p className="col-span-2 text-xs text-muted">You can add a photo once it is saved: open it in the list below.</p>}
              <div className="col-span-2"><Submit>{tab.add}</Submit></div>
            </ActionForm>
          </details>
        </>
      )}
      <datalist id="units">{UNITS.map((unit) => <option key={unit} value={unit} />)}</datalist>

      <div>
        {items.length === 0 && <p className="py-8 text-center text-muted">{searching ? "No product matches." : "Nothing here yet."}</p>}
        {items.map((item) => (
          <details key={item.id} className="border-b border-line">
            <summary className="flex cursor-pointer list-none items-center gap-3 py-3">
              {photos && (item.photo_v > 0 ? <Photo id={item.id} v={item.photo_v} alt="" className="w-14 shrink-0" /> : <PhotoBlank className="w-14 shrink-0" />)}
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{item.name}</div>
                <div className="text-sm text-muted">
                  {searching && <span className="font-medium">{TABS.find((t) => t.key === item.category)?.label.replace(/s$/, "")} · </span>}{item.category === "cloth" ? `You pay ${money(item.cost)}` : item.category === "curtain" ? (item.needs_cloth ? "+ cloth" : "Cloth not needed") : item.note}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="font-semibold tabular-nums">{money(item.rate)}</div>
                <div className="text-xs text-muted">{item.unit ? `per ${item.unit}` : "unit not set"}</div>
              </div>
            </summary>
            <div className="pb-5">
              <ActionForm action={saveItemAction} className="grid grid-cols-2 gap-3">
                <input type="hidden" name="id" value={item.id} />
                {photos && <PhotoField id={item.id} v={item.photo_v} name={item.name} />}
                <Fields category={item.category} item={item} currency={s.currency} />
                <div className="col-span-2"><Submit>Save</Submit></div>
              </ActionForm>
              <form action={removeItemAction} className="mt-3">
                <input type="hidden" name="id" value={item.id} />
                <Submit className="link text-sm text-muted" confirm={`Remove "${item.name}" from your products?`}>Remove</Submit>
              </form>
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
