"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { BottomSheet } from "@/components/bottom-sheet";
import { deviceRules, type SavedCalc } from "@/components/calculator";
import { saveCalculationAction } from "@/lib/actions";
import { calcWindow, kindOf, linesFor, type Rules, type WindowRow } from "@/lib/curtain-calc";
import type { Customer, Item } from "@/lib/estimates";
import { clothLook, ICON, lookOf, PRESETS, SIDE_LOOKS, swatch, typeColor, type Look } from "./looks";
import { createScene, type Insets, type Scene, type View } from "./scene";
import { SCALE, Tape } from "./tape";
import css from "./studio.module.css";

// Window Studio (beta): the curtain calculator as a 3D picture. Every quantity and price comes from
// linesFor() and calcWindow() in src/lib/curtain-calc.ts, the very code the calculator runs, with this
// device's calculator rules. The screen only shows what they return.

type Props = { items: Item[]; customers: Customer[]; currency: string; saved?: SavedCalc; missing?: boolean; owner?: boolean; shopRules?: Rules | null };
type Sheet = null | "type" | "cloth" | "panels" | "count" | "rooms" | "details";
type Who = { name: string; place: string; phone: string; note: string };

// The studio keeps its own unsaved house on the device, apart from the calculator's
const DRAFT = "billbook-studio-v1";
const subscribe = () => () => {};

/** The studio remembers its windows on the device, so it is drawn only once the page is in the browser. */
export function StudioLoader(props: Props) {
  const inBrowser = useSyncExternalStore(subscribe, () => true, () => false);
  return inBrowser ? <Studio {...props} /> : <div className={css.root} />;
}

function readDraft(): WindowRow[] {
  try {
    const stored = JSON.parse(localStorage.getItem(DRAFT) ?? "null");
    return Array.isArray(stored?.rows) ? stored.rows : [];
  } catch {
    return [];
  }
}

