import { cookies } from "next/headers";
import { isDate, shiftMonth, showDate } from "./dates";
import { rs } from "./money";
import type { Settings } from "./settings";
import { RULES } from "./tips";

// Insights only ever read the shop's records; nothing here changes an estimate, a bill or an expense.
// The rules live in this one file so the count on Home and the Insights screen cannot disagree.

export const TIPS_COOKIE = "curtaindesk_insights";

/** Insights and warnings can be switched off in Settings. The choice is kept on the device, so no table changes. */
export async function tipsOn(): Promise<boolean> {
  return (await cookies()).get(TIPS_COOKIE)?.value !== "off";
}

/** Agreed estimates with money still to come, and the date of the last payment (or of the estimate if none). */
export const OWING = `SELECT e.id, e.seq, e.total, e.customer_id, COALESCE(SUM(b.amount), 0) AS billed,
    COALESCE(MAX(b.bill_date), e.est_date) AS last, COUNT(b.id) AS bills
  FROM estimates e LEFT JOIN bills b ON b.estimate_id = e.id AND b.status = 'active'
  WHERE e.status = 'confirmed' GROUP BY e.id HAVING e.total > COALESCE(SUM(b.amount), 0)`;
const PAY_DUE = `last <= date(?1, '-${RULES.payDays} days')`;
/** Waiting estimates old enough to ask about, but not so old that they are dead */
export const FOLLOW = `e.status = 'open' AND e.est_date <= date(?1, '-${RULES.followDays} days') AND e.est_date >= date(?1, '-${RULES.followMaxDays} days')`;
/** Stock that has gone below zero, or has less left than the last month used */
export const LOW_STOCK = `SELECT s.id, s.name, s.unit, ROUND(COALESCE(SUM(m.qty), 0), 3) AS on_hand,
    ROUND(COALESCE(-SUM(CASE WHEN m.kind = 'use' AND m.move_date >= date(?1, '-${RULES.stockDays} days') THEN m.qty END), 0), 3) AS used
  FROM stock s LEFT JOIN stock_moves m ON m.stock_id = s.id GROUP BY s.id
  HAVING on_hand < 0 OR (used > 0 AND on_hand < used)`;
/** The middle estimate by size: what a usual job is worth. Not thrown off by one huge or tiny estimate. */
const USUAL = `(SELECT total FROM estimates WHERE status <> 'cancelled' ORDER BY total
    LIMIT 1 OFFSET (SELECT COUNT(*) FROM estimates WHERE status <> 'cancelled') / 2)`;
const ENOUGH = `(SELECT COUNT(*) FROM estimates WHERE status <> 'cancelled') >= 5`;

export type Attention = { pay: number; follow: number; stock: number };

/** How many things need him today, for the line on Home. One statement, so it rides along with Home's own. */
export function attentionCounts(d: D1Database, today: string) {
  return d
    .prepare(
      `SELECT (SELECT COUNT(*) FROM (${OWING}) WHERE ${PAY_DUE}) AS pay,
              (SELECT COUNT(*) FROM estimates e WHERE ${FOLLOW}) AS follow,
              (SELECT COUNT(*) FROM (${LOW_STOCK})) AS stock`,
    )
    .bind(today);
}

/** What a usual estimate comes to, in paise; 0 until there are enough estimates to judge by. */
export function usualEstimate(d: D1Database) {
  return d.prepare(`SELECT CASE WHEN ${ENOUGH} THEN COALESCE(${USUAL}, 0) ELSE 0 END AS v`).first<{ v: number }>();
}

export type Owing = { id: number; seq: number; total: number; billed: number; bills: number; days: number; name: string; place: string; phone: string };
export type Waiting = { id: number; seq: number; total: number; est_date: string; days: number; name: string; place: string; phone: string };
export type LowStock = { id: number; name: string; unit: string; on_hand: number; used: number };
export type Job = { id: number; seq: number; total: number; cost: number; name: string; place: string };
export type Check = { key: string; href: string; text: string };

