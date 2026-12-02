import Image from "next/image";
import { redirect } from "next/navigation";
import { ActionForm, Submit } from "@/components/forms";
import { loginAction } from "@/lib/actions";
import { getUser, hasUser, loginPin } from "@/lib/auth";

// Reads the database on every visit, so it must never be built ahead of time
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getUser()) redirect("/");
  const pin = Boolean(loginPin());
  if (!pin && !(await hasUser())) redirect("/setup");
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center px-6 py-10">
      <Image src="/logo.png" alt="CurtainDesk" width={1120} height={252} priority className="mx-auto mb-10 h-11 w-auto" />
      <h1 className="h1 mb-6 text-center">{pin ? "Enter your PIN" : "Welcome back"}</h1>
      <ActionForm action={loginAction} className="space-y-3">
        {pin ? (
          <input className="input text-center text-2xl tracking-[0.5em]" name="pin" type="password" inputMode="numeric" aria-label="PIN" autoComplete="off" required autoFocus />
        ) : (
          <>
            <input className="input" name="email" type="email" placeholder="Email" aria-label="Email" autoComplete="username" required autoFocus />
            <input className="input" name="password" type="password" placeholder="Password" aria-label="Password" autoComplete="current-password" required />
          </>
        )}
        <Submit className="btn btn-primary w-full py-3.5 text-base">Log in</Submit>
      </ActionForm>
      <p className="mt-8 text-center text-sm text-muted">Using only the curtain calculator? Open the link the shop sent you.</p>
    </main>
  );
}
