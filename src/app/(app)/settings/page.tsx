import { ActionForm, Submit } from "@/components/forms";
import { changePasswordAction, saveSettingsAction, setTipsAction } from "@/lib/actions";
import { loginPin, requireUser } from "@/lib/auth";
import { tipsOn } from "@/lib/insights";
import { toMajor } from "@/lib/money";
import { getSettings } from "@/lib/settings";

export default async function SettingsPage() {
  const user = await requireUser();
  const s = await getSettings();
  const tips = await tipsOn();
  const field = (name: keyof typeof s, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label>
      <span className="label">{label}</span>
      <input className="input" name={name} defaultValue={String(s[name])} {...props} />
    </label>
  );
  return (
    <div className="space-y-8">
      <h1 className="h1">Settings</h1>
      <ActionForm action={saveSettingsAction} className="space-y-8">
        <section className="grid gap-3 sm:grid-cols-2">
          <h2 className="h2 sm:col-span-2">Shop</h2>
          {field("shop_name", "Shop name", { required: true })}
          {field("phone", "Phone")}
          <div className="sm:col-span-2">{field("address", "Address (optional)")}</div>
          <label className="sm:col-span-2">
            <span className="label">Terms printed at the bottom</span>
            <textarea className="input" name="terms" rows={2} defaultValue={s.terms} />
          </label>
        </section>
        <section className="grid grid-cols-2 gap-3">
          <h2 className="h2 col-span-2">Numbering</h2>
          {field("quote_start", "Estimates start from", { inputMode: "numeric" })}
          {field("bill_start", "Bills start from", { inputMode: "numeric" })}
          {field("quote_prefix", "Estimate prefix (optional)", { placeholder: "e.g. EST-" })}
          {field("bill_prefix", "Bill prefix (optional)", { placeholder: "e.g. INV-" })}
        </section>
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <h2 className="h2 col-span-2 sm:col-span-4">Tax <span className="text-sm font-normal text-muted">Leave the rate at 0 if you don&apos;t charge tax</span></h2>
          {field("tax_rate", "Rate %", { inputMode: "decimal" })}
          {field("tax_name", "Tax name")}
          {field("tax_id", "Tax number")}
          {field("currency", "Currency")}
        </section>
        <section className="grid gap-3">
          <h2 className="h2">Cloth prices <span className="text-sm font-normal text-muted">A cloth sells for what you pay plus this much per metre</span></h2>
          <label>
            <span className="label">Added to each cloth ({s.currency} per metre)</span>
            <input className="input" name="cloth_margin" inputMode="decimal" defaultValue={toMajor(s.cloth_margin).replace(/\.00$/, "")} required />
          </label>
        </section>
        <Submit>Save settings</Submit>
      </ActionForm>

      <section className="space-y-3 border-t border-line pt-8">
        <h2 className="h2">Your data</h2>
        <p className="text-sm text-muted">Download a copy to keep somewhere safe, or open the lists in Excel.</p>
        <div className="flex flex-wrap gap-2">
          <a className="btn btn-primary" href="/export?what=backup">Download a full backup</a>
          <a className="btn btn-quiet" href="/export?what=estimates">Estimates for Excel</a>
          <a className="btn btn-quiet" href="/export?what=bills">Bills for Excel</a>
          <a className="btn btn-quiet" href="/export?what=expenses">Expenses for Excel</a>
        </div>
      </section>

      <section className="space-y-3 border-t border-line pt-8">
        <h2 className="h2">Insights and warnings <span className="text-sm font-normal text-muted">{tips ? "On" : "Off"} on this device</span></h2>
        <p className="text-sm text-muted">Reminders of who to call and what is running low, and a question before an unusual price or the same bill twice. They only read your records and never change them.</p>
        <form action={setTipsAction}>
          <input type="hidden" name="on" value={tips ? "" : "1"} />
          <Submit className="btn btn-quiet">{tips ? "Turn off" : "Turn on"}</Submit>
        </form>
      </section>

      {loginPin() ? (
        <p className="border-t border-line pt-8 text-sm text-muted">Login is by PIN. To change the PIN or switch to an email and password, ask whoever looks after the app.</p>
      ) : (
        <ActionForm action={changePasswordAction} className="grid gap-3 border-t border-line pt-8 sm:grid-cols-3">
          <h2 className="h2 sm:col-span-3">Password <span className="text-sm font-normal text-muted">{user.email}</span></h2>
          <label><span className="label">Current</span><input className="input" name="current" type="password" autoComplete="current-password" required /></label>
          <label><span className="label">New</span><input className="input" name="next" type="password" autoComplete="new-password" minLength={10} required /></label>
          <label><span className="label">New again</span><input className="input" name="confirm" type="password" autoComplete="new-password" minLength={10} required /></label>
          <div><Submit className="btn">Change password</Submit></div>
        </ActionForm>
      )}
    </div>
  );
}