type Row = Record<string, string | number | null>;

/** The same day last month, or that month's last day when it is shorter ("31 March" becomes "28 February"). */
function sameDayLastMonth(today: string): string {
  const month = shiftMonth(today.slice(0, 7), -1);
  for (let day = Number(today.slice(8)); day > 27; day--) {
    const date = `${month}-${String(day).padStart(2, "0")}`;
    if (isDate(date)) return date;
  }
  return `${month}-${today.slice(8)}`;
}

/** Everything the Insights screen shows, in one trip to the database. */
export async function loadInsights(d: D1Database, today: string) {
  const monthStart = `${today.slice(0, 7)}-01`;
  const lastStart = `${shiftMonth(today.slice(0, 7), -1)}-01`;
  const lastSameDay = sameDayLastMonth(today);
  const recent = `date(?1, '-${RULES.lookBackDays} days')`;
  const day = (sql: string) => d.prepare(sql).bind(today);

  const results = await d.batch<Row>([
    // 0, 1: who owes, longest wait first, and the totals
    day(
      `SELECT o.id, o.seq, o.total, o.billed, o.bills, c.name, c.place, c.phone,
              CAST(julianday(?1) - julianday(o.last) AS INTEGER) AS days
       FROM (${OWING}) o JOIN customers c ON c.id = o.customer_id ORDER BY o.last, o.id LIMIT 12`,
    ),
    day(`SELECT COUNT(*) AS n, COALESCE(SUM(total - billed), 0) AS v, COALESCE(SUM(${PAY_DUE}), 0) AS due FROM (${OWING})`),
    // 2, 3: estimates still waiting for a yes, freshest first, and the totals
    day(
      `SELECT e.id, e.seq, e.total, e.est_date, c.name, c.place, c.phone,
              CAST(julianday(?1) - julianday(e.est_date) AS INTEGER) AS days
       FROM estimates e JOIN customers c ON c.id = e.customer_id WHERE ${FOLLOW} ORDER BY e.est_date DESC, e.id DESC LIMIT 12`,
    ),
    day(
      `SELECT COUNT(*) AS n, COALESCE(SUM(e.total), 0) AS v, COALESCE(SUM(${FOLLOW}), 0) AS follow,
              COALESCE(SUM(e.est_date < date(?1, '-${RULES.followMaxDays} days')), 0) AS old
       FROM estimates e WHERE e.status = 'open'`,
    ),
    // 4: stock
    day(`${LOW_STOCK} ORDER BY on_hand, s.name LIMIT 20`),
    // 5, 6: this month so far against the same days last month, and where most of the money went
    d
      .prepare(
        `SELECT (SELECT COALESCE(SUM(amount), 0) FROM bills WHERE status = 'active' AND bill_date BETWEEN ?2 AND ?1) AS rec,
                (SELECT COALESCE(SUM(amount), 0) FROM bills WHERE status = 'active' AND bill_date BETWEEN ?3 AND ?4) AS rec_before,
                (SELECT COALESCE(SUM(amount), 0) FROM expenses WHERE exp_date BETWEEN ?2 AND ?1) AS spent,
                (SELECT COALESCE(SUM(amount), 0) FROM expenses WHERE exp_date BETWEEN ?3 AND ?4) AS spent_before`,
      )
      .bind(today, monthStart, lastStart, lastSameDay),
    d
      .prepare(
        `SELECT CASE WHEN category <> '' THEN category WHEN kind = 'purchase' THEN 'Purchases' ELSE 'Other' END AS k, SUM(amount) AS v
         FROM expenses WHERE exp_date BETWEEN ?2 AND ?1 GROUP BY k ORDER BY v DESC LIMIT 1`,
      )
      .bind(today, monthStart),
    // 7: agreed jobs that have expenses recorded on them
    d.prepare(
      `SELECT e.id, e.seq, e.total, c.name, c.place,
              CAST(COALESCE((SELECT SUM(ROUND(-m.qty * m.unit_price)) FROM stock_moves m WHERE m.estimate_id = e.id AND m.kind = 'use'), 0)
                 + COALESCE((SELECT SUM(amount) FROM expenses WHERE estimate_id = e.id), 0) AS INTEGER) AS cost
       FROM estimates e JOIN customers c ON c.id = e.customer_id
       WHERE e.status = 'confirmed' AND cost > 0 ORDER BY e.est_date DESC, e.id DESC LIMIT 40`,
    ),
    // 8 to 14: entries that look like a slip
    day(
      `SELECT 'bill' AS kind, id, seq AS n, bill_date AS date, amount FROM bills WHERE status = 'active' AND bill_date > ?1
       UNION ALL SELECT 'estimate', id, seq, est_date, total FROM estimates WHERE status <> 'cancelled' AND est_date > ?1
       UNION ALL SELECT 'expense', id, id, exp_date, amount FROM expenses WHERE exp_date > ?1 LIMIT 10`,
    ),
    day(
      `SELECT e.id, e.seq, e.total, c.name, ${USUAL} AS usual FROM estimates e JOIN customers c ON c.id = e.customer_id
       WHERE e.status <> 'cancelled' AND e.est_date >= ${recent} AND ${ENOUGH} AND e.total > ${RULES.bigTimes} * ${USUAL}
       ORDER BY e.total DESC LIMIT 5`,
    ),
    day(
      `SELECT e.id, e.seq, l.description, l.rate, p.rate AS usual FROM estimate_lines l JOIN estimates e ON e.id = l.estimate_id
       JOIN items p ON p.id = (SELECT MAX(id) FROM items WHERE active = 1 AND name = l.description COLLATE NOCASE)
       WHERE e.status <> 'cancelled' AND e.est_date >= ${recent} AND l.rate > 0 AND p.rate > 0
         AND (l.rate >= p.rate * ${RULES.priceTimes} OR l.rate * ${RULES.priceTimes} <= p.rate)
       ORDER BY e.id DESC LIMIT 8`,
    ),
    day(
      `SELECT x.id, x.description, x.unit_price, x.exp_date, p.unit_price AS usual FROM expenses x
       JOIN expenses p ON p.id = (SELECT MAX(id) FROM expenses WHERE kind = 'purchase' AND description = x.description COLLATE NOCASE AND id < x.id)
       WHERE x.kind = 'purchase' AND x.exp_date >= ${recent} AND p.unit_price > 0
         AND (x.unit_price >= p.unit_price * ${RULES.buyTimes} OR x.unit_price * ${RULES.buyTimes} <= p.unit_price)
       ORDER BY x.id DESC LIMIT 8`,
    ),
    day(
      `SELECT b.id, b.seq, o.seq AS other, b.amount, b.bill_date FROM bills b
       JOIN bills o ON o.estimate_id = b.estimate_id AND o.amount = b.amount AND o.bill_date = b.bill_date AND o.status = 'active' AND o.seq < b.seq
       WHERE b.status = 'active' AND b.bill_date >= date(?1, '-14 days') GROUP BY b.id ORDER BY b.seq DESC LIMIT 8`,
    ),
    d.prepare(
      `SELECT b.id, b.seq, e.seq AS estimate, e.status FROM bills b JOIN estimates e ON e.id = b.estimate_id
       WHERE b.status = 'active' AND e.status <> 'confirmed' LIMIT 8`,
    ),
    d.prepare(`SELECT MIN(name) AS name, COUNT(*) AS n FROM items WHERE active = 1 GROUP BY name COLLATE NOCASE HAVING n > 1 LIMIT 8`),
  ]);

  const rows = <T>(i: number) => results[i].results as unknown as T[];
  const one = <T>(i: number) => rows<T>(i)[0];
  return {
    owing: rows<Owing>(0),
    owingTotals: one<{ n: number; v: number; due: number }>(1),
    waiting: rows<Waiting>(2),
    waitingTotals: one<{ n: number; v: number; follow: number; old: number }>(3),
    lowStock: rows<LowStock>(4),
    month: one<{ rec: number; rec_before: number; spent: number; spent_before: number }>(5),
    topSpend: one<{ k: string; v: number } | undefined>(6),
    jobs: rows<Job>(7),
    slips: {
      future: rows<{ kind: "bill" | "estimate" | "expense"; id: number; n: number; date: string; amount: number }>(8),
      big: rows<{ id: number; seq: number; total: number; name: string; usual: number }>(9),
      prices: rows<{ id: number; seq: number; description: string; rate: number; usual: number }>(10),
      buys: rows<{ id: number; description: string; unit_price: number; exp_date: string; usual: number }>(11),
      repeats: rows<{ id: number; seq: number; other: number; amount: number; bill_date: string }>(12),
      stray: rows<{ id: number; seq: number; estimate: number; status: string }>(13),
      names: rows<{ name: string; n: number }>(14),
    },
  };
}

