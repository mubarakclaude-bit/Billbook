import Link from "next/link";
import { PERIODS, type Period, type Range } from "@/lib/period";

const NAMES: Record<Period, string> = { all: "All", week: "Week", month: "Month", year: "Year", custom: "Custom" };

/**
 * Chooses the stretch of time a list shows: all, a week, a month, a year, or dates he picks.
 * Every choice is a plain link, so there is nothing to wait for beyond the list itself.
 * `keep` is whatever else is in the page address (a search, a filter) and must survive the choice.
 */
export function PeriodBar({
  range,
  path,
  today,
  keep = {},
  arrows = true,
  hash = "",
}: {
  range: Range;
  path: string;
  today: string;
  keep?: Record<string, string>;
  /** Off where the page draws its own earlier and later arrows */
  arrows?: boolean;
  /** Where on the page to land, for a list that sits below a form */
  hash?: string;
}) {
  const kept = Object.fromEntries(Object.entries(keep).filter(([, value]) => value));
  const link = (extra: Record<string, string>) => `${path}?${new URLSearchParams({ ...kept, ...extra })}${hash}`;
  const stepped = range.period === "week" || range.period === "month" || range.period === "year";

  return (
    <div className="space-y-2 print:hidden">
      <div className="scroll-row">
        <div className="flex w-fit shrink-0 rounded-full bg-soft p-1" role="group" aria-label="Period">
          {PERIODS.map((period) => (
            <Link
              key={period}
              href={link({ period })}
              aria-current={range.period === period ? "true" : undefined}
              className={`flex min-h-10 items-center rounded-full px-3.5 text-sm font-semibold whitespace-nowrap ${range.period === period ? "bg-white text-ink" : "text-muted"}`}
            >
              {NAMES[period]}
            </Link>
          ))}
        </div>
      </div>

      {stepped && arrows && (
        <div className="flex items-center gap-2">
          <Link href={link({ period: range.period, at: range.prev })} className="chip bg-soft px-3" aria-label="Earlier">←</Link>
          <span className="min-w-0 flex-1 truncate text-center text-sm font-semibold tabular-nums">{range.label}</span>
          {range.next ? (
            <Link href={link({ period: range.period, at: range.next })} className="chip bg-soft px-3" aria-label="Later">→</Link>
          ) : (
            <span className="chip invisible px-3" aria-hidden>→</span>
          )}
        </div>
      )}

      {range.period === "custom" && (
        <form action={`${path}${hash}`} className="grid grid-cols-2 gap-2">
          {Object.entries(kept).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <input type="hidden" name="period" value="custom" />
          <label><span className="label">From</span><input className="input" type="date" name="from" defaultValue={range.from} max={today} /></label>
          <label><span className="label">To</span><input className="input" type="date" name="to" defaultValue={range.to} max={today} /></label>
          <button className="btn col-span-2">Show these dates</button>
        </form>
      )}
    </div>
  );
}
