// Saved calculations, read the same way by the calculator and by Window Studio.
import type { SavedCalc } from "@/components/calculator";
import type { WindowRow } from "@/lib/curtain-calc";
import { first } from "@/lib/db";
import type { SessionUser } from "@/lib/request";
import { ago, daysSince } from "@/lib/tips";

type Stored = { id: number; name: string; place: string; phone: string; note: string; rows: string; updated_at: string; estimate_id: number | null; estimate_seq: number | null; saved_by: string };

/** Windows as they were saved. Anything unreadable is dropped rather than breaking the page. */
export function readRows(json: string): WindowRow[] {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((value, i) => {
      if (!value || typeof value !== "object") return [];
      const row = value as Record<string, unknown>;
      const text = (name: string) => String(row[name] ?? "");
      return [{ key: Number(row.key) || i + 1, room: text("room"), width: text("width"), height: text("height"), unit: row.unit === "cm" ? "cm" : "in", count: text("count") || "1", itemId: text("itemId"), clothId: text("clothId"), panels: text("panels") }];
    });
  } catch {
    return [];
  }
}

/** The owner sees every saved calculation; a calculator user sees only their own. */
export function onlyMine(user: SessionUser): string {
  return user.role === "owner" ? "" : ` AND c.user_id = ${Number(user.id)}`;
}

/** One saved calculation with the estimate made from it, or undefined when there is none with that id. */
export async function getCalculation(calcId: number, user: SessionUser): Promise<SavedCalc | undefined> {
  if (!calcId) return undefined;
  const stored = await first<Stored>(
    `SELECT c.id, c.name, c.place, c.phone, c.note, c.rows, c.updated_at, c.saved_by, e.id AS estimate_id, e.seq AS estimate_seq
     FROM calculations c LEFT JOIN estimates e ON e.id = c.estimate_id WHERE c.id = ?${onlyMine(user)}`,
    calcId,
  );
  return stored
    ? {
        id: stored.id,
        name: stored.name,
        place: stored.place,
        phone: stored.phone,
        note: stored.note,
        rows: readRows(stored.rows),
        changed: ago(daysSince(stored.updated_at)),
        estimateId: stored.estimate_id,
        estimateSeq: stored.estimate_seq,
        savedBy: stored.saved_by,
      }
    : undefined;
}

export async function countCalculations(user: SessionUser): Promise<number> {
  return (await first<{ n: number }>(`SELECT COUNT(*) AS n FROM calculations c WHERE 1 = 1${onlyMine(user)}`))?.n ?? 0;
}
