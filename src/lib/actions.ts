"use server";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  changePassword,
  checkCalcLogin,
  checkLogin,
  checkPin,
  createCalcUser,
  createUser,
  endSession,
  endSessionsOf,
  getUser,
  hasUser,
  loginPin,
  newLinkCode,
  requireAnyUser,
  requireUser,
  startSession,
  verifyPassword,
} from "./auth";
import { isDate, today } from "./dates";
import { all, db, first, run } from "./db";
import { TIPS_COOKIE, tipsOn } from "./insights";
import { parseMoney, rs, toMinor } from "./money";
import { readRules } from "./curtain-calc";
import { notifyOwner, sendToOwner, type PushMessage } from "./push";
import type { NotifyKind } from "./notify-kinds";
import { QTY_COOKIE } from "./features";
import { deletePhoto, isLinePhotoId, looksLikeJpeg, MAX_PHOTO_BYTES, PHOTOS_COOKIE, writeLinePhoto, writePhoto } from "./photos";
import type { Settings } from "./settings";
import { kindOn, NOTIFY_KINDS } from "./alerts";
import { getSettings } from "./settings";
import { minutesAgo, RULES } from "./tips";

/** "confirm" is a question to answer before the save goes ahead; "href" is the earlier record it is about. */
export type FormState = { error?: string; ok?: string; confirm?: string; href?: string };

function text(form: FormData, name: string, max = 500): string {
  return String(form.get(name) ?? "")
    .trim()
    .slice(0, max);
}

function num(form: FormData, name: string): number {
  const n = Number(text(form, name));
  return Number.isFinite(n) ? n : 0;
}

function id(form: FormData, name = "id"): number {
  const n = Number(form.get(name));
  return Number.isInteger(n) && n > 0 ? n : 0;
}

const MIN_PASSWORD = 10;

/**
 * Money that came in or went out cannot be dated after today. A slip of the year would otherwise
 * put it beyond every total, where it could not be seen or reached.
 */
async function future(date: string): Promise<string | null> {
  return date > today((await getSettings()).timezone) ? "The date cannot be after today." : null;
}


/** Tells the owner's phones about something that just happened, if he keeps that kind switched on. Never slows the screen. */
async function tell(kind: NotifyKind, make: (s: Settings) => PushMessage | Promise<PushMessage>) {
  try {
    const settings = await getSettings();
    if (kindOn(settings, kind)) notifyOwner(await make(settings));
  } catch {
    // A notification must never stop the work itself
  }
}

/** "Name, Place" of an estimate's customer, with its number. */
async function whoFor(estimateId: number) {
  return first<{ name: string; place: string; seq: number; total: number; billed: number }>(
    `SELECT c.name, c.place, e.seq, e.total, ${BILLED} AS billed FROM estimates e JOIN customers c ON c.id = e.customer_id WHERE e.id = ?`,
    estimateId,
  );
}

// ---------- Login ----------

export async function setupAction(_: FormState, form: FormData): Promise<FormState> {
  if (loginPin() || (await hasUser())) redirect("/login");
  // Set SETUP_CODE on the live site so a stranger who finds the address first cannot claim it.
  const required = (getCloudflareContext().env as { SETUP_CODE?: string }).SETUP_CODE;
  if (required && text(form, "code") !== required) return { error: "The setup code is not correct." };

  const email = text(form, "email", 200).toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter a valid email address." };
  if (password.length < MIN_PASSWORD) return { error: `Password must be at least ${MIN_PASSWORD} characters.` };
  if (password !== String(form.get("confirm") ?? "")) return { error: "The two passwords do not match." };

  const userId = await createUser(email, password);
  const timezone = text(form, "timezone", 64);
  if (timezone) await run("UPDATE settings SET timezone = ? WHERE id = 1", timezone);
  await startSession(userId);
  redirect("/");
}

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  const result = loginPin()
    ? await checkPin(text(form, "pin", 50))
    : await checkLogin(text(form, "email", 200).toLowerCase(), String(form.get("password") ?? ""));
  if (typeof result === "string") return { error: result };
  await startSession(result);
  redirect("/");
}

export async function logoutAction() {
  const user = await getUser();
  await endSession();
  // A calculator user goes back to their own sign-in page
  redirect(user?.role === "calc" && user.link_code ? `/u/${user.link_code}` : "/login");
}

/** A calculator user signs in through their own link. */
export async function calcLoginAction(_: FormState, form: FormData): Promise<FormState> {
  const result = await checkCalcLogin(text(form, "code", 64), text(form, "user", 60), String(form.get("password") ?? ""));
  if (typeof result === "string") return { error: result };
  await startSession(result);
  redirect("/calculator");
}

// ---------- Calculator users (made by the owner) ----------

const MIN_CALC_PASSWORD = 6;

export async function addCalcUserAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const name = text(form, "name", 40);
  const password = String(form.get("password") ?? "");
  if (!/^[\p{L}\p{N} ._-]{2,40}$/u.test(name)) return { error: "User name: 2 to 40 letters or numbers." };
  if (password.length < MIN_CALC_PASSWORD) return { error: `Password must be at least ${MIN_CALC_PASSWORD} characters.` };
  const error = await createCalcUser(name, password);
  if (error) return { error };
  revalidatePath("/settings/calculator-users");
  return { ok: `${name} can now use the calculator. Send them the link below.` };
}

export async function calcUserPasswordAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const userId = id(form);
  const password = String(form.get("password") ?? "");
  if (password.length < MIN_CALC_PASSWORD) return { error: `Password must be at least ${MIN_CALC_PASSWORD} characters.` };
  if (!(await first("SELECT 1 FROM users WHERE id = ? AND role = 'calc'", userId))) return { error: "That user is not there." };
  await changePassword(userId, password);
  await run("UPDATE users SET failed_attempts = 0, locked_until = 0 WHERE id = ?", userId);
  await endSessionsOf(userId);
  return { ok: "Password changed. They need to sign in again with the new one." };
}

export async function calcUserLinkAction(form: FormData) {
  await requireUser();
  const userId = id(form);
  await newLinkCode(userId);
  await endSessionsOf(userId);
  revalidatePath("/settings/calculator-users");
}

/** Switches a calculator user off. What they saved stays, with their name on it. */
export async function removeCalcUserAction(form: FormData) {
  await requireUser();
  const userId = id(form);
  await run("UPDATE users SET active = 0, link_code = NULL WHERE id = ? AND role = 'calc'", userId);
  await endSessionsOf(userId);
  revalidatePath("/settings/calculator-users");
}

