import { getCloudflareContext } from "@opennextjs/cloudflare";
import Link from "next/link";
import { NotifyPrompt } from "@/components/notify-prompt";
import { Icon, icons } from "@/components/icons";
import { InsightsButton } from "@/components/insights-button";
import { requireUser } from "@/lib/auth";
import { monthLabel, showDate, today } from "@/lib/dates";
import { all, db } from "@/lib/db";
import { attentionCounts, tipsOn, type Attention } from "@/lib/insights";
import { rs } from "@/lib/money";
import { customerLabel, getSettings } from "@/lib/settings";

type Sum = { v: number; n: number };
type Activity = { kind: "bill" | "estimate" | "expense"; id: number; date: string; amount: number; name: string; place: string; seq: number };

export default async function HomePage() {
  await requireUser();
  const s = await getSettings();
  const now = today(s.timezone);
  const month = now.slice(0, 7);
  const like = `${month}-%`;
  const d = db();
  const tips = await tipsOn();
  const totals = d.batch<Sum>([
    d.prepare("SELECT COALESCE(SUM(amount), 0) AS v, COUNT(*) AS n FROM bills WHERE status = 'active' AND bill_date LIKE ?").bind(like),
    d.prepare("SELECT COALESCE(SUM(amount), 0) AS v, COUNT(*) AS n FROM expenses WHERE exp_date LIKE ?").bind(like),
    // Agreed estimates that still have a balance: how many, and how much is left on them
    d.prepare(
      `SELECT COALESCE(SUM(balance), 0) AS v, COUNT(*) AS n FROM (
         SELECT e.total - (SELECT COALESCE(SUM(amount), 0) FROM bills WHERE estimate_id = e.id AND status = 'active') AS balance
         FROM estimates e WHERE e.status = 'confirmed') WHERE balance > 0`,
    ),
    d.prepare("SELECT COALESCE(SUM(total), 0) AS v, COUNT(*) AS n FROM estimates WHERE status = 'open'"),
    // What needs him today, counted in the same trip
    ...(tips ? [attentionCounts(d, now)] : []),
  ]);
  // The latest things that happened, whatever they were
  const latest = all<Activity>(
    `SELECT 'bill' AS kind, b.id, b.bill_date AS date, b.amount, c.name, c.place, b.seq
       FROM bills b JOIN estimates e ON e.id = b.estimate_id JOIN customers c ON c.id = e.customer_id WHERE b.status = 'active'
     UNION ALL
     SELECT 'estimate', e.id, e.est_date, e.total, c.name, c.place, e.seq
       FROM estimates e JOIN customers c ON c.id = e.customer_id WHERE e.status <> 'cancelled'
     UNION ALL
     SELECT 'expense', x.id, x.exp_date, x.amount,
       CASE WHEN x.kind = 'purchase' THEN x.description ELSE COALESCE(NULLIF(x.category, ''), NULLIF(x.description, ''), 'Expense') END,
       CASE WHEN x.kind = 'purchase' THEN 'purchase' ELSE '' END, 0 FROM expenses x
     ORDER BY date DESC, id DESC LIMIT 5`,
  );
  // Both lots of figures are fetched side by side
  const [[received, expenses, collect, waiting, counts], recent] = await Promise.all([totals, latest]);
  const one = (r: D1Result<Sum>) => r.results[0] ?? { v: 0, n: 0 };
  const attention = counts?.results[0] as unknown as Attention | undefined;
  const needsHim = Boolean(attention && attention.pay + attention.follow + attention.stock > 0);

  const look = {
    bill: { icon: icons.in, chip: "bg-good-soft text-good", amount: "text-good", sign: "+ " },
    estimate: { icon: icons.estimate, chip: "bg-soft text-ink", amount: "", sign: "" },
    expense: { icon: icons.out, chip: "bg-soft text-ink", amount: "", sign: "− " },
  };
  const tiles = [
    { href: "/estimates?show=collect", icon: icons.in, title: "To collect", sum: one(collect), unit: "agreed", chip: "bg-wait-soft text-wait", amount: "text-wait" },
    { href: "/estimates?show=waiting", icon: icons.clock, title: "Waiting", sum: one(waiting), unit: "not agreed yet", chip: "bg-soft text-ink", amount: "" },
  ];

  return (
    <div className="space-y-6 lg:grid lg:grid-cols-[1.25fr_1fr] lg:items-start lg:gap-6 lg:space-y-0">
      <div className="space-y-6">
        <h1 className="sr-only">Home</h1>
        <NotifyPrompt publicKey={(getCloudflareContext().env as { VAPID_PUBLIC_KEY?: string }).VAPID_PUBLIC_KEY ?? ""} />
        {/* Sits in the top bar beside the logo, where Home has no other button */}
        {tips && <div className="fixed top-2.5 right-5 z-30 md:hidden print:hidden"><InsightsButton dot={needsHim} /></div>}

        {/* The month's money, with the two things he does most right under it */}
        <section className="rounded-[2rem] bg-blush p-6">
          <div className="text-sm text-brand-dark">Received in {monthLabel(month).split(" ")[0]}</div>
          <div className="mt-1 text-[2.75rem] leading-tight font-bold tracking-[-0.02em] tabular-nums">{rs(Math.round(one(received).v / 100) * 100, s.currency)}</div>
          <div className="mt-4 flex justify-between gap-4 text-sm">
            <div><span className="text-brand-dark">Spent</span> <span className="font-semibold tabular-nums">{rs(one(expenses).v, s.currency)}</span></div>
            <div><span className="text-brand-dark">Profit</span> <span className="font-semibold tabular-nums">{rs(one(received).v - one(expenses).v, s.currency)}</span></div>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-2">
            <Link href="/estimates/new" className="btn btn-primary py-3.5"><Icon d={icons.plus} className="h-4 w-4" /> New estimate</Link>
            <Link href="/estimates?show=billable" className="btn border-transparent py-3.5"><Icon d={icons.receipt} className="h-4 w-4" /> Raise a bill</Link>
          </div>
        </section>

        <section className="grid grid-cols-2 gap-3">
          {tiles.map((tile) => (
            <Link key={tile.href} href={tile.href} className="card block transition active:scale-[0.98]">
              <div className="flex items-center gap-2.5">
                <span className={`icon-chip h-9 w-9 ${tile.chip}`}><Icon d={tile.icon} className="h-4 w-4" /></span>
                <span className="text-sm font-medium whitespace-nowrap">{tile.title}</span>
              </div>
              <div className={`mt-4 text-xl font-bold tracking-tight tabular-nums sm:text-2xl ${tile.sum.v > 0 ? tile.amount : ""}`}>{rs(Math.round(tile.sum.v / 100) * 100, s.currency)}</div>
              <div className="mt-0.5 text-xs text-muted">{tile.sum.n} {tile.unit}</div>
            </Link>
          ))}
        </section>
      </div>

      <section>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="h2">Recent</h2>
          <Link href="/estimates" className="text-sm font-medium text-muted">See all</Link>
        </div>
        {recent.length === 0 ? (
          <p className="card text-muted">Your estimates, bills and expenses will show here.</p>
        ) : (
          <div className="space-y-2">
            {recent.map((item) => {
              const style = look[item.kind];
              const href = item.kind === "bill" ? `/bills/${item.id}` : item.kind === "estimate" ? `/estimates/${item.id}` : "/expenses";
              const what = item.kind === "bill" ? `Bill ${s.bill_prefix}${item.seq}` : item.kind === "estimate" ? `Est. ${s.quote_prefix}${item.seq}` : item.place === "purchase" ? "Purchase" : "Expense";
              return (
                <Link key={`${item.kind}-${item.id}`} href={href} className="flex items-center gap-3 rounded-[1.5rem] bg-white p-3 pr-4 transition active:scale-[0.99]">
                  <span className={`icon-chip ${style.chip}`}><Icon d={style.icon} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{item.kind === "expense" ? item.name : customerLabel(item)}</span>
                    <span className="block truncate text-sm text-muted">{what} · {showDate(item.date)}</span>
                  </span>
                  <span className={`shrink-0 font-semibold tabular-nums ${style.amount}`}>{style.sign}{rs(item.amount, s.currency)}</span>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
