// Curtain calculator (beta): turns window sizes into the quantities an estimate is priced on.
// Rules given by the shop owner on 2026-10-10:
//   - curtains priced per running foot (pleat, ripple fold, eyelet): running feet = window width;
//     panels = width / the width one panel covers
//   - Roman blinds, priced per sq.ft: one panel covers 45 inches of width
//   - cloth, wherever a type takes cloth: panels x (window height + 30 cm), in metres
//   - other blinds, priced per sq.ft: width x height, never less than 10 sq.ft a window (2026-10-20)
//   - running feet are rounded to the nearest whole foot (2026-10-20)

export type Rounding = "exact" | "half" | "up" | "nearest";

export type Rules = {
  /** Window width one curtain panel covers, in inches */
  panelCoverIn: number;
  /** Window width one Roman-blind panel covers, in inches */
  romanCoverIn: number;
  /** Extra cloth added to every panel's length, in centimetres */
  extraCm: number;
  panelRounding: Rounding;
  feetRounding: Rounding;
  areaRounding: Rounding;
  clothRounding: Rounding;
  /** Smallest area charged for one blind, in sq.ft (0 = no minimum) */
  minArea: number;
};

export const DEFAULT_RULES: Rules = {
  panelCoverIn: 20,
  romanCoverIn: 45,
  extraCm: 30,
  panelRounding: "up",
  // Owner's rule, 2026-10-20: running feet to the nearest whole foot (20.4 is 20, 20.6 is 21)
  feetRounding: "nearest",
  areaRounding: "exact",
  clothRounding: "half",
  // Owner's rule, 2026-10-20: anything priced per sq.ft is charged at least 10 sq.ft a window
  minArea: 10,
};

/**
 * The shop's rules as stored, checked so a bad value can never reach the calculation. Anything missing or
 * unreadable takes the default. Returns null when nothing has been stored yet.
 */
export function readRules(json: string): Rules | null {
  if (!json) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(json);
    if (!raw || typeof raw !== "object") return null;
  } catch {
    return null;
  }
  const n = (name: keyof Rules) => {
    const v = Number(raw[name]);
    return Number.isFinite(v) && v >= 0 && v <= 10_000 ? v : (DEFAULT_RULES[name] as number);
  };
  const r = (name: keyof Rules) => (["exact", "half", "up", "nearest"].includes(raw[name] as string) ? (raw[name] as Rounding) : (DEFAULT_RULES[name] as Rounding));
  return {
    panelCoverIn: n("panelCoverIn"),
    romanCoverIn: n("romanCoverIn"),
    extraCm: n("extraCm"),
    minArea: n("minArea"),
    panelRounding: r("panelRounding"),
    feetRounding: r("feetRounding"),
    areaRounding: r("areaRounding"),
    clothRounding: r("clothRounding"),
  };
}

export type Kind = "length" | "area";

/** How a product is measured, judged from its unit: Ft and Rft by width, Sq.ft by area. */
export function kindOf(unit: string): Kind | null {
  const u = unit.toLowerCase().replace(/[^a-z]/g, "");
  if (u.startsWith("sq")) return "area";
  if (u === "ft" || u === "rft" || u === "feet" || u === "foot") return "length";
  return null;
}

export function round(value: number, rule: Rounding): number {
  if (rule === "up") return Math.ceil(value - 1e-9);
  if (rule === "half") return Math.ceil(value * 2 - 1e-9) / 2;
  if (rule === "nearest") return Math.round(value + 1e-9);
  return Math.round(value * 100) / 100;
}

export type WindowInput = {
  width: number;
  height: number;
  /** The unit the two sizes were typed in */
  unit: "in" | "cm";
  count: number;
  kind: Kind;
  /** Whether this type takes cloth, so panels and cloth are worked out */
  needsCloth: boolean;
  panelsOverride?: number | null;
};

export type WindowResult = { qty: number; panels: number; clothMetres: number };

export function calcWindow(input: WindowInput, rules: Rules): WindowResult | null {
  const toInches = input.unit === "cm" ? 1 / 2.54 : 1;
  const width = input.width * toInches;
  const height = input.height * toInches;
  const count = Math.max(Math.floor(input.count) || 1, 1);
  if (!(width > 0 && height > 0)) return null;

  const qty =
    input.kind === "area"
      ? Math.max(round((width * height) / 144, rules.areaRounding), rules.minArea)
      : round(width / 12, rules.feetRounding);
  if (!input.needsCloth) return { qty: Math.round(qty * count * 100) / 100, panels: 0, clothMetres: 0 };

  // A blind priced by area that takes cloth is a Roman blind: its panels are wider
  const cover = Math.max(input.kind === "area" ? rules.romanCoverIn : rules.panelCoverIn, 1);
  const panelsEach = input.panelsOverride && input.panelsOverride > 0 ? input.panelsOverride : round(width / cover, rules.panelRounding);
  const panels = panelsEach * count;
  const panelLengthCm = height * 2.54 + Math.max(rules.extraCm, 0);
  return { qty: Math.round(qty * count * 100) / 100, panels, clothMetres: (panels * panelLengthCm) / 100 };
}

/** One window as the calculator and Window Studio hold it: sizes and choices as typed, so nothing is lost. */
export type WindowRow = { key: number; room: string; width: string; height: string; unit: "in" | "cm"; count: string; itemId: string; clothId: string; panels: string };

type Priced = { id: number; unit: string; rate: number; needs_cloth: number };

/**
 * The calculator's way of turning windows into estimate lines: one line per product and one per cloth,
 * each listing the rooms it covers. Moved here unchanged from the calculator on 2026-11-11 so the
 * calculator and Window Studio run the very same code and can never disagree.
 */
export function linesFor<T extends Priced>(rows: WindowRow[], items: T[], rules: Rules) {
  const byId = (id: string) => items.find((item) => String(item.id) === id);

  const worked = rows.map((row) => {
    const item = byId(row.itemId);
    const kind = item ? kindOf(item.unit) : null;
    const result = kind
      ? calcWindow(
          { width: Number(row.width), height: Number(row.height), unit: row.unit, count: Number(row.count), kind, needsCloth: Boolean(item?.needs_cloth), panelsOverride: Number(row.panels) || null },
          rules,
        )
      : null;
    return { row, item, kind, result };
  });

  // One estimate line per product, and one per cloth, each listing the rooms it covers
  const totals = new Map<number, { item: T; qty: number; rooms: string[] }>();
  const add = (item: T, qty: number, room: string) => {
    const entry = totals.get(item.id) ?? { item, qty: 0, rooms: [] };
    entry.qty += qty;
    if (room && !entry.rooms.includes(room)) entry.rooms.push(room);
    totals.set(item.id, entry);
  };
  let panels = 0;
  for (const { row, item, result } of worked) {
    if (!item || !result) continue;
    add(item, result.qty, row.room.trim());
    panels += result.panels;
    const cloth = item.needs_cloth ? byId(row.clothId) : undefined;
    if (cloth && result.clothMetres > 0) add(cloth, result.clothMetres, row.room.trim());
  }
  const lines = [...totals.values()].map(({ item, qty, rooms }) => {
    const isCloth = !kindOf(item.unit);
    const finalQty = isCloth ? round(qty, rules.clothRounding) : Math.round(qty * 100) / 100;
    return { item, qty: finalQty, note: rooms.join(", ").slice(0, 100), amount: Math.round(finalQty * item.rate) };
  });
  const total = lines.reduce((sum, line) => sum + line.amount, 0);
  return { worked, lines, total, panels };
}
