import { BackLink } from "@/components/back-link";
import { ActionForm, Submit } from "@/components/forms";
import { addOldBalanceAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/dates";
import { getSettings } from "@/lib/settings";

export default async function OldBalancePage() {
  await requireUser();
  const s = await getSettings();
  return (
    <div className="space-y-6">
      <div>
        <BackLink href="/estimates">Estimates</BackLink>
        <h1 className="h1 mt-1">Balance from before</h1>
        <p className="mt-1 text-muted">
          For a customer who still owes money on a job done before you started using this app. Type only what is still to collect. You can then raise bills against it as the money comes in.
        </p>
      </div>
      <ActionForm action={addOldBalanceAction} className="card grid grid-cols-2 gap-3">
        <label className="col-span-2"><span className="label">Customer name</span><input className="input" name="name" required autoFocus /></label>
        <label><span className="label">Place</span><input className="input" name="place" /></label>
        <label><span className="label">Phone (optional)</span><input className="input" name="phone" inputMode="tel" /></label>
        <label className="col-span-2"><span className="label">Still to collect ({s.currency})</span><input className="input text-xl font-semibold" name="amount" inputMode="decimal" placeholder="0" required /></label>
        <label><span className="label">Old estimate no. (optional)</span><input className="input" name="old_number" inputMode="numeric" placeholder={`Below ${s.quote_start}`} /></label>
        <label><span className="label">Date of the job</span><input className="input" name="date" type="date" defaultValue={today(s.timezone)} max={today(s.timezone)} required /></label>
        <label className="col-span-2"><span className="label">What it was for (optional)</span><input className="input" name="description" placeholder="Balance from earlier work" /></label>
        <Submit className="btn btn-primary col-span-2 py-3.5">Add this balance</Submit>
      </ActionForm>
    </div>
  );
}
