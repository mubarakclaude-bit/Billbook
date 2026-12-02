import { StudioLoader } from "@/components/studio/studio";
import { requireAnyUser } from "@/lib/auth";
import { getCalculation } from "@/lib/calculations";
import { readRules } from "@/lib/curtain-calc";
import { editorLists } from "@/lib/estimates";
import { getSettings } from "@/lib/settings";

/** Window Studio (beta): the curtain calculator as a 3D picture, priced by the calculator's own code. */
export default async function StudioPage({ searchParams }: { searchParams: Promise<{ calc?: string }> }) {
  const user = await requireAnyUser();
  const s = await getSettings();
  const calcId = Number((await searchParams).calc) || 0;
  const [{ items, customers }, saved] = await Promise.all([editorLists(), getCalculation(calcId, user)]);
  // A calculator user does not see the shop's customer list or make estimates
  const owner = user.role === "owner";
  return (
    <>
      <h1 className="sr-only">Window Studio</h1>
      {/* A fresh studio for each saved calculation, so one never carries over into another */}
      <StudioLoader key={saved?.id ?? "draft"} items={items} customers={owner ? customers : []} currency={s.currency} saved={saved} missing={calcId > 0 && !saved} owner={owner} shopRules={readRules(s.calc_rules)} />
    </>
  );
}
