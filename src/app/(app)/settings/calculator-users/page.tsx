import { headers } from "next/headers";
import { BackLink } from "@/components/back-link";
import { CopyLink } from "@/components/copy-link";
import { ActionForm, Submit } from "@/components/forms";
import { addCalcUserAction, calcUserLinkAction, calcUserPasswordAction, removeCalcUserAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { all } from "@/lib/db";

type CalcUser = { id: number; name: string; email: string; link_code: string; saved: number; last_saved: string | null };

/** The owner lets people use only the curtain calculator and Window Studio, each with their own link. */
export default async function CalculatorUsersPage() {
  await requireUser();
  const host = (await headers()).get("host") ?? "";
  const origin = `${host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https"}://${host}`;
  const users = await all<CalcUser>(
    `SELECT u.id, u.name, u.email, u.link_code,
       (SELECT COUNT(*) FROM calculations c WHERE c.user_id = u.id) AS saved,
       (SELECT MAX(c.updated_at) FROM calculations c WHERE c.user_id = u.id) AS last_saved
     FROM users u WHERE u.role = 'calc' AND u.active = 1 ORDER BY u.name COLLATE NOCASE`,
  );

  return (
    <div className="space-y-6">
      <header>
        <BackLink href="/more">More</BackLink>
        <h1 className="h1 mt-1">Calculator users</h1>
        <p className="mt-1 text-muted">
          People who can use only the curtain calculator and Window Studio. They cannot see bills, money, customers or anything else. What they save shows in your Saved calculations with their name.
        </p>
      </header>

      <section className="card space-y-3">
        <h2 className="h2">Add a user</h2>
        <ActionForm action={addCalcUserAction} className="space-y-3">
          <input className="input" name="name" placeholder="User name, e.g. Rahul" aria-label="User name" autoComplete="off" autoCapitalize="words" required />
          <input className="input" name="password" placeholder="Password (at least 6)" aria-label="Password" autoComplete="new-password" required />
          <Submit className="btn btn-primary w-full py-3.5 text-base">Add user</Submit>
        </ActionForm>
        <p className="text-sm text-muted">After adding, send them their link with the user name and password.</p>
      </section>

      <section className="space-y-3">
        {users.length === 0 && <p className="py-6 text-center text-muted">No calculator users yet.</p>}
        {users.map((u) => {
          const link = `${origin}/u/${u.link_code}`;
          return (
            <div key={u.id} className="card space-y-3">
              <div className="flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-lg font-bold">{u.name}</div>
                  <div className="text-sm text-muted">Signs in as “{u.email}” · {u.saved} saved</div>
                </div>
              </div>
              <CopyLink link={link} name={u.name} />
              <details>
                <summary className="link cursor-pointer text-sm">Change password, new link or remove</summary>
                <div className="mt-3 space-y-4">
                  <ActionForm action={calcUserPasswordAction} className="flex gap-2">
                    <input type="hidden" name="id" value={u.id} />
                    <input className="input min-w-0 flex-1" name="password" placeholder="New password" aria-label={`New password for ${u.name}`} autoComplete="new-password" required />
                    <Submit className="btn shrink-0">Change</Submit>
                  </ActionForm>
                  <div className="flex flex-wrap gap-x-6 gap-y-2">
                    <form action={calcUserLinkAction}>
                      <input type="hidden" name="id" value={u.id} />
                      <Submit className="link text-sm" confirm={`Make a new link for ${u.name}? The old link stops working and they are signed out.`}>Make a new link</Submit>
                    </form>
                    <form action={removeCalcUserAction}>
                      <input type="hidden" name="id" value={u.id} />
                      <Submit className="link text-sm text-brand-dark" confirm={`Remove ${u.name}? They are signed out at once. What they saved stays.`}>Remove user</Submit>
                    </form>
                  </div>
                </div>
              </details>
            </div>
          );
        })}
      </section>
    </div>
  );
}