export async function changePasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  if (loginPin()) return { error: "Login is by PIN. Ask for the PIN to be changed." };
  const next = String(form.get("next") ?? "");
  if (!(await verifyPassword(user.id, String(form.get("current") ?? "")))) {
    return { error: "Current password is not correct." };
  }
  if (next.length < MIN_PASSWORD) return { error: `New password must be at least ${MIN_PASSWORD} characters.` };
  if (next !== String(form.get("confirm") ?? "")) return { error: "The two new passwords do not match." };
  await changePassword(user.id, next);
  return { ok: "Password changed." };
}

// ---------- Settings ----------

export async function saveSettingsAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const taxRate = num(form, "tax_rate");
  if (taxRate < 0 || taxRate > 100) return { error: "Tax rate must be between 0 and 100." };
  if (!text(form, "shop_name")) return { error: "Shop name is required." };
  const margin = parseMoney(form.get("cloth_margin"));
  if (margin === null) return { error: "Type the amount added to cloth prices as a number." };
  await run(
    `UPDATE settings SET shop_name = ?, address = ?, phone = ?, tax_id = ?, currency = ?, tax_name = ?,
       tax_rate = ?, bill_prefix = ?, quote_prefix = ?, bill_start = ?, quote_start = ?, terms = ?, cloth_margin = ? WHERE id = 1`,
    text(form, "shop_name", 100),
    text(form, "address"),
    text(form, "phone", 50),
    text(form, "tax_id", 50),
    text(form, "currency", 8),
    text(form, "tax_name", 20) || "GST",
    taxRate,
    text(form, "bill_prefix", 10),
    text(form, "quote_prefix", 10),
    Math.max(Math.floor(num(form, "bill_start")), 1),
    Math.max(Math.floor(num(form, "quote_start")), 1),
    text(form, "terms", 1000),
    margin,
  );
  // Every cloth's selling price is its purchase price plus the margin
  await run("UPDATE items SET rate = cost + ? WHERE category = 'cloth'", margin);
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

