import { Photo } from "@/components/photo";
import { SheetFooter, SheetHeader } from "@/components/sheet";
import { showDate } from "@/lib/dates";
import type { Customer, Estimate, EstimateLine } from "@/lib/estimates";
import { fmt, fmtQty } from "@/lib/money";
import { customerLabel, type Settings } from "@/lib/settings";
import { rupeesInWords } from "@/lib/words";

/** The estimate as the customer receives it: the page that is printed or saved as a PDF. */
export function EstimateSheet({
  s,
  estimate,
  customer,
  lines,
  showQty = true,
}: {
  s: Settings;
  estimate: Estimate;
  customer: Customer | null;
  lines: EstimateLine[];
  /** False when the shop prefers not to print quantity and price under each item (a switch in More) */
  showQty?: boolean;
}) {
  const money = (minor: number) => fmt(minor, s.currency);
  const hasExtras = estimate.discount > 0 || estimate.tax_amount > 0;
  return (
    <article id="sheet" className="card @container p-0">
      <div className="space-y-8 p-5 @xl:p-10 print:p-0">
      <SheetHeader s={s} title="Estimate" number={`${s.quote_prefix}${estimate.seq}`} date={showDate(estimate.est_date)} />
      <section>
        <div className="label">Estimate for</div>
        <div className="text-lg font-bold">{customer && customerLabel(customer)}</div>
        {customer?.phone && <div className="text-sm text-muted">{customer.phone}</div>}
      </section>

      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-y border-ink text-xs tracking-wide uppercase">
            <th className="w-8 py-2.5 pr-2 font-semibold">#</th>
            <th className="py-2.5 pr-2 font-semibold">Item</th>
            {showQty && <th className="num hidden py-2.5 pl-2 font-semibold @xl:table-cell">Quantity</th>}
            {showQty && <th className="num hidden py-2.5 pl-4 font-semibold @xl:table-cell">Price</th>}
            <th className="num py-2.5 pl-4 font-semibold">Amount</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line, i) => (
            <tr key={i} className="border-b border-line align-top">
              <td className="py-2.5 pr-2 text-muted">{i + 1}</td>
              <td className="py-2.5 pr-2">
                <div className="font-semibold">{line.description}</div>
                {line.note && <div className="text-xs text-muted">{line.note}</div>}
                {/* The photo comes straight after the product name, always in the same 4:3 frame */}
                {line.photo_src && <Photo src={line.photo_src} alt={line.description} eager className="mt-2 w-40 @xl:w-52" />}
                {/* On a phone the quantity and price sit under the name so the amount always fits */}
                {showQty && (
                  <div className="mt-1 text-muted tabular-nums @xl:hidden">
                    {fmtQty(line.qty)} {line.unit} × {money(line.rate)}
                  </div>
                )}
              </td>
              {showQty && <td className="num hidden py-2.5 pl-2 @xl:table-cell">{fmtQty(line.qty)} {line.unit}</td>}
              {showQty && <td className="num hidden py-2.5 pl-4 @xl:table-cell">{money(line.rate)}</td>}
              <td className="num py-2.5 pl-4 font-semibold">{money(line.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex flex-col gap-6 @xl:flex-row @xl:items-start @xl:justify-between">
        <div className="max-w-xs text-sm">
          {s.currency.includes("₹") && (
            <>
              <div className="label">Amount in words</div>
              <div>{rupeesInWords(estimate.total)}</div>
            </>
          )}
        </div>
        <div className="w-full space-y-1.5 text-sm @xl:max-w-xs">
          {hasExtras && <div className="flex justify-between"><span>Sub total</span><span className="num">{money(estimate.subtotal)}</span></div>}
          {estimate.discount > 0 && <div className="flex justify-between"><span>Discount</span><span className="num">− {money(estimate.discount)}</span></div>}
          {estimate.tax_amount > 0 && (
            <div className="flex justify-between"><span>{estimate.tax_name} {estimate.tax_rate}%</span><span className="num">{money(estimate.tax_amount)}</span></div>
          )}
          <div className="flex items-baseline justify-between border-t border-ink pt-2 text-lg font-bold">
            <span>Total</span><span className="num">{money(estimate.total)}</span>
          </div>
        </div>
      </div>

      <SheetFooter s={s}>{estimate.notes && <p className="text-ink">{estimate.notes}</p>}</SheetFooter>
      </div>
    </article>
  );
}
