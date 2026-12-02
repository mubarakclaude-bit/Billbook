// Automatic notifications to the owner's phone (2026-11-20). Cloudflare's timer runs `runAlerts` every hour
// (worker.ts → /api/tick). Each check reads the shop's records only; the one table it writes is `notices`, its
// memory of what it already said, so nothing is sent twice. Every kind can be switched off in More.
import { LOW_STOCK, loadInsights, OWING, slipChecks } from "./insights";
import { db } from "./db";
import { rs } from "./money";
import { sendToOwner, type PushMessage } from "./push";
import type { Settings } from "./settings";
import { RULES } from "./tips";
import { NOTIFY_KINDS, type NotifyKind } from "./notify-kinds";

export { NOTIFY_KINDS, type NotifyKind };

/** The rules behind the automatic notifications */
const TIMES = { morning: 9, evening: 20, summary: 19, lateBy: 2 } as const;
const DAYS = { overdue: 30, followFirst: 3, followAgain: 7, lead: 2, leadMax: 14 } as const;
/** More new things of one kind than this at once become one message instead of one each */
const MAX_EACH = 3;

export function kindOn(s: Pick<Settings, "notify_off"> | null | undefined, kind: NotifyKind): boolean {
  return !(s?.notify_off ?? "").split("|").includes(kind);
}

type Env = Parameters<typeof sendToOwner>[0];
type Outgoing = PushMessage & { kind: NotifyKind };
type Clock = { date: string; hour: number; weekday: number };

/** The shop's date, hour (0 to 23) and weekday (0 is Sunday) right now. */
export function shopClock(timezone: string, at = new Date()): Clock {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short" })
        .formatToParts(at)
        .map((p) => [p.type, p.value]),
    );
    return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday) };
  } catch {
    return { date: at.toISOString().slice(0, 10), hour: at.getUTCHours(), weekday: at.getUTCDay() };
  }
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const names = (list: string[]) => (list.length <= 3 ? list.join(", ") : `${list.slice(0, 3).join(", ")} and ${list.length - 3} more`);
const nameOf = (r: { name: string; place: string }) => (r.place ? `${r.name}, ${r.place}` : r.name);

type Found = { key: string; message: PushMessage };

/**
 * One hourly look at the shop. Returns what it sent (or, with `dry`, what it would send, saving nothing).
 * The first run ever only notes what is already there, so turning this on does not bring a flood of old news.
 */