/** Insights and warnings on or off. Kept on the device, so switching it changes nothing in the shop's records. */
export async function setPhotosAction(form: FormData) {
  await requireUser();
  const jar = await cookies();
  if (form.get("on")) jar.delete(PHOTOS_COOKIE);
  else jar.set(PHOTOS_COOKIE, "off", { path: "/", maxAge: 400 * 86_400, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  revalidatePath("/", "layout");
}

export async function setQtyAction(form: FormData) {
  await requireUser();
  const jar = await cookies();
  if (form.get("on")) jar.delete(QTY_COOKIE);
  else jar.set(QTY_COOKIE, "off", { path: "/", maxAge: 400 * 86_400, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  revalidatePath("/", "layout");
}

export async function setTipsAction(form: FormData) {
  await requireUser();
  const jar = await cookies();
  if (form.get("on")) jar.delete(TIPS_COOKIE);
  else jar.set(TIPS_COOKIE, "off", { path: "/", maxAge: 400 * 86_400, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  revalidatePath("/", "layout");
}

// ---------- Customers ----------

export async function saveCustomerAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const name = text(form, "name", 100);
  if (!name) return { error: "Customer name is required." };
  const values = [name, text(form, "place", 100), text(form, "phone", 50), text(form, "notes")];
  const customerId = id(form);
  if (customerId) {
    await run("UPDATE customers SET name = ?, place = ?, phone = ?, notes = ? WHERE id = ?", ...values, customerId);
    revalidatePath(`/customers/${customerId}`);
    return { ok: "Saved." };
  }
  const result = await run("INSERT INTO customers (name, place, phone, notes) VALUES (?, ?, ?, ?)", ...values);
  redirect(`/customers/${result.meta.last_row_id}`);
}

export async function deleteCustomerAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const customerId = id(form);
  if (await first("SELECT 1 FROM estimates WHERE customer_id = ? LIMIT 1", customerId)) {
    return { error: "This customer has estimates, so they cannot be deleted." };
  }
  await run("DELETE FROM customers WHERE id = ?", customerId);
  redirect("/customers");
}

// ---------- Products ----------

export async function saveItemAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const name = text(form, "name", 100);
  if (!name) return { error: "Name is required." };
  const chosen = text(form, "category");
  const category = chosen === "curtain" || chosen === "cloth" ? chosen : "other";
  const price = parseMoney(form.get("rate"));
  if (price === null) return { error: "Type the price as a number." };
  // For a cloth the typed price is what the shop pays; what the customer pays is that plus the margin
  const margin = category === "cloth" ? (await getSettings()).cloth_margin : 0;
  const values = [
    name,
    text(form, "note", 100),
    category === "cloth" ? "Mtr" : text(form, "unit", 10),
    price + margin,
    category === "cloth" ? price : 0,
    category,
    category === "curtain" && form.get("needs_cloth") ? 1 : 0,
  ];
  const itemId = id(form);
  if (itemId) {
    await run("UPDATE items SET name = ?, note = ?, unit = ?, rate = ?, cost = ?, category = ?, needs_cloth = ? WHERE id = ?", ...values, itemId);
  } else {
    await run(
      `INSERT INTO items (name, note, unit, rate, cost, category, needs_cloth, position)
       VALUES (?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM items WHERE category = ?))`,
      ...values,
      category,
    );
  }
  revalidatePath("/items");
  return { ok: itemId ? "Saved." : "Added." };
}

export async function removeItemAction(form: FormData) {
  await requireUser();
  // Hidden, not deleted, so old estimates that used it are unaffected
  await run("UPDATE items SET active = 0 WHERE id = ?", id(form));
  revalidatePath("/items");
}

/** Saves a product's photo. The phone has already cropped it to 4:3 and shrunk it; this checks it is a small JPEG. */
export async function savePhotoAction(form: FormData): Promise<{ ok?: true; error?: string; v?: number }> {
  await requireUser();
  const itemId = id(form);
  const file = form.get("photo");
  if (!itemId || !(file instanceof File)) return { error: "Choose a photo." };
  if (file.size > MAX_PHOTO_BYTES) return { error: "That photo is too big. Try another one." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!looksLikeJpeg(bytes)) return { error: "That is not a photo this app can use." };
  if (!(await first("SELECT 1 FROM items WHERE id = ?", itemId))) return { error: "That product no longer exists." };
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  await writePhoto(itemId, btoa(text));
  await run("UPDATE items SET photo_v = ABS(photo_v) + 1 WHERE id = ?", itemId);
  revalidatePath("/items");
  return { ok: true, v: (await first<{ photo_v: number }>("SELECT photo_v FROM items WHERE id = ?", itemId))?.photo_v ?? 1 };
}

/** A photo added while making an estimate. It belongs to that one line and is removed after 3 weeks. */
export async function saveLinePhotoAction(form: FormData): Promise<{ id?: string; error?: string }> {
  await requireUser();
  const file = form.get("photo");
  if (!(file instanceof File)) return { error: "Choose a photo." };
  if (file.size > MAX_PHOTO_BYTES) return { error: "That photo is too big. Try another one." };
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!looksLikeJpeg(bytes)) return { error: "That is not a photo this app can use." };
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { id: await writeLinePhoto(btoa(text)) };
}

export async function removePhotoAction(itemId: number): Promise<{ ok?: true; error?: string }> {
  await requireUser();
  await deletePhoto(Number(itemId));
  await run("UPDATE items SET photo_v = -ABS(photo_v) WHERE id = ?", Number(itemId));
  revalidatePath("/items");
  return { ok: true };
}

// ---------- Estimates ----------

export type EstimatePayload = {
  id?: number;
  customer: { id: number | null; name: string; place: string; phone: string };
  date: string;
  lines: { description: string; note: string; qty: number; unit: string; rate: string; /** undefined = the product's photo, "none" = no photo, or an id from saveLinePhotoAction */ photo?: string }[];
  discount: string;
  taxRate: number;
  notes: string;
  /** Set when he was asked about a possible repeat and chose to save anyway */
  again?: boolean;
  /** The saved calculation this estimate was made from, if any */
  calcId?: number;
};

/** Money billed so far on an estimate (cancelled bills do not count). */
const BILLED = "(SELECT COALESCE(SUM(amount), 0) FROM bills WHERE estimate_id = estimates.id AND status = 'active')";

export async function saveEstimateAction(payload: EstimatePayload): Promise<FormState> {
  await requireUser();
  const settings = await getSettings();
  if (!isDate(payload.date)) return { error: "Choose a date." };

  const clean = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);
  const lines = (Array.isArray(payload.lines) ? payload.lines : [])
    .map((line) => {
      const qty = Number(line.qty);
      // -1 marks a price that could not be read, so it is reported instead of being saved as zero
      const rate = parseMoney(line.rate) ?? -1;
      return {
        description: clean(line.description, 300),
        note: clean(line.note, 100),
        qty,
        unit: clean(line.unit, 10),
        rate,
        amount: Math.round(qty * rate),
        photo: line.photo === "none" ? "none" : isLinePhotoId(line.photo) ? line.photo : null,
      };
    })
    .filter((line) => line.description);
  if (lines.length === 0) return { error: "Add at least one item." };
  if (lines.length > 100) return { error: "Too many items on one estimate." };
  const bad = lines.find((line) => !(line.qty > 0) || line.rate < 0);
  if (bad) return { error: `Check the quantity and price for "${bad.description}".` };

  const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);
  const discount = toMinor(payload.discount);
  if (discount < 0 || discount > subtotal) return { error: "Discount cannot be more than the total." };
  const taxRate = Number(payload.taxRate) || 0;
  if (taxRate < 0 || taxRate > 100) return { error: "Tax rate must be between 0 and 100." };
  const taxAmount = Math.round(((subtotal - discount) * taxRate) / 100);
  const total = subtotal - discount + taxAmount;
  if (total <= 0) return { error: "The total comes to zero. Check the prices." };
  const notes = clean(payload.notes, 1000);

  // A typed name that matches an existing customer reuses them; otherwise a new customer is created.
  const name = clean(payload.customer?.name, 100);
  const place = clean(payload.customer?.place, 100);
  const phone = clean(payload.customer?.phone, 50);
  if (!name) return { error: "Type the customer's name." };
  // Looked up along with the customer: the same estimate for them saved a moment ago is usually a retry, not a second job
  const RECENT = `(SELECT id FROM estimates WHERE customer_id = customers.id AND total = ? AND est_date = ? AND status <> 'cancelled'
      AND created_at >= datetime('now', '-${RULES.repeatMinutes} minutes') ORDER BY id DESC LIMIT 1) AS recent`;
  let customerId = Number(payload.customer?.id) || 0;
  let recent: number | null = null;
  if (customerId) {
    const known = await first<{ recent: number | null }>(`SELECT ${RECENT} FROM customers WHERE id = ?`, total, payload.date, customerId);
    if (known) recent = known.recent;
    else customerId = 0;
  }
  if (!customerId) {
    const match = await first<{ id: number; recent: number | null }>(
      `SELECT id, ${RECENT} FROM customers WHERE name = ? COLLATE NOCASE AND place = ? COLLATE NOCASE LIMIT 1`,
      total,
      payload.date,
      name,
      place,
    );
    recent = match?.recent ?? null;
    // Only a customer who is new is created here, and a new customer cannot have an earlier estimate to ask about
    customerId =
      match?.id ??
      (await run("INSERT INTO customers (name, place, phone) VALUES (?, ?, ?)", name, place, phone)).meta.last_row_id;
  }
  if (!payload.id && !payload.again && recent && (await tipsOn())) {
    const before = await first<{ seq: number; mins: number }>(
      "SELECT seq, CAST((julianday('now') - julianday(created_at)) * 1440 AS INTEGER) AS mins FROM estimates WHERE id = ?",
      recent,
    );
    if (before) {
      return {
        confirm: `Estimate ${settings.quote_prefix}${before.seq} for ${name}, also ${rs(total, settings.currency)}, was saved ${minutesAgo(before.mins)}. Save another?`,
        href: `/estimates/${recent}`,
      };
    }
  }

  const d = db();
  const lineValues = (line: (typeof lines)[number], position: number) =>
    [position, line.description, line.note, line.qty, line.unit, line.rate, line.amount, line.photo] as const;

  // Each batch is one transaction: the estimate and its lines are saved together or not at all.
  if (payload.id) {
    const existing = await first<{ status: string; billed: number }>(
      `SELECT status, ${BILLED} AS billed FROM estimates WHERE id = ?`,
      payload.id,
    );
    if (!existing) return { error: "Estimate not found." };
    if (existing.status === "cancelled") return { error: "A cancelled estimate cannot be changed." };
    if (total < existing.billed) return { error: "The total cannot be less than what has already been billed." };
    await d.batch([
      d
        .prepare(
          `UPDATE estimates SET customer_id = ?, est_date = ?, subtotal = ?, discount = ?, tax_name = ?, tax_rate = ?,
             tax_amount = ?, total = ?, notes = ? WHERE id = ?`,
        )
        .bind(customerId, payload.date, subtotal, discount, settings.tax_name, taxRate, taxAmount, total, notes, payload.id),
      d.prepare("DELETE FROM estimate_lines WHERE estimate_id = ?").bind(payload.id),
      ...lines.map((line, i) =>
        d
          .prepare(
            "INSERT INTO estimate_lines (estimate_id, position, description, note, qty, unit, rate, amount, photo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(payload.id!, ...lineValues(line, i)),
      ),
    ]);
    redirect(`/estimates/${payload.id}`);
  }

  const results = await d.batch([
    d
      .prepare(
        // The number is one more than the last, but never below the starting number in Settings
        `INSERT INTO estimates (seq, customer_id, est_date, subtotal, discount, tax_name, tax_rate, tax_amount, total, notes)
         VALUES (MAX(COALESCE((SELECT MAX(seq) FROM estimates), 0) + 1, (SELECT quote_start FROM settings WHERE id = 1)),
           ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(customerId, payload.date, subtotal, discount, settings.tax_name, taxRate, taxAmount, total, notes),
    ...lines.map((line, i) =>
      d
        .prepare(
          `INSERT INTO estimate_lines (estimate_id, position, description, note, qty, unit, rate, amount, photo)
           VALUES ((SELECT id FROM estimates ORDER BY seq DESC LIMIT 1), ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(...lineValues(line, i)),
    ),
    // A saved calculation remembers the estimate made from it
    ...(Number(payload.calcId) > 0
      ? [d.prepare("UPDATE calculations SET estimate_id = (SELECT id FROM estimates ORDER BY seq DESC LIMIT 1) WHERE id = ?").bind(Number(payload.calcId))]
      : []),
  ]);
  const newId = results[0].meta.last_row_id;
  await tell("estimate", async (s) => {
    const who = await whoFor(newId);
    return { title: `New estimate ${s.quote_prefix}${who?.seq ?? ""}: ${rs(who?.total ?? 0, s.currency)}`, body: who ? `For ${who.name}${who.place ? `, ${who.place}` : ""}.` : "Tap to see it.", url: `/estimates/${newId}` };
  });
  redirect(`/estimates/${newId}`);
}

/** Moves an estimate between waiting ('open'), agreed ('confirmed') and cancelled. */
export async function setEstimateStatusAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const estimateId = id(form);
  const wanted = text(form, "status");
  const status = wanted === "confirmed" || wanted === "cancelled" ? wanted : "open";
  const estimate = await first<{ billed: number }>(`SELECT ${BILLED} AS billed FROM estimates WHERE id = ?`, estimateId);
  if (!estimate) return { error: "Estimate not found." };
  if (status !== "confirmed" && estimate.billed > 0) {
    return { error: "This estimate has bills. Cancel its bills first." };
  }
  await run("UPDATE estimates SET status = ? WHERE id = ?", status, estimateId);
  if (status !== "open")
    await tell("agreed", async (s) => {
      const who = await whoFor(estimateId);
      return {
        title: `${who?.name ?? "An estimate"} ${status === "confirmed" ? "agreed" : "cancelled"}`,
        body: `Estimate ${s.quote_prefix}${who?.seq ?? ""} for ${rs(who?.total ?? 0, s.currency)} is now ${status === "confirmed" ? "agreed. Raise a bill when money comes in." : "cancelled."}`,
        url: `/estimates/${estimateId}`,
      };
    });
  revalidatePath(`/estimates/${estimateId}`);
  return {};
}

// ---------- Bills ----------

/** Raises a bill for money received against an estimate. Raising the first bill also marks the estimate as agreed. */
export async function raiseBillAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const estimateId = id(form, "estimate_id");
  const amount = parseMoney(form.get("amount")) ?? 0;
  const date = text(form, "bill_date");
  if (!isDate(date)) return { error: "Choose a date." };
  if (amount <= 0) return { error: "Type the amount received as a number." };
  const late = await future(date);
  if (late) return { error: late };
  const ask = !form.get("again") && (await tipsOn());
  const [estimate, recent] = await Promise.all([
    first<{ total: number; billed: number; status: string }>(`SELECT total, status, ${BILLED} AS billed FROM estimates WHERE id = ?`, estimateId),
    // The same amount on the same estimate a moment ago is usually a second tap or a retry, not a second payment
    ask
      ? first<{ id: number; seq: number; mins: number }>(
          `SELECT id, seq, CAST((julianday('now') - julianday(created_at)) * 1440 AS INTEGER) AS mins FROM bills
           WHERE estimate_id = ? AND amount = ? AND status = 'active' AND created_at >= datetime('now', '-${RULES.repeatMinutes} minutes')
           ORDER BY id DESC LIMIT 1`,
          estimateId,
          amount,
        )
      : null,
  ]);
  if (!estimate) return { error: "Estimate not found." };
  if (estimate.status === "cancelled") return { error: "This estimate is cancelled." };
  const over = amount > estimate.total - estimate.billed;
  if (recent) {
    const s = await getSettings();
    const said = `Bill ${s.bill_prefix}${recent.seq} for ${rs(amount, s.currency)} was raised on this estimate ${minutesAgo(recent.mins)}.`;
    const href = `/bills/${recent.id}`;
    return over ? { error: `${said} The balance left is less than that.`, href } : { confirm: `${said} Raise another?`, href };
  }
  if (over) return { error: "That is more than the balance left on this estimate." };
  // The bill keeps its own copy of the work and total as they stand today
  const lines = await all<{ description: string; qty: number; unit: string }>(
    "SELECT description, qty, unit FROM estimate_lines WHERE estimate_id = ? ORDER BY position",
    estimateId,
  );
  const d = db();
  const results = await d.batch([
    d
      .prepare(
        `INSERT INTO bills (seq, estimate_id, bill_date, amount, method, note, work, estimate_total)
         VALUES (MAX(COALESCE((SELECT MAX(seq) FROM bills), 0) + 1, (SELECT bill_start FROM settings WHERE id = 1)),
           ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(estimateId, date, amount, text(form, "method", 30) || "Cash", text(form, "note", 200), JSON.stringify(lines), estimate.total),
    d.prepare("UPDATE estimates SET status = 'confirmed' WHERE id = ?").bind(estimateId),
  ]);
  const billId = results[0].meta.last_row_id;
  await tell("payment", async (s) => {
    const who = await whoFor(estimateId);
    const left = who ? who.total - who.billed : 0;
    return {
      title: `${rs(amount, s.currency)} received${who ? ` from ${who.name}` : ""}`,
      body: left > 0 ? `${rs(left, s.currency)} still to collect on estimate ${s.quote_prefix}${who?.seq}.` : `Estimate ${s.quote_prefix}${who?.seq ?? ""} is now fully paid.`,
      url: `/bills/${billId}`,
    };
  });
  // "new" lets the bill screen open with a confirmation that it went through
  redirect(`/bills/${billId}?new=1`);
}

export async function setBillStatusAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const billId = id(form);
  const status = text(form, "status") === "cancelled" ? "cancelled" : "active";
  const bill = await first<{ estimate_id: number; amount: number }>(
    "SELECT estimate_id, amount FROM bills WHERE id = ?",
    billId,
  );
  if (!bill) return { error: "Bill not found." };
  if (status === "active") {
    const estimate = await first<{ total: number; billed: number; status: string }>(
      `SELECT total, status, ${BILLED} AS billed FROM estimates WHERE id = ?`,
      bill.estimate_id,
    );
    if (!estimate || bill.amount > estimate.total - estimate.billed) {
      return { error: "Restoring this bill would go over the estimate total." };
    }
    // Money cannot count as received on a job that is cancelled
    if (estimate.status === "cancelled") return { error: "This bill's estimate is cancelled. Restore the estimate first." };
    // A bill means the customer agreed, exactly as when a first bill is raised
    const d = db();
    await d.batch([
      d.prepare("UPDATE bills SET status = 'active' WHERE id = ?").bind(billId),
      d.prepare("UPDATE estimates SET status = 'confirmed' WHERE id = ?").bind(bill.estimate_id),
    ]);
    revalidatePath(`/bills/${billId}`);
    return {};
  }
  await run("UPDATE bills SET status = ? WHERE id = ?", status, billId);
  revalidatePath(`/bills/${billId}`);
  return {};
}

/** Corrects a bill that was typed wrong: its amount, date, method or note. The number stays the same. */
export async function updateBillAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const billId = id(form);
  const amount = parseMoney(form.get("amount"));
  const date = text(form, "bill_date");
  if (!isDate(date)) return { error: "Choose a date." };
  if (amount === null || amount <= 0) return { error: "Type the amount received." };
  const late = await future(date);
  if (late) return { error: late };
  const bill = await first<{ estimate_id: number; amount: number; status: string }>(
    "SELECT estimate_id, amount, status FROM bills WHERE id = ?",
    billId,
  );
  if (!bill) return { error: "Bill not found." };
  if (bill.status !== "active") return { error: "A cancelled bill cannot be changed. Restore it first." };
  const estimate = await first<{ total: number; billed: number }>(
    `SELECT total, ${BILLED} AS billed FROM estimates WHERE id = ?`,
    bill.estimate_id,
  );
  if (!estimate || amount > estimate.total - estimate.billed + bill.amount) {
    return { error: "That is more than the balance left on this estimate." };
  }
  await run(
    "UPDATE bills SET amount = ?, bill_date = ?, method = ?, note = ? WHERE id = ?",
    amount,
    date,
    text(form, "method", 30) || "Cash",
    text(form, "note", 200),
    billId,
  );
  revalidatePath(`/bills/${billId}`);
  return { ok: "Bill corrected." };
}

/** Removes a cancelled estimate that never had a bill, for estimates made by mistake or as a test. */
export async function deleteEstimateAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const estimateId = id(form);
  const estimate = await first<{ status: string }>("SELECT status FROM estimates WHERE id = ?", estimateId);
  if (!estimate) return { error: "Estimate not found." };
  if (estimate.status !== "cancelled") return { error: "Cancel the estimate first." };
  if (await first("SELECT 1 FROM bills WHERE estimate_id = ? LIMIT 1", estimateId)) {
    return { error: "This estimate has bills in its history, so it is kept." };
  }
  if (await first("SELECT 1 FROM stock_moves WHERE estimate_id = ?1 UNION ALL SELECT 1 FROM expenses WHERE estimate_id = ?1 LIMIT 1", estimateId)) {
    return { error: "This estimate has expenses recorded on it. Remove them first." };
  }
  const d = db();
  await d.batch([
    d.prepare("DELETE FROM estimate_lines WHERE estimate_id = ?").bind(estimateId),
    d.prepare("UPDATE calculations SET estimate_id = NULL WHERE estimate_id = ?").bind(estimateId),
    d.prepare("DELETE FROM estimates WHERE id = ?").bind(estimateId),
  ]);
  redirect("/estimates");
}

/**
 * Brings in a job from before the app: only the amount the customer still owes. It becomes an agreed
 * estimate with one line, numbered below the starting number so the shop's new numbering is untouched.
 */
export async function addOldBalanceAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const name = text(form, "name", 100);
  const place = text(form, "place", 100);
  const phone = text(form, "phone", 50);
  const amount = parseMoney(form.get("amount"));
  const date = text(form, "date");
  const oldNumber = Math.floor(num(form, "old_number"));
  if (!name) return { error: "Type the customer's name." };
  if (amount === null || amount <= 0) return { error: "Type the amount still to collect." };
  if (!isDate(date)) return { error: "Choose a date." };
  const late = await future(date);
  if (late) return { error: late };
  // A number from the old paperwork is always below where the app's own numbering starts; anything
  // higher would pull the app's numbering up after it
  const start = (await getSettings()).quote_start;
  if (oldNumber >= start) {
    return { error: `Old estimate numbers are below ${start}, where this app's numbers start. Leave the number empty if you are not sure.` };
  }
  if (oldNumber > 0 && (await first("SELECT 1 FROM estimates WHERE seq = ?", oldNumber))) {
    return { error: `Estimate number ${oldNumber} is already in the app.` };
  }
  const match = await first<{ id: number }>(
    "SELECT id FROM customers WHERE name = ? COLLATE NOCASE AND place = ? COLLATE NOCASE LIMIT 1",
    name,
    place,
  );
  const customerId =
    match?.id ??
    (await run("INSERT INTO customers (name, place, phone) VALUES (?, ?, ?)", name, place, phone)).meta.last_row_id;
  const description = text(form, "description", 300) || "Balance from earlier work";
  const d = db();
  const results = await d.batch([
    d
      .prepare(
        // With no old number given, count down from just below the lowest number in use
        `INSERT INTO estimates (seq, customer_id, est_date, status, subtotal, total, notes)
         VALUES (CASE WHEN ?1 > 0 THEN ?1 ELSE
                   MIN(COALESCE((SELECT MIN(seq) FROM estimates), (SELECT quote_start FROM settings WHERE id = 1)),
                       (SELECT quote_start FROM settings WHERE id = 1)) - 1 END,
           ?2, ?3, 'confirmed', ?4, ?4, 'Carried over from before the app')`,
      )
      .bind(oldNumber > 0 ? oldNumber : 0, customerId, date, amount),
    d
      .prepare(
        `INSERT INTO estimate_lines (estimate_id, position, description, qty, unit, rate, amount)
         VALUES ((SELECT id FROM estimates ORDER BY id DESC LIMIT 1), 0, ?, 1, '', ?, ?)`,
      )
      .bind(description, amount, amount),
  ]);
  redirect(`/estimates/${results[0].meta.last_row_id}`);
}

// ---------- Expenses ----------

export async function addExpenseAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const amount = toMinor(form.get("amount"));
  const date = text(form, "exp_date");
  if (!isDate(date)) return { error: "Choose a date." };
  if (amount <= 0) return { error: "Enter the amount spent." };
  const late = await future(date);
  if (late) return { error: late };
  // Optional: the estimate this was spent on. It is still one expense, counted once.
  const estimateId = id(form, "estimate_id") || null;
  if (estimateId && !(await first("SELECT 1 FROM estimates WHERE id = ?", estimateId))) return { error: "That estimate no longer exists." };
  await run(
    "INSERT INTO expenses (exp_date, category, description, amount, estimate_id) VALUES (?, ?, ?, ?, ?)",
    date,
    text(form, "category", 50),
    text(form, "description", 200),
    amount,
    estimateId,
  );
  await tell("expense", (s) => ({
    title: `${rs(amount, s.currency)} spent`,
    body: [text(form, "category", 50), text(form, "description", 200)].filter(Boolean).join(": ") || "An expense was added.",
    url: "/expenses",
  }));
  revalidatePath("/expenses");
  if (estimateId) revalidatePath(`/estimates/${estimateId}`);
  // Added from an estimate's screen: go back to it
  if (estimateId && form.get("back")) redirect(`/estimates/${estimateId}`);
  return { ok: "Expense added." };
}

/**
 * Records something the shop bought: a name and a price, with a count or length if it helps.
 * It is an expense. Buying a cloth from the product list also sets that cloth's purchase price,
 * and so its selling price, to what was just paid.
 */
export async function addPurchaseAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const name = text(form, "name", 100);
  const price = parseMoney(form.get("price"));
  const date = text(form, "exp_date");
  const typedQty = text(form, "qty", 20);
  const qty = typedQty ? Number(typedQty) : null;
  if (!name) return { error: "Type what was bought." };
  if (price === null || price <= 0) return { error: "Type the price as a number." };
  if (qty !== null && !(qty > 0)) return { error: "The count or length must be a number above zero." };
  if (!isDate(date)) return { error: "Choose a date." };
  const late = await future(date);
  if (late) return { error: late };
  const amount = Math.round(price * (qty ?? 1));
  const cloth = await first<{ id: number; name: string }>(
    "SELECT id, name FROM items WHERE category = 'cloth' AND active = 1 AND name = ? COLLATE NOCASE",
    name,
  );
  // A cloth is saved under its own spelling from the product list, however it was typed
  const label = cloth?.name ?? name;
  const unit = text(form, "unit", 10) || (cloth ? "Mtr" : "Nos.");
  const d = db();
  const results = await d.batch([
    d
      // prev_cost keeps the cloth's price from before this purchase, so deleting the purchase can put it back
      .prepare(
        `INSERT INTO expenses (exp_date, category, description, amount, kind, qty, unit, unit_price, prev_cost)
         VALUES (?, ?, ?, ?, 'purchase', ?, ?, ?, (SELECT cost FROM items WHERE id = ?))`,
      )
      .bind(date, cloth ? "Cloth" : text(form, "category", 50), label, amount, qty, qty === null ? "" : unit, price, cloth?.id ?? null),
    ...(cloth
      ? [d.prepare("UPDATE items SET cost = ?1, rate = ?1 + (SELECT cloth_margin FROM settings WHERE id = 1) WHERE id = ?2").bind(price, cloth.id)]
      : []),
  ]);
  // With a count or length, what was bought goes into stock; without one it is only an expense
  if (qty !== null) {
    await d.batch([
      d
        .prepare(
          `INSERT INTO stock (name, unit, last_price, item_id) VALUES (?1, ?2, ?3, ?4)
           ON CONFLICT (name) DO UPDATE SET last_price = ?3, item_id = COALESCE(?4, item_id)`,
        )
        .bind(label, unit, price, cloth?.id ?? null),
      d
        .prepare(
          `INSERT INTO stock_moves (stock_id, move_date, qty, kind, unit_price, expense_id)
           VALUES ((SELECT id FROM stock WHERE name = ?), ?, ?, 'purchase', ?, ?)`,
        )
        .bind(label, date, qty, price, results[0].meta.last_row_id),
    ]);
  }
  revalidatePath("/purchases");
  revalidatePath("/stock");
  const stocked = qty === null ? "" : " Added to stock.";
  await tell("expense", (s) => ({ title: `${rs(amount, s.currency)} spent on ${name}`, body: qty ? `Bought ${qty} ${text(form, "unit", 20)}.`.replace(" .", ".") : "A purchase was added.", url: "/purchases" }));
  return { ok: cloth ? `Added.${stocked} ${cloth.name} now sells at its new price.` : `Added.${stocked}` };
}

