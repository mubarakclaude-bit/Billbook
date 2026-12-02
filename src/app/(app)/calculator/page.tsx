import { CalculatorLoader } from "@/components/calculator-loader";
import { requireAnyUser } from "@/lib/auth";
import { countCalculations, getCalculation } from "@/lib/calculations";
import { readRules } from "@/lib/curtain-calc";
import { editorLists } from "@/lib/estimates";
import { getSettings } from "@/lib/settings";

export default async function CalculatorPage({ searchParams }: { searchParams: Promise<{ calc?: string }> }) {
  const user = await requireAnyUser();
  const s = await getSettings();
  const calcId = Number((await searchParams).calc) || 0;
  const [{ items, customers }, saved, count] = await Promise.all([editorLists(), getCalculation(calcId, user), countCalculations(user)]);
  // A calculator user does not see the shop's customer list or make estimates
  const owner = user.role === "owner";
  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Curtain calculator <span className="badge bg-wait-soft align-middle text-wait">Beta</span></h1>
        <p className="mt-1 text-muted">{owner ? "Type each window\u2019s size. It works out the feet, sq.ft and cloth, then makes the estimate for you." : "Type each window\u2019s size. It works out the feet, sq.ft, cloth and price. Save it under the customer\u2019s name."}</p>
      </div>
      {calcId > 0 && !saved && <p className="card text-muted">That saved calculation is no longer there. You can start a new one below.</p>}
      {/* A fresh calculator for each saved calculation, so one never carries over into another */}
      <CalculatorLoader key={saved?.id ?? "draft"} items={items} customers={owner ? customers : []} currency={s.currency} saved={saved} savedCount={count} owner={owner} shopRules={readRules(s.calc_rules)} />
    </div>
  );
}
