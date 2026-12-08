"use client";

import { LinePhotoControl, Photo, PhotoThumb, photoUrl } from "@/components/photo";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { BottomSheet } from "@/components/bottom-sheet";
import { saveEstimateAction, type EstimatePayload } from "@/lib/actions";
import { haptic } from "@/lib/haptics";
import { calc } from "@/lib/calc";
import type { Category, Customer, Item } from "@/lib/estimates";
import { fmtQty, parseMoney, rs, toMajor, toMinor } from "@/lib/money";
import { oddPrice, RULES } from "@/lib/tips";

/** `photo`: undefined = the product's own photo, "none" = no photo, otherwise the id of a photo added on this estimate (kept 3 weeks) */
type Line = { key: number; description: string; note: string; qty: string; unit: string; rate: string; photo?: string };
type Who = { id: number | null; name: string; place: string; phone: string };
type Draft = { customer: Who; date: string; lines: Line[]; discount: string; notes: string };

export type EditorProps = {
  customers: Customer[];
  items: Item[];
  /** False when the photo feature is switched off in More */
  photos?: boolean;
  shop: { currency: string; taxName: string };
  /** What a usual estimate comes to, in paise; 0 or missing switches the warnings off */
  usual?: number;
  tips?: boolean;
  initial: {
    id?: number;
    customer: Who;
    date: string;
    lines: { description: string; note: string; qty: number; unit: string; rate: number; photo_ref?: string }[];
    discount: number;
    taxRate: number;
    notes: string;
    /** The saved calculation this estimate is being made from */
    calcId?: number;
  };
};

const UNITS = ["Ft", "Rft", "Sq.ft", "Mtr", "Nos."];
// A new estimate is kept on the device as it is typed, so a phone call or a reload does not lose it
const DRAFT = "curtaindesk-estimate-draft-v1";
let nextKey = 1;

function loadDraft(): Draft | null {
  try {
    const draft: Draft | null = JSON.parse(localStorage.getItem(DRAFT) ?? "null");
    return draft && (draft.customer?.name || draft.lines?.length) ? draft : null;
  } catch {
    return null;
  }
}

function isRedirect(problem: unknown): boolean {
  return typeof problem === "object" && problem !== null && String((problem as { digest?: unknown }).digest ?? "").startsWith("NEXT_REDIRECT");
}

const qtyOf = (line: Line) => calc(line.qty) ?? 0;
const amountOf = (line: Line) => Math.round(qtyOf(line) * toMinor(line.rate));

