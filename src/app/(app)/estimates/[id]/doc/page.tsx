import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { EstimateSheet } from "@/components/estimate-sheet";
import { PrintButton } from "@/components/forms";
import { ShareSheet } from "@/components/share-pdf";
import { requireUser } from "@/lib/auth";
import { getCustomerOf, getEstimate, getLines } from "@/lib/estimates";
import { qtyOn } from "@/lib/features";
import { getSettings } from "@/lib/settings";

export default async function EstimateDocPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const [s, showQty] = await Promise.all([getSettings(), qtyOn()]);
  const id = Number((await params).id);
  const [estimate, customer, lines] = await Promise.all([getEstimate(id), getCustomerOf(id), getLines(id)]);
  if (!estimate) notFound();
  const number = `${s.quote_prefix}${estimate.seq}`;
  // The same two buttons as a bill (owner's choice, 2026-10-20): the estimate goes on WhatsApp as a picture
  return (
    <div className="space-y-6">
      <div className="space-y-3 print:hidden">
        <BackLink href={`/estimates/${estimate.id}`}>Back</BackLink>
        <div className="flex flex-wrap items-center gap-2">
          <ShareSheet sheetId="sheet" filename={`CurtainDesk estimate ${number}.jpg`} format="jpeg" label="Send on WhatsApp" />
          <PrintButton />
        </div>
      </div>
      <EstimateSheet s={s} estimate={estimate} customer={customer} lines={lines} showQty={showQty} />
    </div>
  );
}
