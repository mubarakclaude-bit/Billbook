import { isDate, isMonth, monthLabel, showDate } from "./dates";

// The stretch of time a list is showing: everything, one week, one month, one year, or dates he picks.
// It lives in the page address (?period=month&at=2026-10-01), so Back, reload and sharing all keep it.

export type Period = "all" | "week" | "month" | "year" | "custom";

export type Range = {
  period: Period;
  /** First and last day shown, as YYYY-MM-DD; "" means no limit on that side */
  from: string;
  to: string;
  label: string;
  /** A day inside the period before and the one after, for the arrows; "" when there is none to go to */
  prev: string;
  next: string;
};

export const PERIODS: Period[] = ["all", "week", "month", "year", "custom"];

const DAY = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const utc = (date: string) => Date.parse(`${date}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** "6 – 12 Oct 2026", "28 Sep – 4 Oct 2026", "29 Dec 2025 – 4 Jan 2026" */
function weekLabel(from: string, to: string): string {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  const start = fy !== ty ? `${fd} ${MONTHS[fm - 1]} ${fy}` : fm !== tm ? `${fd} ${MONTHS[fm - 1]}` : `${fd}`;
  return `${start} – ${td} ${MONTHS[tm - 1]} ${ty}`;
}

type Query = { period?: string; at?: string; from?: string; to?: string; month?: string };

/**
 * Works out the dates to show from the page address. `fallback` is what a list shows when nothing is chosen.
 * Weeks run Monday to Sunday. The arrows never lead past today.
 */
export function readPeriod(query: Query, today: string, fallback: Period): Range {
  // Older links to Money out carry only a month
  const month = isMonth(query.month) && isDate(`${query.month}-01`) ? `${query.month}-01` : "";
  const period = PERIODS.includes(query.period as Period) ? (query.period as Period) : month ? "month" : fallback;
  const asked = isDate(query.at) ? query.at : month || today;
  const at = asked > today ? today : asked;
  const ahead = (date: string) => (date <= today ? date : "");

  if (period === "week") {
    const monday = utc(at) - ((new Date(utc(at)).getUTCDay() + 6) % 7) * DAY;
    const from = iso(monday);
    const to = iso(monday + 6 * DAY);
    return { period, from, to, label: weekLabel(from, to), prev: iso(monday - 7 * DAY), next: ahead(iso(monday + 7 * DAY)) };
  }
  if (period === "month") {
    const [y, m] = at.split("-").map(Number);
    const from = `${at.slice(0, 7)}-01`;
    return {
      period,
      from,
      to: iso(Date.UTC(y, m, 0)),
      label: monthLabel(at.slice(0, 7)),
      prev: iso(Date.UTC(y, m - 2, 1)),
      next: ahead(iso(Date.UTC(y, m, 1))),
    };
  }
  if (period === "year") {
    const y = Number(at.slice(0, 4));
    return { period, from: `${y}-01-01`, to: `${y}-12-31`, label: String(y), prev: `${y - 1}-01-01`, next: ahead(`${y + 1}-01-01`) };
  }
  if (period === "custom") {
    let from = isDate(query.from) ? query.from : "";
    let to = isDate(query.to) ? query.to : "";
    if (from && to && from > to) [from, to] = [to, from];
    const label = from && to ? (from === to ? showDate(from) : `${showDate(from)} to ${showDate(to)}`) : from ? `From ${showDate(from)}` : to ? `Up to ${showDate(to)}` : "Choose the dates";
    return { period, from, to, label, prev: "", next: "" };
  }
  return { period: "all", from: "", to: "", label: "All time", prev: "", next: "" };
}

/** The part of a page address that keeps this period, for links that must stay inside it (search, pages, filters). */
export function periodQuery(range: Range, fallback: Period): Record<string, string> {
  if (range.period === "custom") return { period: "custom", ...(range.from && { from: range.from }), ...(range.to && { to: range.to }) };
  if (range.period === "all") return fallback === "all" ? {} : { period: "all" };
  return { period: range.period, at: range.from };
}
