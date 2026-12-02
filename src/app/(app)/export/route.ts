import { requireUser } from "@/lib/auth";
import { today } from "@/lib/dates";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";

type Row = Record<string, string | number | null>;

// Amounts leave the app in rupees, not paise, so the files read naturally in Excel
const LISTS: Record<string, string> = {
  estimates: `SELECT e.seq AS "Estimate no", e.est_date AS "Date", c.name AS "Customer", c.place AS "Place", c.phone AS "Phone",
      e.status AS "Status", e.total / 100.0 AS "Total",
      (SELECT COALESCE(SUM(amount), 0) FROM bills WHERE estimate_id = e.id AND status = 'active') / 100.0 AS "Billed"
    FROM estimates e JOIN customers c ON c.id = e.customer_id ORDER BY e.seq`,
  bills: `SELECT b.seq AS "Bill no", b.bill_date AS "Date", c.name AS "Customer", c.place AS "Place", e.seq AS "Estimate no",
      b.amount / 100.0 AS "Amount", b.method AS "Paid by", b.status AS "Status", b.note AS "Note"
    FROM bills b JOIN estimates e ON e.id = b.estimate_id JOIN customers c ON c.id = e.customer_id ORDER BY b.seq`,
  expenses: `SELECT exp_date AS "Date", kind AS "Type", category AS "For", description AS "Details", qty AS "Count or length", unit AS "Unit",
      unit_price / 100.0 AS "Price each", amount / 100.0 AS "Amount" FROM expenses ORDER BY exp_date, id`,
};

// Everything needed to rebuild the shop's records. Logins and sessions are left out on purpose.
const BACKUP_TABLES = ["settings", "customers", "items", "estimates", "estimate_lines", "bills", "expenses", "stock", "stock_moves", "calculations"];

function csv(rows: Row[]): string {
  if (rows.length === 0) return "";
  const cell = (value: string | number | null) => {
    const text = String(value ?? "");
    // A leading =, +, - or @ would be run as a formula by Excel
    const safe = /^[=+\-@]/.test(text) && typeof value === "string" ? `'${text}` : text;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const header = Object.keys(rows[0]);
  return [header.map(cell).join(","), ...rows.map((row) => header.map((key) => cell(row[key])).join(","))].join("\r\n");
}

function download(body: string, name: string, type: string): Response {
  return new Response(body, {
    headers: { "Content-Type": `${type}; charset=utf-8`, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request) {
  await requireUser();
  const s = await getSettings();
  const what = new URL(request.url).searchParams.get("what") ?? "";
  const stamp = today(s.timezone);
  const d = db();

  if (what === "backup") {
    const results = await d.batch<Row>(BACKUP_TABLES.map((table) => d.prepare(`SELECT * FROM ${table}`)));
    const data = Object.fromEntries(BACKUP_TABLES.map((table, i) => [table, results[i].results]));
    return download(JSON.stringify({ app: "curtaindesk", made: stamp, note: "Amounts are in paise.", data }, null, 1), `curtaindesk-backup-${stamp}.json`, "application/json");
  }
  if (!(what in LISTS)) return new Response("Unknown export", { status: 404 });
  const { results } = await d.prepare(LISTS[what]).all<Row>();
  // The BOM makes Excel read the rupee sign and Malayalam names correctly
  return download("﻿" + csv(results), `curtaindesk-${what}-${stamp}.csv`, "text/csv");
}
