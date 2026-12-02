import { getCloudflareContext } from "@opennextjs/cloudflare";
import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { Notifications } from "@/components/notifications";
import { runAlerts } from "@/lib/alerts";
import { requireUser } from "@/lib/auth";
import { NOTIFY_KINDS } from "@/lib/notify-kinds";
import { getSettings } from "@/lib/settings";

const LABEL = Object.fromEntries(NOTIFY_KINDS.map(([kind, label]) => [kind, label]));

/** Everything that needs the owner's attention right now, plus the switches for notifications on this phone. */
export default async function NotificationsPage() {
  await requireUser();
  const env = getCloudflareContext().env as unknown as Parameters<typeof runAlerts>[0] & { VAPID_PUBLIC_KEY?: string };
  const [s, { messages }] = await Promise.all([getSettings(), runAlerts(env, { inbox: true })]);
  return (
    <div className="space-y-6">
      <div>
        <BackLink href="/more">More</BackLink>
        <h1 className="h1 mt-1">Notifications</h1>
      </div>

      <section className="space-y-3">
        <h2 className="h2">Needs attention now</h2>
        {messages.length === 0 ? (
          <p className="card text-sm text-muted">Nothing needs you right now.</p>
        ) : (
          <ul className="card divide-y divide-line py-1">
            {messages.map((m, i) => (
              <li key={i}>
                <Link href={m.url} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold tracking-wide text-brand uppercase">{LABEL[m.kind] ?? m.kind}</div>
                    <div className="font-semibold">{m.title}</div>
                    <div className="text-sm text-muted">{m.body}</div>
                  </div>
                  <span className="text-xl text-muted" aria-hidden>›</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Notifications publicKey={env.VAPID_PUBLIC_KEY ?? ""} off={s.notify_off.split("|").filter(Boolean)} />
    </div>
  );
}
