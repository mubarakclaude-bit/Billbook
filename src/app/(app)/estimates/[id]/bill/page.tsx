import { BackLink } from "@/components/back-link";
import { notFound, redirect } from "next/navigation";
import { BillForm } from "@/components/bill-form";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/dates";
import { first } from "@/lib/db";
import { getCustomerOf, getEstimate } from "@/lib/estimates";
import { customerLabel, getSettings } from "@/lib/settings";

export default async function RaiseBillPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const s = await getSettings();
  const id = Number((await params).id);
  const [estimate, customer, billed] = await Promise.all([
    getEstimate(id),
    getCustomerOf(id),
    first<{ v: number }>("SELECT COALESCE(SUM(amount), 0) AS v FROM bills WHERE estimate_id = ? AND status = 'active'", id),
  ]);
  if (!estimate) notFound();
  const balance = estimate.total - (billed?.v ?? 0);
  if (estimate.status === "cancelled" || balance <= 0) redirect(`/estimates/${id}`);

  return (
    <div className="space-y-4">
      <div className="mx-auto max-w-md">
        <BackLink href={`/estimates/${id}`} className="hidden md:inline-flex">Back</BackLink>
        <h1 className="text-2xl font-bold tracking-[-0.02em]">Raise a bill</h1>
        <p className="text-sm text-muted">Estimate {s.quote_prefix}{estimate.seq}</p>
      </div>
      <BillForm
        estimateId={id}
        customer={customer ? customerLabel(customer) : "Customer"}
        total={estimate.total}
        balance={balance}
        currency={s.currency}
        today={today(s.timezone)}
      />
    </div>
  );
}