// ---------- Saved calculations ----------

export type CalculationPayload = {
  id?: number;
  name: string;
  place: string;
  phone: string;
  note: string;
  rows: unknown[];
  total: number;
  kinds: string[];
  windows: number;
};

/** Saves the calculator's windows for a customer, new or changed. Returns the address to keep working on it. */
export async function saveCalculationAction(payload: CalculationPayload): Promise<FormState> {
  const user = await requireAnyUser();
  // A calculator user can change only what they saved themselves; the owner can change any
  const mine = user.role === "owner" ? "" : ` AND user_id = ${Number(user.id)}`;
  const clean = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);
  const name = clean(payload?.name, 100);
  if (!name) return { error: "Type the customer's name." };
  const rows = Array.isArray(payload.rows) ? payload.rows.slice(0, 60) : [];
  if (rows.length === 0) return { error: "Add at least one window." };
  const json = JSON.stringify(rows);
  if (json.length > 40_000) return { error: "This calculation is too big to save." };
  const total = Math.min(Math.max(Math.round(Number(payload.total) || 0), 0), 1e12);
  const kinds = (Array.isArray(payload.kinds) ? payload.kinds : []).map((kind) => clean(kind, 60).replace(/\|/g, "/")).filter(Boolean).slice(0, 12).join("|");
  const windows = Math.min(Math.max(Math.round(Number(payload.windows) || 0), 0), 1000);
  const values = [name, clean(payload.place, 100), clean(payload.phone, 50), clean(payload.note, 300), json, total, kinds, windows];
  let calcId = Number(payload.id) || 0;
  if (calcId) {
    const result = await run(
      `UPDATE calculations SET name = ?, place = ?, phone = ?, note = ?, rows = ?, total = ?, kinds = ?, windows = ?, updated_at = datetime('now') WHERE id = ?${mine}`,
      ...values,
      calcId,
    );
    if (!result.meta.changes) return { error: "This saved calculation was deleted. Save it again as new." };
  } else {
    calcId = (
      await run(
        "INSERT INTO calculations (name, place, phone, note, rows, total, kinds, windows, user_id, saved_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ...values,
        user.id,
        user.role === "owner" ? "" : user.name,
      )
    ).meta.last_row_id;
  }
  revalidatePath("/calculator");
  // The owner hears when a calculator user saves, so he can follow it up
  const settings = await getSettings();
  if (user.role !== "owner" && kindOn(settings, "saved")) {
    const place = clean(payload.place, 100);
    notifyOwner({
      title: `${user.name} ${Number(payload.id) ? "changed" : "saved"} a calculation`,
      body: `${place ? `${name}, ${place}` : name} · ${rs(total, settings.currency)} · ${windows} window${windows === 1 ? "" : "s"}`,
      url: `/calculator?calc=${calcId}`,
    });
  }
  return { ok: `Saved for ${name}.`, href: `/calculator?calc=${calcId}` };
}

