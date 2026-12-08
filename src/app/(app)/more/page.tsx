import Link from "next/link";
import { logoutAction, setPhotosAction, setQtyAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { runAlerts } from "@/lib/alerts";
import { qtyOn } from "@/lib/features";
import { photosOn } from "@/lib/photos";
import { PushToggle } from "@/components/notifications";

const links = [
  ["/customers", "Customers", "Everyone you have given an estimate to"],
  ["/items", "Products", "Curtain types, cloths and their prices"],
  ["/expenses/new", "Add expense", "Rent, wages, transport and other costs"],
  ["/calculator", "Curtain calculator", "Beta: window sizes to feet, sq.ft and cloth"],
  ["/settings/calculator-users", "Calculator users", "Let someone use only the curtain calculator"],
  ["/settings", "Settings", "Shop details, numbering, login"],
] as const;

/** A switch kept per device; the form flips it and the page comes back showing the new state. */
function Switch({ action, on, title, onText, offText }: { action: (form: FormData) => Promise<void>; on: boolean; title: string; onText: string; offText: string }) {
  return (
    <form action={action}>
      <input type="hidden" name="on" value={on ? "" : "1"} />
      <button className="card flex w-full cursor-pointer items-center justify-between gap-3 text-left" role="switch" aria-checked={on}>
        <span>
          <span className="block font-semibold">{title}</span>
          <span className="block text-sm text-muted">{on ? onText : offText}</span>
        </span>
        <span className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${on ? "bg-brand" : "bg-[#c7c7cc]"}`} aria-hidden>
          <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-7" : "left-1"}`} />
        </span>
      </button>
    </form>
  );
}

export default async function MorePage() {
  const user = await requireUser();
  const [photos, qty] = await Promise.all([photosOn(), qtyOn()]);
  const env = getCloudflareContext().env as unknown as Parameters<typeof runAlerts>[0];
  const { messages } = await runAlerts(env, { inbox: true });
  return (
    <div className="space-y-6">
      {/* The tab bar already says where he is; the Insights button sits in the top bar instead */}
      <h1 className="sr-only">More</h1>
      <div>
        {links.map(([href, title, hint]) => (
          <Link key={href} href={href} className="row -mx-2 rounded-xl px-2">
            <div>
              <div className="font-semibold">{title}</div>
              <div className="text-sm text-muted">{hint}</div>
            </div>
            <span className="text-xl text-muted">›</span>
          </Link>
        ))}
      </div>
      <section className="space-y-2">
        <h2 className="h2">Notifications</h2>
        <PushToggle publicKey={(getCloudflareContext().env as { VAPID_PUBLIC_KEY?: string }).VAPID_PUBLIC_KEY ?? ""} />
        <Link href="/notifications" className="card flex items-center justify-between gap-3">
          <div>
            <div className="font-semibold">What needs attention</div>
            <div className="text-sm text-muted">{messages.length > 0 ? `${messages.length} thing${messages.length === 1 ? "" : "s"} need attention` : "Nothing needs you right now"} · choose what to be told</div>
          </div>
          <span className="flex items-center gap-2">
            {messages.length > 0 && <span className="min-w-7 rounded-full bg-brand px-2 py-0.5 text-center text-sm font-bold text-white">{messages.length}</span>}
            <span className="text-xl text-muted">›</span>
          </span>
        </Link>
      </section>
      <section className="space-y-2">
        <h2 className="h2">Features</h2>
        <Switch action={setPhotosAction} on={photos} title="Product photos" onText="On: add photos to estimate items and products" offText="Off: photos are hidden everywhere" />
        <Switch action={setQtyAction} on={qty} title="Quantity on estimates" onText="On: each item shows its quantity and price, for example 56.5 Rft × ₹740" offText="Off: estimates show only the item and its amount" />
      </section>
      <form action={logoutAction}>
        <button className="btn btn-quiet w-full">Log out</button>
      </form>
      <p className="text-center text-sm text-muted">Logged in as {user.email}</p>
    </div>
  );
}
