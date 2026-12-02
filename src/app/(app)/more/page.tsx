import { getCloudflareContext } from "@opennextjs/cloudflare";
import Link from "next/link";
import { Notifications } from "@/components/notifications";
import { logoutAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

const links = [
  ["/customers", "Customers", "Everyone you have given an estimate to"],
  ["/items", "Products", "Curtain types, cloths and their prices"],
  ["/expenses/new", "Add expense", "Rent, wages, transport and other costs"],
  ["/calculator", "Curtain calculator", "Beta: window sizes to feet, sq.ft and cloth"],
  ["/studio", "Window Studio", "Beta: the calculator in 3D, slide to size each window"],
  ["/settings/calculator-users", "Calculator users", "Let someone use only the calculator and Window Studio"],
  ["/settings", "Settings", "Shop details, numbering, login"],
] as const;

export default async function MorePage() {
  const [user, s] = await Promise.all([requireUser(), getSettings()]);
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
      <Notifications publicKey={(getCloudflareContext().env as { VAPID_PUBLIC_KEY?: string }).VAPID_PUBLIC_KEY ?? ""} off={s.notify_off.split("|").filter(Boolean)} />
      <form action={logoutAction}>
        <button className="btn btn-quiet w-full">Log out</button>
      </form>
      <p className="text-center text-sm text-muted">Logged in as {user.email}</p>
    </div>
  );
}
