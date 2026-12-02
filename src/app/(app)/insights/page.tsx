import Link from "next/link";
import { Icon, icons } from "@/components/icons";
import { requireUser } from "@/lib/auth";
import { monthLabel, showDate, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { whatsappLink } from "@/lib/estimates";
import { loadInsights, slipChecks, tipsOn } from "@/lib/insights";
import { fmtQty, rs } from "@/lib/money";
import { customerLabel, getSettings } from "@/lib/settings";
import { ago, RULES } from "@/lib/tips";

/** Call and WhatsApp, one tap each. With no phone number on file, WhatsApp opens for him to pick the chat. */
function Reach({ phone, message, name }: { phone: string; message: string; name: string }) {
  return (
    <span className="flex shrink-0 gap-1.5">
      {phone && (
        <a href={`tel:${phone}`} className="icon-chip" aria-label={`Call ${name}`}>
          <Icon d={icons.phone} />
        </a>
      )}
      <a href={whatsappLink(phone, message)} target="_blank" rel="noreferrer" className="icon-chip bg-good-soft text-good" aria-label={`Message ${name} on WhatsApp`}>
        <Icon d={icons.chat} />
      </a>
    </span>
  );
}

function Section({ title, hint, children }: { title: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="card">
      <h2 className="h2">{title}</h2>
      {hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}
      <div className="mt-2">{children}</div>
    </section>
  );
}

export default async function InsightsPage() {
  await requireUser();
  const s = await getSettings();
  if (!(await tipsOn())) {
    return (
      <div className="space-y-5">
        <h1 className="h1">Insights</h1>
        <p className="card text-muted">
          Insights are switched off on this device. <Link href="/settings" className="link">Turn them on in Settings</Link>
        </p>
      </div>
    );
  }
  const now = today(s.timezone);
  const data = await loadInsights(db(), now);
  const money = (minor: number) => rs(minor, s.currency);
  const number = (seq: number) => `${s.quote_prefix}${seq}`;
  const { month, owingTotals, waitingTotals, slips } = data;
  const monthName = monthLabel(now.slice(0, 7)).split(" ")[0];
  const profit = month.rec - month.spent;
  const change = month.rec_before > 0 ? Math.round(((month.rec - month.rec_before) / month.rec_before) * 100) : null;

  // The month so far, said the way he would say it
  const story = [
    month.rec > 0
      ? `You received ${money(month.rec)}${
          change === null || change === 0 ? "" : `, ${Math.abs(change)}% ${change > 0 ? "more" : "less"} than by this day last month`
        }.`
      : month.rec_before > 0
        ? `No money received yet. By this day last month you had ${money(month.rec_before)}.`
        : "No money received yet.",
    month.spent > 0
      ? `You spent ${money(month.spent)}${data.topSpend ? `, most of it on ${data.topSpend.k} (${money(data.topSpend.v)})` : ""}. ${
          profit >= 0 ? `That leaves ${money(profit)}.` : `That is ${money(-profit)} more than came in.`
        }`
      : "Nothing spent yet.",
    owingTotals.n > 0 && `${money(owingTotals.v)} is still to collect on ${owingTotals.n} agreed job${owingTotals.n === 1 ? "" : "s"}.`,
    waitingTotals.n > 0 && `${waitingTotals.n} estimate${waitingTotals.n === 1 ? "" : "s"} worth ${money(waitingTotals.v)} ${waitingTotals.n === 1 ? "is" : "are"} waiting for a yes.`,
  ].filter(Boolean);

  // Entries that look like a slip of the finger, each with the place to fix it
  const checks = slipChecks(slips, s);

  // Jobs with expenses recorded: the ones that left the least come first
  const jobs = data.jobs.map((job) => ({ ...job, left: job.total - job.cost, share: Math.round(((job.total - job.cost) / job.total) * 100) })).sort((a, b) => a.share - b.share);
  const jobsTotal = jobs.reduce((sum, job) => sum + job.total, 0);
  const jobsLeft = jobs.reduce((sum, job) => sum + job.left, 0);
  const quiet = data.owing.length === 0 && data.waiting.length === 0 && data.lowStock.length === 0 && checks.length === 0 && waitingTotals.old === 0;

  return (
    <div className="space-y-4">
      <h1 className="h1">Insights</h1>

      <section className="rounded-[1.75rem] bg-ink p-5 text-white">
        <div className="text-sm text-[#a4a4a5]">{monthName} so far</div>
        <div className="mt-2 space-y-1.5">
          {story.map((line, i) => (
            <p key={i} className={i === 0 ? "text-lg font-semibold" : "text-[#d1d1d6]"}>{line}</p>
          ))}
        </div>
      </section>

      {quiet && <p className="card text-muted">Nothing needs you today. Payments to chase, estimates to follow up and stock running low will show here.</p>}

      {data.owing.length > 0 && (
        <Section
          title="Call for payment"
          hint={owingTotals.due > 0 ? `${owingTotals.due} with no payment for ${RULES.payDays} days or more. Longest wait first.` : "Longest wait first."}
        >
          {data.owing.map((o) => {
            const due = o.days >= RULES.payDays;
            const balance = o.total - o.billed;
            return (
              <div key={o.id} className="flex items-center justify-between gap-3 border-b border-line py-3 last:border-0">
                <Link href={`/estimates/${o.id}`} className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{customerLabel(o)}</div>
                  <div className="text-sm tabular-nums"><span className="font-semibold text-wait">{money(balance)}</span> <span className="text-muted">of {money(o.total)}</span></div>
                  <div className={`text-sm ${due ? "font-medium text-wait" : "text-muted"}`}>
                    {o.bills > 0 ? `Last payment ${ago(o.days)}` : `Nothing received yet · estimate from ${ago(o.days)}`}
                  </div>
                </Link>
                <Reach phone={o.phone} name={o.name} message={`Hello ${o.name}, this is ${s.shop_name}. A balance of ${money(balance)} is pending on estimate ${number(o.seq)}. Thank you.`} />
              </div>
            );
          })}
          {owingTotals.n > data.owing.length && (
            <Link href="/estimates?show=collect" className="link mt-3 inline-block text-sm">See all {owingTotals.n}</Link>
          )}
        </Section>
      )}

      {(data.waiting.length > 0 || waitingTotals.old > 0) && (
        <Section title="Follow up" hint={data.waiting.length > 0 ? `Estimates given ${RULES.followDays} days or more ago with no answer yet.` : undefined}>
          {data.waiting.map((w) => (
            <div key={w.id} className="flex items-center justify-between gap-3 border-b border-line py-3 last:border-0">
              <Link href={`/estimates/${w.id}`} className="min-w-0 flex-1">
                <div className="truncate font-semibold">{customerLabel(w)}</div>
                <div className="text-sm text-muted tabular-nums">{money(w.total)} · given {ago(w.days)}</div>
              </Link>
              <Reach phone={w.phone} name={w.name} message={`Hello ${w.name}, this is ${s.shop_name}. We gave you estimate ${number(w.seq)} for ${money(w.total)} on ${showDate(w.est_date)}. Shall we go ahead? Thank you.`} />
            </div>
          ))}
          {waitingTotals.old > 0 && (
            <p className="pt-3 text-sm text-muted">
              {waitingTotals.old} older estimate{waitingTotals.old === 1 ? " has" : "s have"} waited more than {RULES.followMaxDays} days.{" "}
              <Link href="/estimates?show=waiting" className="link">Cancel the ones that will not happen</Link>
            </p>
          )}
        </Section>
      )}

      {data.lowStock.length > 0 && (
        <Section title="Stock running low" hint={`Less is left than you used in the last ${RULES.stockDays} days.`}>
          {data.lowStock.map((item) => (
            <Link key={item.id} href={`/stock/${item.id}`} className="flex items-center justify-between gap-3 border-b border-line py-3 last:border-0">
              <div className="min-w-0">
                <div className="truncate font-semibold">{item.name}</div>
                <div className="text-sm text-muted tabular-nums">
                  {item.on_hand < 0 ? "More was used than the app knew about. Check the shelf." : `You used ${fmtQty(item.used)} ${item.unit} in the last ${RULES.stockDays} days`}
                </div>
              </div>
              <div className="shrink-0 font-semibold text-wait tabular-nums">{fmtQty(item.on_hand)} {item.unit} left</div>
            </Link>
          ))}
        </Section>
      )}

      {checks.length > 0 && (
        <Section title="Worth a second look" hint="These may be right. They are only unusual, so check them once.">
          {checks.map((check) => (
            <Link key={check.key} href={check.href} className="flex items-center justify-between gap-3 border-b border-line py-3 text-sm last:border-0">
              <span>{check.text}</span>
              <Icon d={icons.chevron} className="h-4 w-4 text-muted" />
            </Link>
          ))}
        </Section>
      )}

      {jobs.length > 0 && (
        <Section
          title="What your jobs left you"
          hint={`On ${jobs.length} job${jobs.length === 1 ? "" : "s"} with expenses recorded, you kept ${money(jobsLeft)} of ${money(jobsTotal)} (${Math.round((jobsLeft / jobsTotal) * 100)}%). Lowest first.`}
        >
          {jobs.slice(0, 6).map((job) => (
            <Link key={job.id} href={`/estimates/${job.id}`} className="block border-b border-line py-3 last:border-0">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate font-semibold">{customerLabel(job)}</span>
                <span className={`shrink-0 font-semibold tabular-nums ${job.left < 0 ? "text-brand-dark" : "text-good"}`}>{money(job.left)} <span className="text-sm font-medium">{job.share}%</span></span>
              </div>
              <div className="mt-0.5 text-sm text-muted tabular-nums">Estimate {money(job.total)} · expenses {money(job.cost)}</div>
              <div className="meter mt-2"><span style={{ width: `${Math.min(Math.max(job.share, 0), 100)}%` }} /></div>
            </Link>
          ))}
        </Section>
      )}
    </div>
  );
}