type Slips = Awaited<ReturnType<typeof loadInsights>>["slips"];

/** "Worth a second look": each entry that looks like a slip, in words, with the place to fix it. Insights and the notifications share it. */
export function slipChecks(slips: Slips, s: Pick<Settings, "currency" | "bill_prefix" | "quote_prefix">): Check[] {
  const money = (minor: number) => rs(minor, s.currency);
  const number = (seq: number) => `${s.quote_prefix}${seq}`;
  return [
    ...slips.stray.map((b) => ({ key: `stray${b.id}`, href: `/bills/${b.id}`, text: `Bill ${s.bill_prefix}${b.seq} counts as money received, but its estimate ${number(b.estimate)} is ${b.status === "cancelled" ? "cancelled" : "not agreed"}.` })),
    ...slips.repeats.map((b) => ({ key: `repeat${b.id}`, href: `/bills/${b.id}`, text: `Bills ${s.bill_prefix}${b.other} and ${s.bill_prefix}${b.seq} are both ${money(b.amount)} for the same estimate on ${showDate(b.bill_date)}. Was one entered twice?` })),
    ...slips.big.map((e) => ({ key: `big${e.id}`, href: `/estimates/${e.id}`, text: `Estimate ${number(e.seq)} for ${e.name} is ${money(e.total)}. Your usual estimate is about ${money(Math.round(e.usual / 100) * 100)}.` })),
    ...slips.prices.map((l) => ({ key: `price${l.id}${l.description}`, href: `/estimates/${l.id}`, text: `Estimate ${number(l.seq)} has ${l.description} at ${money(l.rate)}. Your price for it is ${money(l.usual)}.` })),
    ...slips.buys.map((x) => ({ key: `buy${x.id}`, href: "/purchases", text: `${x.description} was bought at ${money(x.unit_price)} on ${showDate(x.exp_date)}. The time before it was ${money(x.usual)}.` })),
    ...slips.future.map((f) => ({
      key: `future${f.kind}${f.id}`,
      href: f.kind === "bill" ? `/bills/${f.id}` : f.kind === "estimate" ? `/estimates/${f.id}` : `/expenses?month=${f.date.slice(0, 7)}`,
      text: `${f.kind === "bill" ? `Bill ${s.bill_prefix}${f.n}` : f.kind === "estimate" ? `Estimate ${number(f.n)}` : `An expense of ${money(f.amount)}`} is dated ${showDate(f.date)}, which has not come yet.`,
    })),
    ...slips.names.map((p) => ({ key: `name${p.name}`, href: "/items", text: `${p.n} products are called "${p.name}". Rename or remove one so the right price is always picked.` })),
  ];
}
