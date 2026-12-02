import Link from "next/link";
import { showDate } from "@/lib/dates";
import type { EstimateRow as Row } from "@/lib/estimates";
import { rs } from "@/lib/money";
import { customerLabel, type Settings } from "@/lib/settings";

export type Stage = "cancelled" | "waiting" | "agreed" | "part" | "paid";

/** Where a job stands: waiting for the customer, agreed, part paid or paid in full. */
export function stageOf(status: string, total: number, billed: number): Stage {
  if (status === "cancelled") return "cancelled";
  if (status === "open") return "waiting";
  if (billed >= total) return "paid";
  return billed > 0 ? "part" : "agreed";
}

// A job reads like a traffic light: grey while waiting, orange while money is due, green once paid
const STAGES: Record<Stage, { label: string; dot: string; badge: string }> = {
  cancelled: { label: "Cancelled", dot: "bg-[#aeaeb2]", badge: "bg-soft text-muted" },
  waiting: { label: "Waiting", dot: "bg-[#8e8e93]", badge: "bg-soft text-ink" },
  agreed: { label: "Agreed", dot: "bg-wait", badge: "bg-wait-soft text-wait" },
  part: { label: "Part paid", dot: "bg-wait", badge: "bg-wait-soft text-wait" },
  paid: { label: "Paid", dot: "bg-good", badge: "bg-good-soft text-good" },
};

export function EstimateBadge({ status, total, billed }: { status: string; total: number; billed: number }) {
  const stage = STAGES[stageOf(status, total, billed)];
  return (
    <span className={`badge inline-flex items-center gap-1.5 ${stage.badge}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${stage.dot}`} />
      {stage.label}
    </span>
  );
}

/** One job in a list. The whole row opens it; an agreed job shows how much of it has been paid. */
export function EstimateRow({ row, s }: { row: Row; s: Settings; showBalance?: boolean }) {
  const stage = stageOf(row.status, row.total, row.billed);
  const balance = row.total - row.billed;
  return (
    <Link href={`/estimates/${row.id}`} className="block border-b border-line py-4 transition last:border-0 hover:bg-soft -mx-3 rounded-2xl px-3">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="truncate font-semibold">{customerLabel(row)}</div>
          <div className="mt-0.5 text-sm text-muted">
            {s.quote_prefix}{row.seq} · {showDate(row.est_date)}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-semibold tabular-nums">{rs(row.total, s.currency)}</div>
          <EstimateBadge status={row.status} total={row.total} billed={row.billed} />
        </div>
      </div>
      {(stage === "part" || stage === "agreed") && (
        <div className="mt-3 flex items-center gap-3">
          <div className="meter flex-1"><span style={{ width: `${Math.round((row.billed / row.total) * 100)}%` }} /></div>
          <div className="shrink-0 text-xs font-semibold text-wait tabular-nums">{rs(balance, s.currency)} to collect</div>
        </div>
      )}
    </Link>
  );
}