const q = (n: number) => String(Math.round(n * 100) / 100);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** An amount that counts up or down to its new value, so a change is noticed */
function Amount({ value, format, className }: { value: number; format: (n: number) => string; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const shown = useRef<number | null>(null);
  // The format changes with every drawing of the screen; only a new value should start the count
  const formatRef = useRef(format);
  useLayoutEffect(() => {
    formatRef.current = format;
  });
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const from = shown.current ?? value;
    shown.current = value;
    if (from === value || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      node.textContent = formatRef.current(value);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min((now - start) / 360, 1);
      node.textContent = formatRef.current(Math.round(from + (value - from) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    // A newer value takes over from wherever the count has got to
    return () => {
      cancelAnimationFrame(raf);
      node.textContent = formatRef.current(value);
    };
  }, [value]);
  return <b ref={ref} className={className} />;
}

function Studio({ items, customers, currency, saved, missing, owner = true, shopRules = null }: Props) {
  const router = useRouter();
  // The same lists the calculator uses: curtain types measured by Ft or Sq.ft, and the cloths
  const types = items.filter((item) => item.category === "curtain" && kindOf(item.unit));
  const cloths = items.filter((item) => item.category === "cloth");
  const byId = (id: string) => items.find((item) => String(item.id) === id);
  const fresh = (key: number, room: string, from?: WindowRow): WindowRow => ({
    key,
    room,
    width: from?.unit === "cm" ? "150" : "60",
    height: from?.unit === "cm" ? "120" : "48",
    unit: from?.unit ?? "in",
    count: "1",
    itemId: from?.itemId ?? String(types[0]?.id ?? ""),
    clothId: from ? from.clothId : String(cloths[0]?.id ?? ""),
    panels: "",
  });

  // This device's calculator rules, so the studio prices exactly as the calculator does here
  // The shop's rules, the same for everyone; this device's own only until the owner's calculator has sent them
  const [rules] = useState<Rules>(() => shopRules ?? deviceRules());
  const [rows, setRows] = useState<WindowRow[]>(() => {
    const start = saved?.rows.length ? saved.rows : readDraft();
    // A window whose type is no longer in the list shows the first type instead
    return (start.length ? start : [fresh(1, "Hall")]).map((r) => (types.some((t) => String(t.id) === r.itemId) ? r : { ...r, itemId: String(types[0]?.id ?? "") }));
  });
  const [baseline, setBaseline] = useState(() => JSON.stringify(rows));
  const [cur, setCur] = useState(0);
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [who, setWho] = useState<Who>({ name: saved?.name ?? "", place: saved?.place ?? "", phone: saved?.phone ?? "", note: saved?.note ?? "" });
  const [message, setMessage] = useState<{ ok?: string; error?: string } | null>(missing ? { error: "That saved calculation is no longer there. This is a new one." } : null);
  const [saving, startSaving] = useTransition();
  const [axis, setAxis] = useState<string | null>(null);
  // Which size is being typed in the panel, if any
  const [typing, setTyping] = useState<"width" | "height" | null>(null);
  const [hinted, setHinted] = useState(false);
  const [no3d, setNo3d] = useState(false);
  const unsaved = Boolean(saved) && JSON.stringify(rows) !== baseline;

  const at = Math.min(cur, rows.length - 1);
  const row = rows[at];
  const roomName = (r: WindowRow, i: number) => r.room.trim() || `Window ${i + 1}`;
  // Whole rupees without ".00"; with paise, always two places (₹10,337.50)
  const money = (paise: number) =>
    `${currency}${currency.length > 1 ? " " : ""}${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

  // Everything the screen shows, read from the calculation's own results
  function figures(r: WindowRow) {
    const t = byId(r.itemId);
    const c = t?.needs_cloth ? byId(r.clothId) : undefined;
    const one = linesFor([r], items, rules);
    const result = one.worked[0]?.result ?? null;
    const kind = one.worked[0]?.kind ?? null;
    const count = Math.max(Math.floor(Number(r.count)) || 1, 1);
    const prod = t ? one.lines.find((line) => line.item.id === t.id) : undefined;
    const cloth = c ? one.lines.find((line) => line.item.id === c.id) : undefined;
    // The orange note only explains which of the calculation's rules changed a number
    let rule = "";
    if (prod && result) {
      const toIn = r.unit === "cm" ? 1 / 2.54 : 1;
      const wi = Number(r.width) * toIn;
      const hi = Number(r.height) * toIn;
      const raw = kind === "area" ? (wi * hi) / 144 : wi / 12;
      const each = prod.qty / count;
      rule = Math.abs(raw - each) > 0.004 ? `${q(raw)} → ${q(each)}${count > 1 ? " each" : ""}` : count > 1 ? `${q(each)} each` : "";
    }
    return { t, c, one, result, kind, count, prod, cloth, rule };
  }

  const f = figures(row);
  const house = linesFor(rows, items, rules);
  const look: Look = f.t ? lookOf(f.t) : "pleat";
  const side = SIDE_LOOKS.includes(look);
  const cl = f.c ? clothLook(f.c.name) : null;
  const toIn = row.unit === "cm" ? 1 / 2.54 : 1;
  const view: View = {
    widthIn: (Number(row.width) || 0) * toIn,
    heightIn: (Number(row.height) || 0) * toIn,
    look,
    color: cl?.color ?? typeColor(look),
    sheer: cl?.sheer ?? false,
    velvet: cl?.velvet ?? false,
    panelsEach: f.result ? f.result.panels / f.count : 0,
    extraCm: rules.extraCm,
  };
  const viewKey = JSON.stringify(view);

  // Kept on this device so a half-measured house is still there after a phone call. A saved one is kept in the database instead.
  useEffect(() => {
    if (saved) return;
    try {
      localStorage.setItem(DRAFT, JSON.stringify({ rows }));
    } catch {
      // Storage can be full or switched off; the studio still works without it
    }
  }, [rows, saved]);

  // The 3D library is loaded only on this screen
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<Scene | null>(null);
  const viewRef = useRef<View>(view);
  // The picture fills the screen; the controls float over it, and the window is framed in the space they leave
  const rootRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const insetsRef = useRef<Insets>({ top: 60, right: 60, bottom: 300, left: 0 });
  useLayoutEffect(() => {
    const root = rootRef.current;
    const top = topRef.current;
    const bottom = bottomRef.current;
    if (!root || !top || !bottom) return;
    const measure = () => {
      const box = root.getBoundingClientRect();
      const above = Math.round(top.getBoundingClientRect().bottom - box.top);
      const below = Math.round(box.bottom - bottom.getBoundingClientRect().top);
      root.style.setProperty("--top", `${above}px`);
      root.style.setProperty("--bottom", `${below}px`);
      // The room name and size above the window, the height tape beside it and the width tape below it
      insetsRef.current = { top: above + 76, right: 66, bottom: below + 62, left: 18 };
      sceneRef.current?.setInsets(insetsRef.current);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    observer.observe(top);
    observer.observe(bottom);
    return () => observer.disconnect();
  });
  useEffect(() => {
    const next = JSON.parse(viewKey) as View;
    viewRef.current = next;
    sceneRef.current?.show(next);
  }, [viewKey]);
  useEffect(() => {
    let alive = true;
    let made: Scene | null = null;
    import("three")
      .then((T) => {
        if (!alive || !canvasRef.current || !stageRef.current) return;
        made = createScene(T, canvasRef.current, stageRef.current);
        if (!made) return setNo3d(true);
        sceneRef.current = made;
        made.setInsets(insetsRef.current);
        made.show(viewRef.current);
      })
      .catch(() => alive && setNo3d(true));
    return () => {
      alive = false;
      made?.dispose();
      sceneRef.current = null;
    };
  }, []);
  useEffect(() => {
    sceneRef.current?.setOpen(open);
  }, [open]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 5000);
    return () => clearTimeout(timer);
  }, [message]);

  const change = (patch: Partial<WindowRow>) => setRows((all) => all.map((r) => (r.key === row.key ? { ...r, ...patch } : r)));

  /** One place that changes a size, from a tape or a swipe; the calculation then runs on the new size. */
  function resize(which: "width" | "height", value: number, step = 1): number {
    // A swipe counts whole numbers; the tape and typing can go finer
    const v = Math.max(Number((Math.round(value / step) * step).toFixed(2)), SCALE[row.unit].min);
    if (String(v) !== row[which]) {
      if (Number.isInteger(v) && v % (row.unit === "in" ? 12 : 30) === 0) {
        try {
          navigator.vibrate?.(6);
        } catch {}
      }
      change({ [which]: String(v), panels: "" });
    }
    return v;
  }

  function select(i: number) {
    setCur(i);
    setOpen(false);
  }

  function setUnit(to: "in" | "cm") {
    if (row.unit === to) return;
    const k = to === "cm" ? 2.54 : 1 / 2.54;
    const convert = (v: string) => (Number(v) > 0 ? String(Math.round(Number(v) * k * 10) / 10) : v);
    change({ unit: to, width: convert(row.width), height: convert(row.height) });
  }

  function addRoom(name: string) {
    // A second Bedroom becomes Bedroom 2, and so on
    let label = name;
    let n = 2;
    while (rows.some((r) => r.room.trim().toLowerCase() === label.toLowerCase())) label = `${name} ${n++}`;
    setRows((all) => [...all, fresh(Math.max(0, ...all.map((r) => r.key)) + 1, label, row)]);
    setSheet(null);
    select(rows.length);
  }

  function removeRoom(i: number) {
    setRows((all) => all.filter((_, j) => j !== i));
    select(Math.max(Math.min(at > i ? at - 1 : at, rows.length - 2), 0));
  }

  // Swipe across the window for width, up and down for height; the first few pixels pick which.
  // A longer, faster swipe moves further, so a very large window is still quick to reach.
  const swipe = useRef<{ x: number; y: number; w: number; h: number; axis: "width" | "height" | null } | null>(null);
  const endSwipe = () => {
    swipe.current = null;
    setAxis(null);
  };

  function makeEstimate() {
    const payload = house.lines.map((line) => ({
      description: line.item.name,
      note: line.note || line.item.note,
      qty: line.qty,
      unit: line.item.unit,
      rate: line.item.rate,
    }));
    // From a saved calculation the estimate starts with its customer, and remembers where it came from
    const from: Record<string, string> = saved ? { calc: String(saved.id), name: who.name, place: who.place, phone: who.phone } : {};
    router.push(`/estimates/new?${new URLSearchParams({ lines: JSON.stringify(payload), ...from })}`);
  }

  function save() {
    setMessage(null);
    const kinds = [...new Set(house.worked.filter((w) => w.item && w.result).map((w) => w.item!.name))];
    const windows = house.worked.filter((w) => w.result).reduce((sum, w) => sum + Math.max(Math.floor(Number(w.row.count)) || 1, 1), 0);
    startSaving(async () => {
      try {
        const result = await saveCalculationAction({ id: saved?.id, ...who, rows, total: house.total, kinds, windows });
        if (result.error) return setMessage({ error: result.error });
        setSheet(null);
        if (saved) {
          setBaseline(JSON.stringify(rows));
          setMessage({ ok: result.ok });
          router.refresh();
        } else {
          // The windows now live in the saved calculation, so the device's own copy starts empty again
          try {
            localStorage.setItem(DRAFT, JSON.stringify({ rows: [] }));
          } catch {}
          const id = /calc=(\d+)/.exec(result.href ?? "")?.[1];
          router.replace(id ? `/studio?calc=${id}` : "/calculator/saved");
        }
      } catch {
        setMessage({ error: "Not saved. Check your internet and try again." });
      }
    });
  }

  const typed = who.name.trim().toLowerCase();
  const matches = typed ? customers.filter((c) => `${c.name} ${c.place} ${c.phone}`.toLowerCase().includes(typed) && c.name.toLowerCase() !== typed).slice(0, 4) : [];
  const windows = rows.reduce((sum, r) => sum + Math.max(Math.floor(Number(r.count)) || 1, 1), 0);
  const icon = (l: Look) => <svg viewBox="0 0 38 28" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICON[l] }} />;
  const closeTo = saved ? "/calculator/saved" : owner ? "/more" : "/calculator";

  if (types.length === 0) {
    return (
      <div className={css.root}>
        <div className={css.app}>
          <p className="card text-muted">Add a product priced per Ft or per Sq.ft under Products, and it will appear here.</p>
          <Link href={owner ? "/more" : "/calculator"} className="btn">Back</Link>
        </div>
      </div>
    );
  }

  const openLabel = open ? (side ? "Close" : look === "vertical" ? "Turn back" : "Lower") : side ? "Open" : look === "vertical" ? "Turn" : "Raise";
  const autoPanels = f.t?.needs_cloth && Number(row.width) > 0 && Number(row.height) > 0
    ? (calcWindow({ width: Number(row.width), height: Number(row.height), unit: row.unit, count: 1, kind: f.kind ?? "length", needsCloth: true, panelsOverride: null }, rules)?.panels ?? 1)
    : 1;

  return (
    <div className={css.root} ref={rootRef}>
    <div className={css.stage} ref={stageRef}>
      <canvas
        ref={canvasRef}
        aria-label="The window and curtain in 3D. Swipe left or right for width, up or down for height."
        onPointerDown={(e) => {
          swipe.current = { x: e.clientX, y: e.clientY, w: Number(row.width) || SCALE[row.unit].min, h: Number(row.height) || SCALE[row.unit].min, axis: null };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const s = swipe.current;
          if (!s) return;
          const dx = e.clientX - s.x;
          const dy = e.clientY - s.y;
          if (!s.axis) {
            if (Math.hypot(dx, dy) < 8) return;
            s.axis = Math.abs(dx) > Math.abs(dy) ? "width" : "height";
            setHinted(true);
          }
          const d = s.axis === "width" ? dx : -dy;
          const perPx = (row.unit === "in" ? 0.25 : 0.6) * (1 + Math.abs(d) / 220);
          const v = resize(s.axis, (s.axis === "width" ? s.w : s.h) + d * perPx);
          setAxis(`${s.axis === "width" ? "Width" : "Height"} ${v} ${row.unit}`);
        }}
        onPointerUp={endSwipe}
        onPointerCancel={endSwipe}
      />
      <div className={css.hud}>
      {no3d && <div className={css.no3d}>This phone&apos;s browser cannot draw 3D. The tapes, choices and amounts still work.</div>}
      <button type="button" className={`${css.glass} ${css.roomPick}`} onClick={() => setSheet("rooms")} aria-label={`Room: ${roomName(row, at)}, ${at + 1} of ${rows.length}. Tap to switch, add or remove rooms`}>
        <b>{roomName(row, at)}</b>
        <span className={css.n}>{at + 1}/{rows.length}</span>
        <i aria-hidden="true" />
      </button>
      <div className={`${css.glass} ${css.dims}`}>
        <b>{row.width || "–"}</b> × <b>{row.height || "–"}</b> {row.unit}
      </div>
      <button type="button" className={`${css.glass} ${css.toggle}`} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
          <path d={side ? "M2 2v12M14 2v12M5 8h6M5 8l2-2M5 8l2 2M11 8l-2-2M11 8l-2 2" : "M3 2h10M8 5v9M8 5l-3 3M8 5l3 3"} />
        </svg>
        {openLabel}
      </button>
      <div className={`${css.glass} ${css.hint} ${hinted ? css.gone : ""}`}>Swipe ↔ width · ↕ height</div>
      {axis && <div className={`${css.glass} ${css.axis}`}>{axis}</div>}
      <Tape vertical unit={row.unit} value={Number(row.height) || 0} shown={row.height} onChange={(v) => resize("height", v, 0.1)} onEdit={() => setTyping("height")} />
      <Tape vertical={false} unit={row.unit} value={Number(row.width) || 0} shown={row.width} onChange={(v) => resize("width", v, 0.1)} onEdit={() => setTyping("width")} />
      </div>
    </div>
      <div className={css.app}>
        <div className={css.top} ref={topRef}>
          <div className={css.mark} aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="2.5" y="2.5" width="19" height="19" /><path d="M6 13 12 7l6 6M7 15.5h10M7 18h10" /></svg>
          </div>
          {saved ? (
            <button type="button" className={css.title} onClick={() => setSheet("details")} aria-label={`Saved for ${who.name}. Change details`}>
              <small>Saved for{unsaved && <span className={css.beta}>Not saved</span>}</small>
              <b>{who.name}</b>
            </button>
          ) : (
            <div className={css.title}>
              <small>Bill Book <span className={css.beta}>Beta</span></small>
              <b>Window Studio</b>
            </div>
          )}
          <div className={css.seg} role="group" aria-label="Measure in">
            {(["in", "cm"] as const).map((u) => (
              <button key={u} type="button" aria-pressed={row.unit === u} onClick={() => setUnit(u)}>{u === "in" ? "inch" : "cm"}</button>
            ))}
          </div>
          <Link href={closeTo} className={css.close} aria-label="Close Window Studio">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" /></svg>
          </Link>
        </div>

        <div className={css.bottom} ref={bottomRef}>
        <div className={css.choices}>
          <button type="button" className={css.choice} onClick={() => setSheet("type")}>
            <span className={css.ic}>{icon(look)}</span>
            <span className={css.tx}>
              <span className={css.k}>Curtain</span>
              <span className={css.v}>{f.t?.name ?? "Choose"}</span>
              <span className={`${css.s} ${f.rule ? css.rule : ""}`}>
                {f.prod && f.t ? `${q(f.prod.qty)} ${f.t.unit}${f.rule ? ` · ${f.rule}` : ` · ${money(f.t.rate)}`}` : "Set the size"}
              </span>
            </span>
          </button>
          <button type="button" className={css.choice} onClick={() => setSheet("cloth")} disabled={!f.t?.needs_cloth}>
            <span className={css.ic}>
              {f.c ? <i className={css.sw} style={{ background: swatch(cl!.color) }} /> : <svg viewBox="0 0 38 28" aria-hidden="true"><path d="M10 14h18" stroke="#c7c7cc" strokeWidth="2" strokeLinecap="round" /></svg>}
            </span>
            <span className={css.tx}>
              <span className={css.k}>Cloth</span>
              <span className={css.v}>{f.c ? f.c.name : f.t?.needs_cloth ? "No cloth" : "Not needed"}</span>
              <span className={css.s}>{f.c ? `${money(f.c.rate)} / ${f.c.unit.toLowerCase() === "mtr" ? "m" : f.c.unit}` : f.t?.needs_cloth ? "Tap to choose" : f.t?.name}</span>
            </span>
          </button>
          <button type="button" className={css.choice} onClick={() => setSheet("panels")} disabled={!f.t?.needs_cloth || !f.result}>
            <span className={css.ic}><b>{f.t?.needs_cloth && f.result ? f.result.panels : "—"}</b></span>
            <span className={css.tx}>
              <span className={css.k}>Panels</span>
              <span className={css.v}>{f.t?.needs_cloth && f.result ? plural(f.result.panels, "panel") : "None"}</span>
              <span className={css.s}>{f.t?.needs_cloth ? (row.panels ? "set by you" : f.count > 1 && f.result ? `${f.result.panels / f.count} each` : "worked out") : "blinds have none"}</span>
            </span>
          </button>
          <button type="button" className={css.choice} onClick={() => setSheet("count")}>
            <span className={css.ic}><b>×{f.count}</b></span>
            <span className={css.tx}>
              <span className={css.k}>Windows</span>
              <span className={css.v}>{plural(f.count, "window")}</span>
              <span className={css.s}>this size in {roomName(row, at)}</span>
            </span>
          </button>
        </div>

        <div className={css.dock} aria-live="polite">
          <div className={css.money}>
            <div>
              <span>{f.c ? f.c.name : "Cloth"}</span>
              <Amount key={`cloth${row.key}`} value={f.cloth?.amount ?? 0} format={money} />
              <i>{f.cloth && f.c ? `${q(f.cloth.qty)} m × ${money(f.c.rate)}` : f.t?.needs_cloth ? "no cloth chosen" : "not needed"}</i>
            </div>
            <div>
              <span>{f.t?.name ?? "Curtain"}</span>
              <Amount key={`prod${row.key}`} value={f.prod?.amount ?? 0} format={money} />
              <i>{f.prod && f.t ? `${q(f.prod.qty)} ${f.t.unit} × ${money(f.t.rate)}` : "set the size"}</i>
            </div>
            <div>
              <span>{roomName(row, at)}</span>
              <Amount key={`room${row.key}`} value={f.one.total} format={money} />
              <i>this room</i>
            </div>
          </div>
          <div className={css.act}>
            <div className={css.sum}>
              <span>Whole house · {plural(windows, "window")} · {plural(rows.length, "room")}</span>
              <Amount value={house.total} format={money} className={money(house.total).length > 12 ? css.huge : money(house.total).length > 9 ? css.long : undefined} />
            </div>
            <div className={css.actions}>
            <button type="button" className={`${css.btn} ${owner ? "" : css.primary}`} disabled={saving || (Boolean(saved) && !unsaved)} onClick={() => (saved ? save() : setSheet("details"))}>
              {saving ? "Saving…" : saved && !unsaved ? "Saved" : "Save"}
            </button>
            {/* A calculator user saves; only the shop makes estimates */}
            {owner && <button type="button" className={`${css.btn} ${css.primary}`} disabled={house.lines.length === 0} onClick={makeEstimate}>Make estimate</button>}
            </div>
          </div>
        </div>
        </div>
      </div>

      {message && !sheet && (
        <div className={`${css.toast} ${message.error ? css.bad : ""}`} role={message.error ? "alert" : "status"} onClick={() => setMessage(null)}>
          {message.error ?? message.ok}
        </div>
      )}

      {typing && (
        <SizeEntry
          key={`${typing}${row.key}`}
          title={`${typing === "width" ? "Width" : "Height"} of ${roomName(row, at)}`}
          unit={row.unit}
          min={SCALE[row.unit].min}
          start={row[typing]}
          onClose={() => setTyping(null)}
          onDone={(n) => {
            resize(typing, n, 0.01);
            setTyping(null);
          }}
        />
      )}

      {sheet === "type" && (
        <BottomSheet title="Curtain type" onClose={() => setSheet(null)}>
          <div className={css.grid}>
            {types.map((t) => (
              <button
                key={t.id}
                type="button"
                className={css.opt}
                aria-pressed={String(t.id) === row.itemId}
                onClick={() => {
                  change({ itemId: String(t.id), panels: "", clothId: t.needs_cloth && !row.clothId ? String(cloths[0]?.id ?? "") : row.clothId });
                  setOpen(false);
                  setSheet(null);
                }}
              >
                {icon(lookOf(t))}
                {t.name}
                <small>{money(t.rate)} / {t.unit}</small>
              </button>
            ))}
          </div>
        </BottomSheet>
      )}

      {sheet === "cloth" && (
        <BottomSheet title="Cloth" onClose={() => setSheet(null)}>
          <div className={css.grid}>
            {cloths.map((c) => (
              <button key={c.id} type="button" className={css.opt} aria-pressed={String(c.id) === row.clothId} onClick={() => { change({ clothId: String(c.id) }); setSheet(null); }}>
                <span className={css.sw} style={{ background: swatch(clothLook(c.name).color) }} />
                {c.name}
                <small>{money(c.rate)} / {c.unit.toLowerCase() === "mtr" ? "m" : c.unit}</small>
              </button>
            ))}
            <button type="button" className={css.opt} aria-pressed={!row.clothId} onClick={() => { change({ clothId: "" }); setSheet(null); }}>
              <span className={`${css.sw} ${css.none}`} />
              No cloth
              <small>stitching only</small>
            </button>
          </div>
        </BottomSheet>
      )}

      {(sheet === "panels" || sheet === "count") && (
        <Stepper
          key={sheet}
          title={sheet === "panels" ? "Panels" : `Windows in ${roomName(row, at)}`}
          start={sheet === "panels" ? Number(row.panels) || (f.result ? f.result.panels / f.count : autoPanels) : f.count}
          auto={sheet === "panels" ? autoPanels : null}
          explain={
            sheet === "panels"
              ? `Worked out from the width: ${plural(autoPanels, "panel")}.${f.count > 1 ? ` This is for each of the ${f.count} windows.` : ""}`
              : `How many windows of this same size are in ${roomName(row, at)}.`
          }
          onClose={() => setSheet(null)}
          onDone={(n) => {
            if (sheet === "panels") change({ panels: n === autoPanels ? "" : String(n) });
            else change({ count: String(n) });
            setSheet(null);
          }}
        />
      )}

      {sheet === "rooms" && (
        <Rooms
          rows={rows}
          at={at}
          label={roomName}
          amount={(r) => money(figures(r).one.total)}
          detail={(r) => {
            const x = figures(r);
            return [`${r.width || "–"} × ${r.height || "–"} ${r.unit}`, x.t?.name, x.c?.name, x.count > 1 ? `×${x.count}` : ""].filter(Boolean).join(" · ");
          }}
          onPick={(i) => {
            select(i);
            setSheet(null);
          }}
          onRemove={removeRoom}
          onAdd={addRoom}
          onClose={() => setSheet(null)}
          footer={
            <div className={css.foot}>
              <Link href="/calculator/saved">Saved calculations</Link>
              {saved ? (
                <Link href="/studio">Start a new house</Link>
              ) : (
                <button type="button" onClick={() => { if (window.confirm("Clear every room and start again?")) { setRows([fresh(1, "Hall")]); select(0); setSheet(null); } }}>
                  Start again
                </button>
              )}
            </div>
          }
        />
      )}

      {sheet === "details" && (
        <BottomSheet title={saved ? "Customer details" : owner ? "Save for later" : "Save"} onClose={() => setSheet(null)}>
          <div className="space-y-2">
            {!saved && <p className="text-sm text-muted">{owner ? "Keep this house under the customer\u2019s name. You can change the sizes later and make the estimate when they decide." : "Keep this house under the customer\u2019s name. The shop sees it straight away."}</p>}
            {owner && saved?.savedBy && <p className="text-sm font-semibold">Saved by {saved.savedBy}</p>}
            {owner && saved?.estimateId && <Link href={`/estimates/${saved.estimateId}`} className="link inline-block text-sm">Estimate {saved.estimateSeq} was made from it</Link>}
            <input className="input" placeholder="Customer name" aria-label="Customer name" autoComplete="off" autoFocus value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} />
            {matches.map((c) => (
              <button key={c.id} type="button" className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-white px-4 py-2 text-left text-sm" onClick={() => setWho({ ...who, name: c.name, place: c.place, phone: c.phone })}>
                <span className="truncate font-medium">{c.name}</span>
                <span className="shrink-0 text-muted">{[c.place, c.phone].filter(Boolean).join(" · ")}</span>
              </button>
            ))}
            <input className="input" placeholder="Place" aria-label="Place" value={who.place} onChange={(e) => setWho({ ...who, place: e.target.value })} />
            <input className="input" placeholder="Phone (optional)" aria-label="Phone" inputMode="tel" value={who.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} />
            <input className="input" placeholder="Note (optional), e.g. waiting for colour choice" aria-label="Note" value={who.note} onChange={(e) => setWho({ ...who, note: e.target.value })} />
            {message?.error && <p className="text-sm font-medium text-brand-dark" role="alert">{message.error}</p>}
            <button type="button" className="btn btn-primary mt-2 w-full py-3.5 text-base" disabled={saving || !who.name.trim()} onClick={save}>
              {saving ? "Saving…" : saved ? "Save" : "Save calculation"}
            </button>
          </div>
        </BottomSheet>
      )}
    </div>
  );
}

/** The exact size, typed with the phone's own keyboard; decimals such as 60.5 are fine */
function SizeEntry({ title, unit, min, start, onDone, onClose }: { title: string; unit: "in" | "cm"; min: number; start: string; onDone: (n: number) => void; onClose: () => void }) {
  const [text, setText] = useState(start);
  const n = Number(text.replace(",", "."));
  const bad = !text.trim() || !(n >= min && n <= 10000);
  return (
    <BottomSheet title={title} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!bad) onDone(n);
        }}
      >
        <input className="input text-center text-2xl font-semibold" inputMode="decimal" autoComplete="off" autoFocus aria-label={title} value={text} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setText(e.target.value)} />
        <p className={css.explain}>{bad ? `Enter a size of ${min} ${unit} or more.` : `In ${unit === "in" ? "inches" : "centimetres"}. Decimals are fine, like 60.5.`}</p>
        <button type="submit" className={css.done} disabled={bad}>Done</button>
      </form>
    </BottomSheet>
  );
}

/** A number picked with − and +, for panels and for windows of the same size */
function Stepper({ title, start, auto, explain, onDone, onClose }: { title: string; start: number; auto: number | null; explain: string; onDone: (n: number) => void; onClose: () => void }) {
  const [n, setN] = useState(Math.max(Math.round(start) || 1, 1));
  return (
    <BottomSheet title={title} onClose={onClose}>
      <div className={css.stepper}>
        <button type="button" aria-label="Fewer" onClick={() => setN(Math.max(1, n - 1))}>−</button>
        <b>{n}</b>
        <button type="button" aria-label="More" onClick={() => setN(n + 1)}>+</button>
      </div>
      <p className={css.explain}>{explain}</p>
      {auto !== null && n !== auto && <button type="button" className={css.link} onClick={() => setN(auto)}>Back to {auto}, as worked out</button>}
      <button type="button" className={css.done} onClick={() => onDone(n)}>Done</button>
    </BottomSheet>
  );
}

/** Every room with its size and amount: switch to one, remove one, or add a room */
function Rooms({
  rows,
  at,
  label,
  amount,
  detail,
  onPick,
  onRemove,
  onAdd,
  onClose,
  footer,
}: {
  rows: WindowRow[];
  at: number;
  label: (r: WindowRow, i: number) => string;
  amount: (r: WindowRow) => string;
  detail: (r: WindowRow) => string;
  onPick: (i: number) => void;
  onRemove: (i: number) => void;
  onAdd: (name: string) => void;
  onClose: () => void;
  footer: React.ReactNode;
}) {
  const [asking, setAsking] = useState(-1);
  const [name, setName] = useState("");
  return (
    <BottomSheet title="Rooms" onClose={onClose}>
      <div className={css.list}>
        {rows.map((r, i) =>
          i === asking ? (
            <div key={r.key} className={`${css.rrow} ${css.ask}`}>
              <span>Remove {label(r, i)}?</span>
              <button type="button" className={css.yes} onClick={() => { onRemove(i); setAsking(-1); }}>Remove</button>
              <button type="button" className={css.no} onClick={() => setAsking(-1)}>Keep</button>
            </div>
          ) : (
            <div key={r.key} className={css.rrow}>
              <button type="button" className={css.pick} onClick={() => onPick(i)}>
                <b>{label(r, i)}{i === at && <em>Now</em>}</b>
                <small>{detail(r)}</small>
              </button>
              <span className={css.amt}>{amount(r)}</span>
              {rows.length > 1 && <button type="button" className={css.del} aria-label={`Remove ${label(r, i)}`} onClick={() => setAsking(i)}>×</button>}
            </div>
          ),
        )}
      </div>
      <div className={css.h4}>Add a room</div>
      <div className={css.names}>
        {PRESETS.map((preset) => <button key={preset} type="button" onClick={() => onAdd(preset)}>+ {preset}</button>)}
      </div>
      <form className={css.custom} onSubmit={(e) => { e.preventDefault(); if (name.trim()) onAdd(name.trim().slice(0, 30)); }}>
        <input placeholder="Or type a room name" maxLength={30} autoComplete="off" aria-label="Room name" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit">Add</button>
      </form>
      {footer}
    </BottomSheet>
  );
}