/** The owner's calculator rules become the shop's, followed by every calculator user. */
export async function saveCalcRulesAction(rules: unknown): Promise<void> {
  await requireUser();
  const clean = readRules(JSON.stringify(rules ?? null));
  if (clean) await run("UPDATE settings SET calc_rules = ? WHERE id = 1", JSON.stringify(clean));
}

/** Makes a copy of a saved calculation, e.g. for a second option or a similar house, and opens the copy. */
export async function duplicateCalculationAction(form: FormData) {
  const user = await requireAnyUser();
  const mine = user.role === "owner" ? "" : ` AND user_id = ${Number(user.id)}`;
  const result = await run(
    `INSERT INTO calculations (name, place, phone, note, rows, total, kinds, windows, user_id, saved_by)
     SELECT substr(name || ' (copy)', 1, 100), place, phone, note, rows, total, kinds, windows, ?, ? FROM calculations WHERE id = ?${mine}`,
    user.id,
    user.role === "owner" ? "" : user.name,
    id(form),
  );
  revalidatePath("/calculator");
  redirect(result.meta.changes ? `/calculator?calc=${result.meta.last_row_id}` : "/calculator/saved");
}

export async function deleteCalculationAction(form: FormData) {
  const user = await requireAnyUser();
  if (user.role === "owner") await run("DELETE FROM calculations WHERE id = ?", id(form));
  else await run("DELETE FROM calculations WHERE id = ? AND user_id = ?", id(form), user.id);
  revalidatePath("/calculator");
  redirect("/calculator/saved");
}

