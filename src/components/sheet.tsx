import Image from "next/image";
import Link from "next/link";
import type { Settings } from "@/lib/settings";

/** Top of a printed estimate or bill: logo and shop details on the left, title and number on the right. */
export function SheetHeader({
  s,
  title,
  number,
  date,
  long = false,
  children,
}: {
  s: Settings;
  title: string;
  number: string;
  date: string;
  /** A title too long to sit beside the logo on a phone goes under it there; on paper it stays beside it */
  long?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <header className={long ? "flex flex-col gap-4 @xl:flex-row @xl:items-start @xl:justify-between" : "flex items-start justify-between gap-4"}>
      <div>
        <Link href="/" aria-label={`${s.shop_name} home`} className="inline-block">
          <Image src="/logo.png" alt={s.shop_name} width={1120} height={252} className="h-8 w-auto @xl:h-11" />
        </Link>
        <div className="mt-3 text-sm text-muted">
          {s.address && <div className="whitespace-pre-line">{s.address}</div>}
          {s.phone && <div>Phone: {s.phone}</div>}
          {s.tax_id && <div>{s.tax_name} no: {s.tax_id}</div>}
        </div>
      </div>
      <div className={long ? "@xl:text-right" : "text-right"}>
        <div className="text-2xl leading-tight font-bold tracking-tight @xl:text-3xl">{title}</div>
        <div className="mt-1 text-sm whitespace-nowrap text-muted">No. <span className="font-semibold text-ink">{number}</span></div>
        <div className="text-sm whitespace-nowrap text-muted">Date <span className="font-semibold text-ink">{date}</span></div>
        {children && <div className="mt-2 print:hidden" data-screen-only>{children}</div>}
      </div>
    </header>
  );
}

export function SheetFooter({ s, children }: { s: Settings; children?: React.ReactNode }) {
  return (
    <footer className="keep-together flex flex-col gap-8 text-sm @xl:flex-row @xl:items-end @xl:justify-between">
      <div className="max-w-sm space-y-1 whitespace-pre-line text-muted">
        {children}
        {s.terms && <p>{s.terms}</p>}
      </div>
      <div className="text-center">
        <div className="text-muted">For {s.shop_name}</div>
        {/* The owner's signature, small, in the same 56px the empty gap took, so nothing below moves */}
        <Image src="/signature.png" alt="" width={284} height={240} className="mx-auto mt-2 h-12 w-auto" />
        <div className="border-t border-ink px-6 pt-1 font-semibold">Authorised Signatory</div>
      </div>
    </footer>
  );
}