/** Step two of adding an item, and the way to change one: the quantity on a number pad, the rest tucked away. */
function ItemSheet({
  line,
  isNew,
  custom,
  currency,
  usual,
  photos,
  catalogSrc,
  onSave,
  onRemove,
  onClose,
}: {
  line: Line;
  isNew: boolean;
  /** Something typed in by hand, not from the product list: only its name and price are required */
  custom: boolean;
  currency: string;
  /** The price on the product list for this item, when warnings are on */
  usual?: number;
  /** False when the photo feature is switched off in More */
  photos: boolean;
  /** The product's own photo for a name, shown until a photo is added to this estimate */
  catalogSrc: (name: string) => string | null;
  onSave: (line: Line) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(line);
  // The phone's number keyboard covers plain quantities; a sum or feet-and-inches needs its full keyboard
  const [letters, setLetters] = useState(() => line.qty !== "" && !/^\d*\.?\d*$/.test(line.qty));
  const [details, setDetails] = useState(!line.description || line.rate === "");
  const qty = calc(draft.qty);
  const price = parseMoney(draft.rate);
  // For a custom extra the count or length is optional; left empty, it counts as one
  const blankQty = custom && draft.qty.trim() === "";
  const ready = Boolean(draft.description.trim()) && price !== null && (blankQty || (qty !== null && qty > 0));
  const save = () => {
    if (ready) onSave(blankQty ? { ...draft, qty: "1" } : draft);
  };

  return (
    <BottomSheet
      title={draft.description || "New item"}
      onClose={onClose}
      action={
        isNew ? undefined : (
          <button type="button" className="shrink-0 cursor-pointer text-sm font-semibold text-brand" onClick={onRemove}>
            Remove
          </button>
        )
      }
    >
      <div>
        <div className="py-2 text-center">
          <label className="flex items-baseline justify-center gap-2">
            {/* Remounted when the keyboard type changes, so the phone swaps keyboards straight away */}
            <input
              key={letters ? "letters" : "numbers"}
              className="min-w-0 bg-transparent text-right text-[2.75rem] leading-tight font-bold tracking-[-0.02em] tabular-nums outline-none placeholder:text-[#c7c7cc]"
              style={{ width: `${Math.max(draft.qty.length, 1) + 0.5}ch` }}
              inputMode={letters ? "text" : "decimal"}
              enterKeyHint="done"
              autoComplete="off"
              autoFocus={Boolean(draft.description) && draft.rate !== ""}
              aria-label="Quantity"
              placeholder={custom ? "1" : "0"}
              value={draft.qty}
              onChange={(e) => setDraft({ ...draft, qty: letters ? e.target.value : e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1") })}
              onKeyDown={(e) => e.key === "Enter" && save()}
            />
            <span className="text-lg text-muted">{draft.unit}</span>
          </label>
          <div className="mt-1 text-sm text-muted tabular-nums">
            {letters && qty !== null && draft.qty.trim() !== String(qty) && <>= {fmtQty(qty)} {draft.unit} · </>}
            {price !== null ? (
              <>
                {rs(price, currency)}
                {draft.unit && ` per ${draft.unit}`} · <span className="font-semibold text-ink">{rs(Math.round((blankQty ? 1 : (qty ?? 0)) * price), currency)}</span>
                {custom && <span className="block text-xs">Count or length is optional</span>}
              </>
            ) : (
              <span className="text-wait">Type the price below</span>
            )}
          </div>
          {oddPrice(price, usual, RULES.priceTimes) && (
            <p className="mt-1 text-sm font-medium text-wait" role="alert">Your price for this is {rs(usual ?? 0, currency)}. Is {rs(price ?? 0, currency)} right?</p>
          )}
        </div>

        {/* The button sits right under the quantity, so it stays in view above the phone's keyboard */}
        <button type="button" className="btn btn-primary mt-2 w-full py-3.5 text-base" disabled={!ready} onClick={save}>
          {isNew ? "Add to estimate" : "Update"}
        </button>

        <div className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm">
          <button type="button" className="link text-muted" onClick={() => setLetters(!letters)}>
            {letters ? "Back to the number keyboard" : "Type a sum, or feet and inches"}
          </button>
          {!details && (
            <button type="button" className="link text-muted" onClick={() => setDetails(true)}>
              Change price, unit or note
            </button>
          )}
        </div>

        {photos && !details && (
          <div className="mt-3">
            <LinePhotoControl
              src={draft.photo === "none" ? null : draft.photo ? `/api/photo/line/${draft.photo}` : catalogSrc(draft.description)}
              onChange={(photo) => setDraft({ ...draft, photo })}
            />
          </div>
        )}

        {details && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="col-span-2">
              <span className="label">Item name</span>
              <input className="input" value={draft.description} autoFocus={!draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
            </label>
            <label>
              <span className="label">Price ({currency})</span>
              <input className="input" inputMode="decimal" placeholder="0" value={draft.rate} onChange={(e) => setDraft({ ...draft, rate: e.target.value })} />
            </label>
            <label>
              <span className="label">Unit</span>
              <input className="input" list="units" value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value })} />
            </label>
            <label className="col-span-2">
              <span className="label">Note (optional)</span>
              <input className="input" placeholder="e.g. Living room" value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
            </label>
            <datalist id="units">{UNITS.map((unit) => <option key={unit} value={unit} />)}</datalist>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}

function Editor({ customers, items, photos = true, shop, usual = 0, tips = false, initial }: EditorProps) {
  /** The product's own photo, found by name; null when the product has none or the feature is off */
  const catalogSrc = (name: string) => {
    const item = photos ? items.find((i) => i.photo_v > 0 && i.name === name) : undefined;
    return item ? photoUrl(item.id, item.photo_v) : null;
  };
  // Only a brand-new, empty estimate picks up a draft; an edit, or lines sent by the calculator, start as given
  const [draft] = useState(() => (initial.id || initial.lines.length || initial.customer.name ? null : loadDraft()));
  const [restored, setRestored] = useState(Boolean(draft));
  const [customer, setCustomer] = useState<Who>(draft?.customer ?? initial.customer);
  const [date, setDate] = useState(initial.date);
  const [lines, setLines] = useState<Line[]>(() =>
    draft
      ? draft.lines.map((line) => ({ ...line, key: nextKey++ }))
      : initial.lines.map((line) => ({
          key: nextKey++,
          description: line.description,
          note: line.note,
          qty: fmtQty(line.qty),
          unit: line.unit,
          rate: toMajor(line.rate),
          photo: line.photo_ref,
        })),
  );
  const [discount, setDiscount] = useState(draft?.discount || (initial.discount ? toMajor(initial.discount) : ""));
  const [showDiscount, setShowDiscount] = useState(initial.discount > 0 || Boolean(draft?.discount));
  const [taxRate, setTaxRate] = useState(String(initial.taxRate));
  const [notes, setNotes] = useState(draft?.notes || initial.notes);
  const [showNotes, setShowNotes] = useState(Boolean(initial.notes || draft?.notes));
  const [error, setError] = useState("");
  // Set when the same estimate was saved a moment ago: he is asked before a second one is made
  const [repeat, setRepeat] = useState<{ text: string; href?: string } | null>(null);
  const [saving, startSaving] = useTransition();
  // Which panel is open: the customer, the product list, or one item (new or existing)
  const [sheet, setSheet] = useState<
    | null
    | { kind: "customer" }
    // "clothFor" is set when a curtain type that needs cloth was just added: the list opens on cloths for it
    | { kind: "pick"; clothFor?: string }
    | { kind: "item"; line: Line; isNew: boolean; custom: boolean; needsCloth: boolean }
  >(null);
  const [tab, setTab] = useState<Category>("curtain");
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (initial.id) return;
    const data: Draft = { customer, date, lines, discount: showDiscount ? discount : "", notes: showNotes ? notes : "" };
    try {
      if (customer.name || lines.length) localStorage.setItem(DRAFT, JSON.stringify(data));
      else localStorage.removeItem(DRAFT);
    } catch {
      // Storage can be full or switched off; the estimate still works without a draft
    }
  }, [initial.id, customer, date, lines, discount, showDiscount, notes, showNotes]);

  function startFresh() {
    setCustomer({ id: null, name: "", place: "", phone: "" });
    setLines([]);
    setDiscount("");
    setShowDiscount(false);
    setNotes("");
    setShowNotes(false);
    setRestored(false);
  }

  const subtotal = lines.reduce((sum, line) => sum + amountOf(line), 0);
  const discountMinor = showDiscount ? toMinor(discount) : 0;
  const tax = Number(taxRate) || 0;
  const taxAmount = Math.round(((subtotal - discountMinor) * tax) / 100);
  const total = subtotal - discountMinor + taxAmount;

  const typed = customer.name.trim().toLowerCase();
  const matches = !customer.id && typed ? customers.filter((c) => `${c.name} ${c.place} ${c.phone}`.toLowerCase().includes(typed)).slice(0, 4) : [];
  // A search looks across every category; otherwise the chosen category is listed
  const wanted = search.trim().toLowerCase();
  const choosingCloth = sheet?.kind === "pick" && Boolean(sheet.clothFor);
  const shownItems = items.filter((item) =>
    choosingCloth
      ? item.category === "cloth" && item.name.toLowerCase().includes(wanted)
      : wanted
        ? `${item.name} ${item.note}`.toLowerCase().includes(wanted)
        : item.category === tab,
  );
  const categories = (["curtain", "cloth", "other"] as const).filter((c) => items.some((item) => item.category === c));
  const CATEGORY_NAMES: Record<Category, string> = { curtain: "Curtains", cloth: "Cloths", other: "Other" };

  function openPick(clothFor?: string) {
    setSearch("");
    setTab(clothFor ? "cloth" : "curtain");
    setSheet({ kind: "pick", clothFor });
  }

  function openNew(item?: Item, clothFor?: string) {
    const line: Line = item
      ? { key: nextKey++, description: item.name, note: clothFor ? `For ${clothFor}` : item.note, qty: "", unit: item.unit, rate: toMajor(item.rate) }
      : { key: nextKey++, description: search.trim(), note: "", qty: "", unit: "", rate: "" };
    setSearch("");
    setSheet({ kind: "item", line, isNew: true, custom: !item, needsCloth: item?.category === "curtain" && Boolean(item.needs_cloth) });
  }

  function save(again = false) {
    setError("");
    setRepeat(null);
    if (!customer.name.trim()) {
      setError("Add the customer first.");
      return setSheet({ kind: "customer" });
    }
    if (lines.length === 0) return setError("Add at least one item.");
    const payload: EstimatePayload = {
      id: initial.id,
      customer,
      date,
      lines: lines.map((line) => ({ description: line.description, note: line.note, qty: qtyOf(line), unit: line.unit, rate: line.rate, photo: line.photo })),
      discount: showDiscount ? discount : "",
      taxRate: tax,
      notes: showNotes ? notes : "",
      again,
      calcId: initial.calcId,
    };
    haptic("tap");
    startSaving(async () => {
      try {
        const result = await saveEstimateAction(payload);
        if (result?.confirm) return (haptic("error"), setRepeat({ text: result.confirm, href: result.href }));
        if (result?.error) return (haptic("error"), setError(result.error));
        if (!initial.id) localStorage.removeItem(DRAFT);
      } catch (problem) {
        // Moving to the saved estimate is reported as a thrown "redirect"; anything else is a real failure
        if (isRedirect(problem)) {
          if (!initial.id) localStorage.removeItem(DRAFT);
          haptic("success");
          throw problem;
        }
        haptic("error");
        setError("Not saved. Check your internet and tap Save again. What you typed is still here.");
      }
    });
  }

  return (
    <div className="space-y-6">
      {restored && (
        <p className="flex items-center justify-between gap-3 rounded-2xl bg-blush px-4 py-3 text-sm">
          <span>Picked up where you left off.</span>
          <button type="button" className="link shrink-0" onClick={startFresh}>Start fresh</button>
        </p>
      )}

      <section>
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <span className="label mb-0">Customer</span>
          <input className="rounded-full bg-white px-3 py-1.5 text-sm text-muted" type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <button type="button" className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 text-left" onClick={() => setSheet({ kind: "customer" })}>
          {customer.name ? (
            <span className="min-w-0 truncate">
              <span className="font-semibold">{customer.name}</span>
              <span className="text-muted">{customer.place && ` · ${customer.place}`}{customer.phone && ` · ${customer.phone}`}</span>
            </span>
          ) : (
            <span className="font-semibold"><span className="text-brand">+</span> Add customer</span>
          )}
          {customer.name && <span className="shrink-0 text-sm text-muted">Change</span>}
        </button>
      </section>

      <section>
        <div className="label">Items{lines.length > 0 && ` · ${lines.length}`}</div>
        <div className="space-y-1.5">
          {lines.map((line) => {
            const photoSrc = !photos || line.photo === "none" ? null : line.photo ? `/api/photo/line/${line.photo}` : catalogSrc(line.description);
            return (
              <div key={line.key} className="flex min-h-14 items-center gap-3 rounded-2xl bg-white py-2 pr-4 pl-2">
                {photoSrc ? <PhotoThumb src={photoSrc} name={line.description} className="w-20" /> : <span className="w-2 shrink-0" />}
                <button type="button" className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center justify-between gap-3 text-left" onClick={() => setSheet({ kind: "item", line, isNew: false, custom: false, needsCloth: false })}>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{line.description}</span>
                    <span className="block truncate text-sm text-muted tabular-nums">
                      {fmtQty(qtyOf(line))} {line.unit} × {rs(toMinor(line.rate), shop.currency)}{line.note && ` · ${line.note}`}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{rs(amountOf(line), shop.currency)}</span>
                </button>
              </div>
            );
          })}
          <button type="button" className="flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-[#aeaeb2] font-semibold" onClick={() => openPick()}>
            <span className="text-brand">+</span> Add item
          </button>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {!showDiscount && <button type="button" className="chip" onClick={() => setShowDiscount(true)}>+ Discount</button>}
          {!showNotes && <button type="button" className="chip" onClick={() => setShowNotes(true)}>+ Note for customer</button>}
        </div>
        {showDiscount && (
          <label className="flex items-center justify-between gap-3">
            <span className="font-medium">Discount ({shop.currency})</span>
            <input className="input w-36 text-right" inputMode="decimal" placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} />
          </label>
        )}
        {initial.taxRate > 0 && (
          <label className="flex items-center justify-between gap-3">
            <span className="font-medium">{shop.taxName} % <span className="text-muted">({rs(taxAmount, shop.currency)})</span></span>
            <input className="input w-36 text-right" inputMode="decimal" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} />
          </label>
        )}
        {showNotes && <textarea className="input" rows={3} placeholder="Note printed on the estimate" aria-label="Note" value={notes} onChange={(e) => setNotes(e.target.value)} />}
      </section>

      <div className="sticky bottom-4 z-10 -mx-1 rounded-[1.75rem] bg-white p-3 shadow-[0_10px_40px_rgba(0,0,0,0.14)]">
        {error && <p role="alert" className="px-2 pb-2 text-sm font-medium text-brand-dark">{error}</p>}
        {repeat && (
          <div className="mb-3 rounded-2xl bg-wait-soft p-3" role="alert">
            <p className="text-sm font-medium text-wait">{repeat.text}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {repeat.href && <Link href={repeat.href} className="btn flex-1" onClick={() => localStorage.removeItem(DRAFT)}>Open that one</Link>}
              <button type="button" className="btn btn-primary flex-1" disabled={saving} onClick={() => save(true)}>{saving ? "Saving…" : "Save another"}</button>
            </div>
          </div>
        )}
        {tips && !repeat && usual > 0 && total > usual * RULES.bigTimes && (
          <p className="px-2 pb-2 text-sm font-medium text-wait" role="alert">This is far above your usual estimate (about {rs(Math.round(usual / 100) * 100, shop.currency)}). Check the quantities and prices.</p>
        )}
        <div className="flex items-center justify-between gap-3">
          <div className="pl-2">
            <div className="text-xs font-semibold tracking-wide text-muted uppercase">Total</div>
            <div className="text-xl font-bold tabular-nums">{rs(total, shop.currency)}</div>
          </div>
          {!repeat && (
            <button type="button" className="btn btn-primary px-8 py-3.5 text-base" disabled={saving} onClick={() => save()}>
              {saving ? "Saving…" : "Save estimate"}
            </button>
          )}
        </div>
      </div>

      {sheet?.kind === "customer" && (
        <BottomSheet title="Customer" onClose={() => setSheet(null)}>
          <div className="space-y-2">
            <input className="input" placeholder="Name" aria-label="Customer name" autoComplete="off" autoFocus value={customer.name} onChange={(e) => setCustomer({ ...customer, id: null, name: e.target.value })} />
            {matches.map((c) => (
              <button
                key={c.id}
                type="button"
                className="block w-full cursor-pointer rounded-2xl bg-white px-4 py-3 text-left"
                onClick={() => {
                  setCustomer({ id: c.id, name: c.name, place: c.place, phone: c.phone });
                  setSheet(null);
                }}
              >
                <span className="font-semibold">{c.name}</span>
                <span className="text-muted">{c.place && ` · ${c.place}`}{c.phone && ` · ${c.phone}`}</span>
              </button>
            ))}
            <input className="input" placeholder="Place" aria-label="Place" value={customer.place} onChange={(e) => setCustomer({ ...customer, id: null, place: e.target.value })} />
            <input className="input" placeholder="Phone (optional)" aria-label="Phone" inputMode="tel" value={customer.phone} onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} />
            <button type="button" className="btn btn-primary mt-2 w-full py-3.5 text-base" disabled={!customer.name.trim()} onClick={() => setSheet(null)}>
              Done
            </button>
          </div>
        </BottomSheet>
      )}

      {sheet?.kind === "pick" && (
        <BottomSheet
          title={sheet.clothFor ? `Cloth for ${sheet.clothFor}` : "Add item"}
          onClose={() => setSheet(null)}
          action={
            sheet.clothFor ? (
              <button type="button" className="shrink-0 cursor-pointer text-sm font-semibold text-muted" onClick={() => setSheet(null)}>
                Skip
              </button>
            ) : undefined
          }
        >
          <input className="input rounded-full" type="search" placeholder="Search" aria-label="Search products" value={search} onChange={(e) => setSearch(e.target.value)} />
          {!wanted && !sheet.clothFor && categories.length > 1 && (
            <div className="mt-2 flex rounded-full bg-soft p-1" role="tablist">
              {categories.map((c) => (
                <button key={c} type="button" role="tab" aria-selected={tab === c} className={`min-h-9 flex-1 cursor-pointer rounded-full text-sm font-semibold ${tab === c ? "bg-white text-ink" : "text-muted"}`} onClick={() => setTab(c)}>
                  {CATEGORY_NAMES[c]}
                </button>
              ))}
            </div>
          )}
          <div className="mt-2 max-h-[50dvh] space-y-1.5 overflow-y-auto">
            {shownItems.map((item) => (
              <button key={item.id} type="button" className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-2xl bg-white px-4 py-2.5 text-left" onClick={() => openNew(item, item.category === "cloth" ? sheet.clothFor : undefined)}>
                {item.photo_v > 0 && <Photo id={item.id} v={item.photo_v} alt="" className="w-14 shrink-0" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{item.name}</span>
                  {(item.note || Boolean(item.needs_cloth)) && <span className="block truncate text-xs text-muted">{item.note || "+ cloth"}</span>}
                </span>
                <span className="shrink-0 text-sm text-muted tabular-nums">{rs(item.rate, shop.currency)}{item.unit && ` / ${item.unit}`}</span>
              </button>
            ))}
            {!sheet.clothFor && (
              <button type="button" className="flex min-h-12 w-full cursor-pointer items-center justify-center rounded-2xl border-[1.5px] border-dashed border-[#aeaeb2] px-4 font-medium text-muted" onClick={() => openNew()}>
                + {search.trim() ? `Add "${search.trim()}"` : "Something else (name and price)"}
              </button>
            )}
          </div>
        </BottomSheet>
      )}

      {sheet?.kind === "item" && (
        <ItemSheet
          key={sheet.line.key}
          line={sheet.line}
          isNew={sheet.isNew}
          custom={sheet.custom}
          currency={shop.currency}
          photos={photos}
          catalogSrc={catalogSrc}
          usual={tips ? items.find((item) => item.name.toLowerCase() === sheet.line.description.trim().toLowerCase())?.rate : undefined}
          onClose={() => setSheet(null)}
          onRemove={() => {
            setLines((all) => all.filter((l) => l.key !== sheet.line.key));
            setSheet(null);
          }}
          onSave={(line) => {
            setLines((all) => (sheet.isNew ? [...all, line] : all.map((l) => (l.key === line.key ? line : l))));
            // A curtain type priced "+ cloth" goes straight on to choosing its cloth
            if (sheet.isNew && sheet.needsCloth) openPick(line.description);
            else setSheet(null);
          }}
        />
      )}
    </div>
  );
}

const subscribe = () => () => {};

/** The editor reads a saved draft from the device, so it is drawn only once the page is in the browser. */
export function EstimateEditor(props: EditorProps) {
  const inBrowser = useSyncExternalStore(subscribe, () => true, () => false);
  return inBrowser ? <Editor {...props} /> : <div className="h-64 animate-pulse rounded-[1.75rem] bg-soft" aria-label="Loading" />;
}