// ---------- Stock and what a job used ----------

const ON_HAND = "(SELECT COALESCE(SUM(qty), 0) FROM stock_moves WHERE stock_id = stock.id)";

/**
 * Records stock used on an estimate's job. This is a record only: the money was counted when the
 * stock was bought, so nothing is added to Money out. Going below zero is allowed, with a warning,
 * because the shelf is the truth and the app may be behind.
 */
export async function recordStockUseAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const estimateId = id(form, "estimate_id");
  const stockId = id(form, "stock_id");
  const qty = Number(text(form, "qty", 20));
  if (!(qty > 0)) return { error: "Type how much was used." };
  const [estimate, item] = await Promise.all([
    first<{ status: string }>("SELECT status FROM estimates WHERE id = ?", estimateId),
    first<{ name: string; unit: string; last_price: number; on_hand: number }>(
      `SELECT name, unit, last_price, ${ON_HAND} AS on_hand FROM stock WHERE id = ?`,
      stockId,
    ),
  ]);
  if (!estimate) return { error: "Estimate not found." };
  if (!item) return { error: "Choose something from stock." };
  await run(
    "INSERT INTO stock_moves (stock_id, move_date, qty, kind, unit_price, estimate_id) VALUES (?, ?, ?, 'use', ?, ?)",
    stockId,
    today((await getSettings()).timezone),
    -qty,
    item.last_price,
    estimateId,
  );
  revalidatePath(`/estimates/${estimateId}`);
  const left = Math.round((item.on_hand - qty) * 1000) / 1000;
  return {
    ok: left < 0 ? `Recorded. Stock of ${item.name} now shows ${left} ${item.unit}: check the shelf and set the right amount.` : "Recorded.",
  };
}

