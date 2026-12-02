"use client";

import { useSyncExternalStore } from "react";
import Calculator, { type SavedCalc } from "./calculator";
import type { Rules } from "@/lib/curtain-calc";
import type { Customer, Item } from "@/lib/estimates";

const subscribe = () => () => {};

/** The calculator remembers its windows on the device, so it is drawn only once the page is in the browser. */
export function CalculatorLoader(props: { items: Item[]; customers: Customer[]; currency: string; saved?: SavedCalc; savedCount: number; owner: boolean; shopRules: Rules | null }) {
  const inBrowser = useSyncExternalStore(subscribe, () => true, () => false);
  return inBrowser ? <Calculator {...props} /> : <p className="py-10 text-center text-muted">Loading…</p>;
}
