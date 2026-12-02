import { getCloudflareContext } from "@opennextjs/cloudflare";
import Image from "next/image";
import { redirect } from "next/navigation";
import { ActionForm, Submit, TimezoneField } from "@/components/forms";
import { setupAction } from "@/lib/actions";
import { hasUser, loginPin } from "@/lib/auth";

// Reads the database on every visit, so it must never be built ahead of time
export const dynamic = "force-dynamic";

export default async function SetupPage() {
  if (loginPin() || (await hasUser())) redirect("/login");
  const needsCode = Boolean((getCloudflareContext().env as { SETUP_CODE?: string }).SETUP_CODE);
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center px-6 py-10">
      <Image src="/logo.png" alt="CurtainDesk" width={1120} height={252} priority className="mx-auto mb-10 h-11 w-auto" />
      <h1 className="h1 text-center">Create your login</h1>
      <p className="mt-2 mb-6 text-center text-muted">You only do this once.</p>
      <ActionForm action={setupAction} className="space-y-3">
        <TimezoneField />
        {needsCode && <input className="input" name="code" placeholder="Setup code" aria-label="Setup code" autoComplete="off" required />}
        <input className="input" name="email" type="email" placeholder="Email" aria-label="Email" autoComplete="username" required />
        <input className="input" name="password" type="password" placeholder="Password (10 or more characters)" aria-label="Password" autoComplete="new-password" minLength={10} required />
        <input className="input" name="confirm" type="password" placeholder="Password again" aria-label="Password again" autoComplete="new-password" minLength={10} required />
        <Submit className="btn btn-primary w-full py-3.5 text-base">Create login</Submit>
      </ActionForm>
    </main>
  );
}