export async function removeUseAction(form: FormData) {
  await requireUser();
  const move = await first<{ estimate_id: number }>("SELECT estimate_id FROM stock_moves WHERE id = ? AND kind = 'use'", id(form));
  if (!move) return;
  await run("DELETE FROM stock_moves WHERE id = ? AND kind = 'use'", id(form));
  revalidatePath(`/estimates/${move.estimate_id}`);
  revalidatePath("/stock");
}

/**
 * Sets what is really in hand: for stock he already has before using the app, and for corrections
 * after counting the shelf. Not an expense.
 */
export async function setStockAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const target = Number(text(form, "qty", 20));
  if (!Number.isFinite(target) || text(form, "qty", 20) === "") return { error: "Type the amount in hand." };
  const typedPrice = text(form, "price", 20);
  const price = typedPrice ? parseMoney(typedPrice) : null;
  if (typedPrice && price === null) return { error: "Type the price as a number." };
  let stockId = id(form, "stock_id");
  if (!stockId) {
    const name = text(form, "name", 100);
    if (!name) return { error: "Type the item's name." };
    const cloth = await first<{ id: number; name: string; cost: number }>(
      "SELECT id, name, cost FROM items WHERE category = 'cloth' AND active = 1 AND name = ? COLLATE NOCASE",
      name,
    );
    const unit = cloth ? "Mtr" : text(form, "unit", 10) || "Nos.";
    await run(
      "INSERT INTO stock (name, unit, last_price, item_id) VALUES (?, ?, ?, ?) ON CONFLICT (name) DO NOTHING",
      cloth?.name ?? name,
      unit,
      price ?? cloth?.cost ?? 0,
      cloth?.id ?? null,
    );
    stockId = (await first<{ id: number }>("SELECT id FROM stock WHERE name = ?", cloth?.name ?? name))?.id ?? 0;
  }
  const item = await first<{ on_hand: number; last_price: number }>(`SELECT last_price, ${ON_HAND} AS on_hand FROM stock WHERE id = ?`, stockId);
  if (!item) return { error: "Stock item not found." };
  const d = db();
  await d.batch([
    ...(price !== null ? [d.prepare("UPDATE stock SET last_price = ? WHERE id = ?").bind(price, stockId)] : []),
    d
      .prepare("INSERT INTO stock_moves (stock_id, move_date, qty, kind, unit_price) VALUES (?, ?, ?, 'set', ?)")
      .bind(stockId, today((await getSettings()).timezone), target - item.on_hand, price ?? item.last_price),
  ]);
  revalidatePath("/stock");
  revalidatePath(`/stock/${stockId}`);
  return { ok: "Stock set." };
}

