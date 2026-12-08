import { photoUrl } from "./photo-url";
import { liveLinePhotos, photosOn } from "./photos";
import { all, db, first } from "./db";
import { tipsOn, usualEstimate } from "./insights";

export type Estimate = {
  id: number;
  seq: number;
  customer_id: number;
  est_date: string;
  status: "open" | "confirmed" | "cancelled";
  subtotal: number;
  discount: number;
  tax_name: string;
  tax_rate: number;
  tax_amount: number;
  total: number;
  notes: string;
};

/**
 * `photo_src` is the picture to show with the line, or null: the one added on this estimate while it lasts (about 3 weeks),
 * else the product's own photo (found by name), unless it was removed. `photo_ref` is what the editor keeps and saves:
 * undefined = the product's photo, "none" = removed, or the id of a photo added on this estimate.
 */
export type EstimateLine = { description: string; note: string; qty: number; unit: string; rate: number; amount: number; photo_src: string | null; photo_ref?: string };
export type Customer = { id: number; name: string; place: string; phone: string };
export type Category = "curtain" | "cloth" | "other";
export type Item = { id: number; name: string; note: string; unit: string; rate: number; category: Category; needs_cloth: number; photo_v: number };

/** An estimate as shown in lists: with its customer and the money billed so far. */
export type EstimateRow = {
  id: number;
  seq: number;
  est_date: string;
  status: Estimate["status"];
  total: number;
  billed: number;
  name: string;
  place: string;
};

export const ESTIMATE_ROW_SQL = `SELECT e.id, e.seq, e.est_date, e.status, e.total, c.name, c.place,
  (SELECT COALESCE(SUM(amount), 0) FROM bills WHERE estimate_id = e.id AND status = 'active') AS billed
  FROM estimates e JOIN customers c ON c.id = e.customer_id`;

export function getEstimate(id: number) {
  return first<Estimate>("SELECT * FROM estimates WHERE id = ?", id);
}

export async function getLines(estimateId: number): Promise<EstimateLine[]> {
  const [on, rows] = await Promise.all([photosOn(), getLineRows(estimateId)]);
  const live = on ? await liveLinePhotos(rows.map((row) => row.photo ?? "")) : new Set<string>();
  return rows.map(({ photo, photo_id, photo_v, ...line }) => {
    // A photo added on this estimate that has been removed since (after 3 weeks) leaves no picture, not the product's
    const ref = photo === null ? undefined : photo === "none" || !live.has(photo) ? "none" : photo;
    const src = !on || ref === "none" ? null : ref ? `/api/photo/line/${ref}` : photo_id && photo_v ? photoUrl(photo_id, photo_v) : null;
    return { ...line, photo_src: src, photo_ref: ref };
  });
}

type LineRow = Omit<EstimateLine, "photo_src" | "photo_ref"> & { photo: string | null; photo_id: number | null; photo_v: number | null };

function getLineRows(estimateId: number) {
  return all<LineRow>(
    `SELECT l.description, l.note, l.qty, l.unit, l.rate, l.amount, l.photo, i.id AS photo_id, i.photo_v AS photo_v
     FROM estimate_lines l
     LEFT JOIN items i ON i.id = (SELECT MIN(id) FROM items WHERE name = l.description AND active = 1 AND photo_v > 0)
     WHERE l.estimate_id = ? ORDER BY l.position`,
    estimateId,
  );
}

export function getCustomer(id: number) {
  return first<Customer>("SELECT id, name, place, phone FROM customers WHERE id = ?", id);
}

/** The customer an estimate belongs to, found from the estimate's id in one step. */
export function getCustomerOf(estimateId: number) {
  return first<Customer>(
    "SELECT c.id, c.name, c.place, c.phone FROM customers c JOIN estimates e ON e.customer_id = c.id WHERE e.id = ?",
    estimateId,
  );
}

/** The customers and products the estimate editor offers as suggestions, and what its warnings compare against. */
export async function editorLists() {
  const [tips, photos] = await Promise.all([tipsOn(), photosOn()]);
  const [customers, items, usual] = await Promise.all([
    all<Customer>("SELECT id, name, place, phone FROM customers ORDER BY id DESC LIMIT 3000"),
    all<Item>("SELECT id, name, note, unit, rate, category, needs_cloth, photo_v FROM items WHERE active = 1 ORDER BY position, id"),
    tips ? usualEstimate(db()) : null,
  ]);
  return { customers, items: photos ? items : items.map((item) => ({ ...item, photo_v: 0 })), photos, tips, usual: usual?.v ?? 0 };
}

/** WhatsApp needs the country code; a plain 10-digit number is taken as Indian. */
export function whatsappLink(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, "");
  const to = digits.length === 10 ? `91${digits}` : digits.length > 10 ? digits : "";
  return `https://wa.me/${to}?text=${encodeURIComponent(message)}`;
}
