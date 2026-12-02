// The numbers behind Insights and the warnings, in one place so every screen uses the same ones.

export const RULES = {
  /** An agreed estimate with no payment for this many days is one to call about */
  payDays: 14,
  /** A waiting estimate is worth a follow-up between these two ages; older ones are probably dead */
  followDays: 7,
  followMaxDays: 60,
  /** Stock is low when less is left than was used in this many days */
  stockDays: 30,
  /** Odd entries are only pointed out for this long, so an old one does not nag for ever */
  lookBackDays: 90,
  /** A price this many times above or below the usual one is probably a slip of the finger */
  priceTimes: 5,
  buyTimes: 3,
  /** An estimate this many times the usual size is worth a second look */
  bigTimes: 10,
  /** The same bill or estimate saved again within this many minutes is asked about first */
  repeatMinutes: 10,
};

/** True when a price is so far from the usual one, either way, that it is likely a typing slip. */
export function oddPrice(price: number | null, usual: number | undefined, times: number): boolean {
  if (price === null || !usual || usual <= 0 || price <= 0) return false;
  return price >= usual * times || price * times <= usual;
}

/** "today", "yesterday", "12 days ago" */
export function ago(days: number): string {
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

/** "just now", "2 minutes ago" */
export function minutesAgo(minutes: number): string {
  return minutes < 1 ? "just now" : minutes === 1 ? "a minute ago" : `${minutes} minutes ago`;
}

/** Whole days since a time the database wrote (UTC, "YYYY-MM-DD HH:MM:SS"). */
export function daysSince(utc: string): number {
  return Math.max(Math.floor((Date.now() - Date.parse(`${utc.replace(" ", "T")}Z`)) / 86_400_000), 0);
}
