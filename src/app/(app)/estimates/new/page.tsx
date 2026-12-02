import { EstimateEditor } from "@/components/estimate-editor";
import { requireUser } from "@/lib/auth";
import { today } from "@/lib/dates";
import { editorLists, getCustomer } from "@/lib/estimates";
import { getSettings } from "@/lib/settings";

type Line = { description: string; note: string; qty: number; unit: string; rate: number };

/** Lines handed over by the curtain calculator in the page address. Anything malformed is ignored. */
function prefilledLines(raw: string | undefined): Line[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 50).flatMap((line) => {
      const { description, note, qty, unit, rate } = (line ?? {}) as Record<string, unknown>;
      if (typeof description !== "string" || !(Number(qty) > 0) || !(Number(rate) >= 0)) return [];
      return [{ description: description.slice(0, 300), note: String(note ?? "").slice(0, 100), qty: Number(qty), unit: String(unit ?? "").slice(0, 10), rate: Math.round(Number(rate)) }];
    });
  } catch {
    return [];
  }
}

export default async function NewEstimatePage({ searchParams }: { searchParams: Promise<{ customer?: string; lines?: string; calc?: string; name?: string; place?: string; phone?: string }> }) {
  await requireUser();
  const s = await getSettings();
  const query = await searchParams;
  const customerId = Number(query.customer) || 0;
  const customer = customerId ? await getCustomer(customerId) : null;
  // From a saved calculation: the customer written on it, matched to an existing customer when the estimate is saved
  const fromCalc = query.name ? { id: null, name: query.name.slice(0, 100), place: (query.place ?? "").slice(0, 100), phone: (query.phone ?? "").slice(0, 50) } : null;
  return (
    <div className="space-y-6">
      <h1 className="h1">New estimate</h1>
      <EstimateEditor
        {...(await editorLists())}
        shop={{ currency: s.currency, taxName: s.tax_name }}
        initial={{
          customer: customer ?? fromCalc ?? { id: null, name: "", place: "", phone: "" },
          calcId: Number(query.calc) || undefined,
          date: today(s.timezone),
          lines: prefilledLines(query.lines),
          discount: 0,
          taxRate: s.tax_rate,
          notes: "",
        }}
      />
    </div>
  );
}
