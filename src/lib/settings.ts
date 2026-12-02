import { loadRequest } from "./request";

export type Settings = {
  shop_name: string;
  address: string;
  phone: string;
  tax_id: string;
  currency: string;
  tax_name: string;
  tax_rate: number;
  timezone: string;
  bill_prefix: string;
  quote_prefix: string;
  bill_start: number;
  quote_start: number;
  terms: string;
  /** Added to a cloth's purchase price to get its selling price, in paise per metre */
  cloth_margin: number;
  /** The curtain calculator's rules for the whole shop (JSON), empty until the owner's calculator sends them */
  calc_rules: string;
  /** Notification kinds switched off, "|" between them (src/lib/alerts.ts) */
  notify_off: string;
};

export async function getSettings(): Promise<Settings> {
  const { settings } = await loadRequest();
  if (!settings) throw new Error("Settings row is missing; run the database migrations.");
  return settings;
}

export function customerLabel(c: { name: string; place: string }): string {
  return c.place ? `${c.name}, ${c.place}` : c.name;
}