export async function updateExpenseAction(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const amount = parseMoney(form.get("amount"));
  const date = text(form, "exp_date");
  if (!isDate(date)) return { error: "Choose a date." };
  if (amount === null || amount <= 0) return { error: "Enter the amount spent." };
  const late = await future(date);
  if (late) return { error: late };
  await run(
    "UPDATE expenses SET exp_date = ?, category = ?, description = ?, amount = ? WHERE id = ?",
    date,
    text(form, "category", 50),
    text(form, "description", 200),
    amount,
    id(form),
  );
  revalidatePath("/expenses");
  return { ok: "Saved." };
}

export async function deleteExpenseAction(form: FormData) {
  await requireUser();
  const expenseId = id(form);
  const expense = await first<{ kind: string; description: string; unit_price: number; prev_cost: number | null; stock_id: number | null }>(
    `SELECT kind, description, unit_price, prev_cost,
            (SELECT stock_id FROM stock_moves WHERE expense_id = expenses.id LIMIT 1) AS stock_id
     FROM expenses WHERE id = ?`,
    expenseId,
  );
  if (!expense) return;
  const d = db();
  const LATER = "SELECT 1 FROM expenses x WHERE x.kind = 'purchase' AND x.description = ?2 COLLATE NOCASE AND x.id > ?3";
  await d.batch([
    // A purchase that went into stock takes that stock back out with it
    d.prepare("DELETE FROM stock_moves WHERE expense_id = ?").bind(expenseId),
    d.prepare("DELETE FROM expenses WHERE id = ?").bind(expenseId),
    ...(expense.kind === "purchase"
      ? [
          // It also takes its price back: a cloth returns to what it cost before, unless a later purchase
          // or a change in Products has set the price since
          d
            .prepare(
              `UPDATE items SET cost = COALESCE(?1, (SELECT unit_price FROM expenses WHERE kind = 'purchase' AND description = ?2 COLLATE NOCASE ORDER BY id DESC LIMIT 1), cost)
               WHERE category = 'cloth' AND name = ?2 COLLATE NOCASE AND cost = ?4 AND NOT EXISTS (${LATER})`,
            )
            .bind(expense.prev_cost, expense.description, expenseId, expense.unit_price),
          d.prepare("UPDATE items SET rate = cost + (SELECT cloth_margin FROM settings WHERE id = 1) WHERE category = 'cloth' AND name = ? COLLATE NOCASE").bind(expense.description),
          ...(expense.stock_id
            ? [
                // The stock item goes back to the price it was last bought or set at; with nothing left of it, it goes too
                d
                  .prepare(
                    `UPDATE stock SET last_price = COALESCE(
                         (SELECT unit_price FROM stock_moves WHERE stock_id = stock.id AND kind IN ('purchase', 'set') ORDER BY id DESC LIMIT 1),
                         (SELECT cost FROM items WHERE id = stock.item_id), last_price)
                     WHERE id = ?1 AND last_price = ?2`,
                  )
                  .bind(expense.stock_id, expense.unit_price),
                d.prepare("DELETE FROM stock WHERE id = ? AND NOT EXISTS (SELECT 1 FROM stock_moves WHERE stock_id = stock.id)").bind(expense.stock_id),
              ]
            : []),
        ]
      : []),
  ]);
  revalidatePath("/expenses");
  revalidatePath("/purchases");
  revalidatePath("/stock");
}

// ---------- Notifications on the owner's phone ----------

type PushSubscriptionJSON = { endpoint?: string; keys?: { p256dh?: string; auth?: string } };

/** A phone turned notifications on. */
export async function savePushAction(sub: PushSubscriptionJSON): Promise<FormState> {
  const user = await requireUser();
  const endpoint = String(sub?.endpoint ?? "");
  const p256dh = String(sub?.keys?.p256dh ?? "");
  const auth = String(sub?.keys?.auth ?? "");
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth || p256dh.length > 200 || auth.length > 100) {
    return { error: "This phone did not give a usable address for notifications." };
  }
  await run(
    `INSERT INTO push_subs (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
    user.id,
    endpoint,
    p256dh,
    auth,
  );
  return { ok: "Notifications are on for this phone." };
}

/** A phone turned notifications off. */
export async function removePushAction(endpoint: string): Promise<void> {
  await requireUser();
  await run("DELETE FROM push_subs WHERE endpoint = ?", String(endpoint ?? ""));
}

/** Which automatic notifications the owner wants. `off` lists the kinds switched off. */
export async function saveNotifyAction(off: string[]): Promise<void> {
  await requireUser();
  const known = new Set<string>(NOTIFY_KINDS.map(([kind]) => kind));
  await run("UPDATE settings SET notify_off = ? WHERE id = 1", [...new Set(off)].filter((k) => known.has(k)).join("|"));
  revalidatePath("/more");
}

export async function testPushAction(): Promise<FormState> {
  await requireUser();
  const env = getCloudflareContext().env as unknown as Parameters<typeof sendToOwner>[0];
  const reached = await sendToOwner(env, { title: "CurtainDesk", body: "Notifications are working on this phone.", url: "/notifications" });
  return reached ? { ok: `Sent to ${reached} phone${reached === 1 ? "" : "s"}.` } : { error: "Could not send. Turn notifications off and on again." };
}
