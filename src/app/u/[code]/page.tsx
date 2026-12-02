import Image from "next/image";
import { redirect } from "next/navigation";
import { ActionForm, Submit } from "@/components/forms";
import { calcLoginAction } from "@/lib/actions";
import { getUser } from "@/lib/auth";
import { first } from "@/lib/db";

// Reads the database on every visit, so it must never be built ahead of time
export const dynamic = "force-dynamic";

/** A calculator user's own sign-in page. The owner sends this link; it opens only the calculator and Window Studio. */
export default async function CalculatorSignIn({ params }: { params: Promise<{ code: string }> }) {
  if (await getUser()) redirect("/calculator");
  const { code } = await params;
  const known = /^[0-9a-f]{24}$/.test(code) && (await first("SELECT 1 FROM users WHERE link_code = ? AND role = 'calc' AND active = 1", code));
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center px-6 py-10">
      <Image src="/logo.png" alt="Bill Book" width={1120} height={252} priority className="mx-auto mb-10 h-11 w-auto" />
      <h1 className="h1 mb-2 text-center">Curtain calculator</h1>
      {known ? (
        <>
          <p className="mb-6 text-center text-muted">Sign in with the user name and password the shop gave you.</p>
          <ActionForm action={calcLoginAction} className="space-y-3">
            <input type="hidden" name="code" value={code} />
            <input className="input" name="user" placeholder="User name" aria-label="User name" autoComplete="username" autoCapitalize="none" required autoFocus />
            <input className="input" name="password" type="password" placeholder="Password" aria-label="Password" autoComplete="current-password" required />
            <Submit className="btn btn-primary w-full py-3.5 text-base">Sign in</Submit>
          </ActionForm>
        </>
      ) : (
        <p className="text-center text-muted">This link is no longer in use. Ask the shop for a new one.</p>
      )}
    </main>
  );
}
