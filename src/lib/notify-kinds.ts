// The kinds of automatic notification, each with its own switch in More (src/components/notifications.tsx).
// Kept apart from src/lib/alerts.ts so the phone's screen can show them without loading the server's checks.

export const NOTIFY_KINDS = [
  ["payment", "Money received", "Straight away, when a bill is raised, with the balance left"],
  ["estimate", "New estimate", "Straight away, when an estimate is made"],
  ["agreed", "Estimate agreed or cancelled", "Straight away, when an estimate changes stage"],
  ["expense", "Money spent", "Straight away, when an expense or purchase is added"],
  ["saved", "A calculator user saves", "Straight away, with what they measured"],
  ["morning", "Money to collect", "Every morning at 9"],
  ["overdue", "A job waits 30 days for a payment", "At 9, one message per job"],
  ["followup", "An estimate is still waiting", "At 9, after 3 days and again after 7"],
  ["leads", "Measured, but no estimate yet", "At 9, two days after a calculation is saved"],
  ["stock", "Stock running low", "At 9, once each time something runs low"],
  ["slips", "Possible mistakes", "Within the hour, for anything new in Worth a second look"],
  ["evening", "The day's entries", "Every evening at 8, when anything was entered"],
  ["week", "The week in money", "Sunday at 7 in the evening"],
  ["month", "The month in money", "The last day of the month at 7 in the evening"],
  ["login", "Someone is locked out", "Straight away, after 5 wrong tries"],
] as const;

export type NotifyKind = (typeof NOTIFY_KINDS)[number][0];