export async function runAlerts(env: Env, options: { at?: Date; dry?: boolean; inbox?: boolean } = {}): Promise<{ sent: number; messages: Outgoing[] }> {
  // `inbox`: everything that needs attention right now, for the Notifications screen (any hour, nothing remembered)
  const inbox = Boolean(options.inbox);
  const d = db();
  const s = await d.prepare("SELECT * FROM settings WHERE id = 1").first<Settings>();
  if (!s) return { sent: 0, messages: [] };
  const clock = shopClock(s.timezone, options.at);
  const { date: today, hour } = clock;
  const money = (minor: number) => rs(minor, s.currency);
  const number = (seq: number) => `${s.quote_prefix}${seq}`;
  const on = (kind: NotifyKind) => inbox || kindOn(s, kind);
  const inWindow = (from: number) => inbox || (hour >= from && hour <= from + TIMES.lateBy);

  const seen = inbox ? new Set<string>() : new Set((await d.prepare("SELECT key FROM notices").all<{ key: string }>()).results.map((r) => r.key));
  const firstRun = !inbox && !seen.has("started");
  const out: Outgoing[] = [];
  const remember: string[] = [];
  const forget: string[] = [];

  /** New things of one kind: one message each, or one together when there are many. Already-told ones are skipped. */
  function each(kind: NotifyKind, found: Found[], together: (n: number) => PushMessage) {
    const fresh = found.filter((f) => !seen.has(f.key));
    remember.push(...fresh.map((f) => f.key));
    if (firstRun || !on(kind) || fresh.length === 0) return;
    if (!inbox && fresh.length > MAX_EACH) out.push({ kind, ...together(fresh.length) });
    else out.push(...fresh.map((f) => ({ kind, ...f.message })));
  }
  /** Once a day (or week, or month): skipped if already sent for that key */
  function once(kind: NotifyKind, key: string, make: () => PushMessage | null) {
    if (seen.has(key)) return;
    remember.push(key);
    const message = on(kind) ? make() : null;
    if (message) out.push({ kind, ...message });
  }

  const morningDue = inWindow(TIMES.morning);
  const day = (sql: string) => d.prepare(sql).bind(today);
  type Row = Record<string, string | number>;
  const [owingRows, waitingRows, leadRows, stockRows, totals, todayRows] = (
    await d.batch<Row>([
      day(
        `SELECT o.id, o.seq, o.total, o.billed, o.last, o.bills, c.name, c.place, CAST(julianday(?1) - julianday(o.last) AS INTEGER) AS days
         FROM (${OWING}) o JOIN customers c ON c.id = o.customer_id WHERE o.last <= date(?1, '-${DAYS.overdue} days') ORDER BY o.last`,
      ),
      day(
        `SELECT e.id, e.seq, e.total, c.name, c.place, CAST(julianday(?1) - julianday(e.est_date) AS INTEGER) AS days
         FROM estimates e JOIN customers c ON c.id = e.customer_id
         WHERE e.status = 'open' AND e.est_date <= date(?1, '-${DAYS.followFirst} days') AND e.est_date >= date(?1, '-${RULES.followMaxDays} days')
         ORDER BY e.est_date`,
      ),
      d.prepare(
        `SELECT id, name, place, total, saved_by, updated_at, CAST(julianday('now') - julianday(updated_at) AS INTEGER) AS days FROM calculations
         WHERE estimate_id IS NULL AND updated_at <= datetime('now', '-${DAYS.lead} days') AND updated_at >= datetime('now', '-${DAYS.leadMax} days')
         ORDER BY updated_at`,
      ),
      day(`${LOW_STOCK} ORDER BY s.name`),
      day(`SELECT COUNT(*) AS n, COALESCE(SUM(total - billed), 0) AS v, COALESCE(SUM(last <= date(?1, '-${RULES.payDays} days')), 0) AS due FROM (${OWING})`),
      day(
        `SELECT (SELECT COUNT(*) FROM bills WHERE status = 'active' AND bill_date = ?1) AS bills,
                (SELECT COALESCE(SUM(amount), 0) FROM bills WHERE status = 'active' AND bill_date = ?1) AS rec,
                (SELECT COUNT(*) FROM expenses WHERE exp_date = ?1) AS expenses,
                (SELECT COALESCE(SUM(amount), 0) FROM expenses WHERE exp_date = ?1) AS spent,
                (SELECT COUNT(*) FROM estimates WHERE est_date = ?1 AND status <> 'cancelled') AS estimates,
                (SELECT COALESCE(SUM(total), 0) FROM estimates WHERE est_date = ?1 AND status <> 'cancelled') AS quoted`,
      ),
    ])
  ).map((r) => r.results as Row[]);

  // ---- At 9 in the morning (the first run ever also notes what is already there, at any hour) ----
  if (morningDue || firstRun) {
    const t = totals[0] as { n: number; v: number; due: number };
    if (morningDue) once("morning", `morning:${today}`, () =>
      t.n > 0
        ? {
            title: `${money(t.v)} to collect`,
            body: `From ${plural(t.n, "job")}.${t.due > 0 ? ` ${t.due} ${t.due === 1 ? "has" : "have"} waited over ${RULES.payDays} days for a payment.` : ""} Tap to see who to call.`,
            url: "/insights",
          }
        : null,
    );

    each(
      "overdue",
      owingRows.map((r) => ({
        key: `due:${r.id}:${r.last}`,
        message: {
          title: `${r.name}: ${money(Number(r.total) - Number(r.billed))} still to pay`,
          body: `${Number(r.bills) > 0 ? `No payment for ${r.days} days` : `Agreed ${r.days} days ago, nothing paid yet`} on estimate ${number(Number(r.seq))}. Tap to call.`,
          url: `/estimates/${r.id}`,
        },
      })),
      (n) => ({ title: `${n} jobs have waited ${DAYS.overdue} days for a payment`, body: "Tap to see who to call.", url: "/insights" }),
    );

    each(
      "followup",
      waitingRows.map((r) => {
        const again = Number(r.days) >= DAYS.followAgain;
        return {
          key: `${again ? "wait7" : "wait3"}:${r.id}`,
          message: {
            title: `${r.name}'s ${money(Number(r.total))} estimate is still waiting`,
            body: `Estimate ${number(Number(r.seq))}, given ${r.days} days ago. ${again ? "A call now often settles it." : "Call to ask?"}`,
            url: `/estimates/${r.id}`,
          },
        };
      }),
      (n) => ({ title: `${n} estimates are waiting for a yes`, body: "Tap to see who to follow up.", url: "/insights" }),
    );

    each(
      "leads",
      leadRows.map((r) => ({
        key: `lead:${r.id}:${r.updated_at}`,
        message: {
          title: `${nameOf(r as { name: string; place: string })}: measured, no estimate yet`,
          body: `${r.saved_by ? `Saved by ${r.saved_by}` : "Saved"} ${r.days} days ago, ${money(Number(r.total))}. Tap to make the estimate.`,
          url: `/calculator?calc=${r.id}`,
        },
      })),
      (n) => ({ title: `${n} calculations have no estimate yet`, body: "Customers measured but not yet given a price.", url: "/calculator/saved" }),
    );

    // Stock: told once each time an item runs low; once it is back up it can be told again
    const low = new Set(stockRows.map((r) => `stock:${r.id}`));
    for (const key of seen) if (key.startsWith("stock:") && !low.has(key)) forget.push(key);
    const freshLow = stockRows.filter((r) => !seen.has(`stock:${r.id}`));
    remember.push(...freshLow.map((r) => `stock:${r.id}`));
    if (!firstRun && on("stock") && freshLow.length > 0) {
      out.push({
        kind: "stock",
        title: freshLow.length === 1 ? `Running low: ${freshLow[0].name}` : `${freshLow.length} things running low`,
        body: `${names(freshLow.map((r) => `${r.name} (${Number(r.on_hand)} ${r.unit} left)`))}. Tap to see stock.`,
        url: "/stock",
      });
    }
  }

  // ---- Every hour: anything new that looks like a slip ----
  const insights = await loadInsights(d, today);
  each(
    "slips",
    slipChecks(insights.slips, s).map((c) => ({ key: `slip:${c.key}`, message: { title: "Worth a second look", body: c.text, url: c.href } })),
    (n) => ({ title: `${n} entries are worth a second look`, body: "They look like typing slips. Tap to check them.", url: "/insights" }),
  );

  // ---- 8 in the evening: the day's entries ----
  if (inWindow(TIMES.evening)) {
    const t = todayRows[0] as Record<string, number>;
    once("evening", `evening:${today}`, () => {
      if (!t.bills && !t.expenses && !t.estimates) return null;
      const parts = [
        t.bills ? `${plural(t.bills, "bill")} ${money(t.rec)}` : "",
        t.expenses ? `${plural(t.expenses, "expense")} ${money(t.spent)}` : "",
        t.estimates ? `${plural(t.estimates, "estimate")} ${money(t.quoted)}` : "",
      ].filter(Boolean);
      return { title: `Today: ${money(t.rec)} in, ${money(t.spent)} out`, body: `${parts.join(" · ")}. Tap to check nothing is missing.`, url: "/bills" };
    });
  }

  // ---- 7 in the evening: the week on Sunday, the month on its last day ----
  if (inWindow(TIMES.summary)) {
    const sums = (from: string, to: string) =>
      d
        .prepare(
          `SELECT (SELECT COALESCE(SUM(amount), 0) FROM bills WHERE status = 'active' AND bill_date BETWEEN ?1 AND ?2) AS rec,
                  (SELECT COALESCE(SUM(amount), 0) FROM expenses WHERE exp_date BETWEEN ?1 AND ?2) AS spent`,
        )
        .bind(from, to)
        .first<{ rec: number; spent: number }>();

    if (clock.weekday === 0 && !seen.has(`week:${today}`)) {
      const [week, before] = await Promise.all([sums(addDays(today, -6), today), sums(addDays(today, -13), addDays(today, -7))]);
      once("week", `week:${today}`, () => {
        if (!week || (!week.rec && !week.spent)) return null;
        const profit = week.rec - week.spent;
        return {
          title: profit >= 0 ? `This week: ${money(profit)} profit` : `This week: ${money(-profit)} more out than in`,
          body: `Received ${money(week.rec)}${before ? ` (last week ${money(before.rec)})` : ""}, spent ${money(week.spent)}. Tap for the full picture.`,
          url: "/reports",
        };
      });
    }

    const month = today.slice(0, 7);
    if (addDays(today, 1).slice(0, 7) !== month && !seen.has(`month:${month}`)) {
      const [m, top] = await Promise.all([
        sums(`${month}-01`, today),
        d
          .prepare(
            `SELECT CASE WHEN category <> '' THEN category WHEN kind = 'purchase' THEN 'Purchases' ELSE 'Other' END AS k, SUM(amount) AS v
             FROM expenses WHERE exp_date BETWEEN ?1 AND ?2 GROUP BY k ORDER BY v DESC LIMIT 1`,
          )
          .bind(`${month}-01`, today)
          .first<{ k: string; v: number }>(),
      ]);
      const t = totals[0] as { n: number; v: number };
      const name = new Date(`${month}-01T00:00:00Z`).toLocaleString("en-IN", { month: "long", timeZone: "UTC" });
      once("month", `month:${month}`, () => {
        if (!m || (!m.rec && !m.spent)) return null;
        const profit = m.rec - m.spent;
        return {
          title: profit >= 0 ? `${name}: ${money(profit)} profit` : `${name}: ${money(-profit)} more out than in`,
          body: `Received ${money(m.rec)}, spent ${money(m.spent)}${top ? `, most on ${top.k} (${money(top.v)})` : ""}.${t.n > 0 ? ` ${money(t.v)} still to collect.` : ""}`,
          url: "/reports",
        };
      });
    }
  }

  if (firstRun) remember.push("started");
  if (options.dry || inbox) return { sent: 0, messages: out };

  // Remember first, so a slow phone service can never cause a second copy next hour
  const writes = [
    ...remember.map((key) => d.prepare("INSERT OR IGNORE INTO notices (key) VALUES (?)").bind(key)),
    ...forget.map((key) => d.prepare("DELETE FROM notices WHERE key = ?").bind(key)),
    // Day-by-day keys are only needed for a while
    d.prepare("DELETE FROM notices WHERE sent_at < datetime('now', '-400 days') AND key <> 'started'"),
  ];
  await d.batch(writes);
  let sent = 0;
  for (const message of out) sent += await sendToOwner(env, message);
  return { sent, messages: out };
}
