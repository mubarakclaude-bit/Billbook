import { notFound, redirect } from "next/navigation";
import { EstimateEditor } from "@/components/estimate-editor";
import { requireUser } from "@/lib/auth";
import { editorLists, getCustomer, getEstimate, getLines } from "@/lib/estimates";
import { getSettings } from "@/lib/settings";

export default async function EditEstimatePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const s = await getSettings();
  const estimate = await getEstimate(Number((await params).id));
  if (!estimate) notFound();
  if (estimate.status === "cancelled") redirect(`/estimates/${estimate.id}`);
  const customer = await getCustomer(estimate.customer_id);
  return (
    <div className="space-y-6">
      <h1 className="h1">Edit estimate {s.quote_prefix}{estimate.seq}</h1>
      <EstimateEditor
        {...(await editorLists())}
        shop={{ currency: s.currency, taxName: s.tax_name }}
        initial={{
          id: estimate.id,
          customer: customer ?? { id: null, name: "", place: "", phone: "" },
          date: estimate.est_date,
          lines: await getLines(estimate.id),
          discount: estimate.discount,
          taxRate: estimate.tax_rate,
          notes: estimate.notes,
        }}
      />
    </div>
  );
}
