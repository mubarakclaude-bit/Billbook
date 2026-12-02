// Money is held as whole minor units (cents, paise, fils) everywhere except at the screen edge.

/**
 * Reads an amount the way people type it: "310", "12,500.50", "₹500", "Rs. 500/-".
 * Returns null when it is not an amount at all, so a typo is never saved as zero.
 */
export function parseMoney(input: unknown): number | null {
  const text = String(input ?? "")
    .replace(/₹|rs\.?|inr|\/-|,|\s/gi, "")
    .trim();
  if (!/^\d*\.?\d+$|^\d+\.$/.test(text)) return null;
  return Math.round(Number(text) * 100);
}

export function toMinor(input: unknown): number {
  return parseMoney(input) ?? 0;
}

export function toMajor(minor: number): string {
  return (minor / 100).toFixed(2);
}

export function fmt(minor: number, currency = ""): string {
  const locale = /₹|rs/i.test(currency) ? "en-IN" : "en-US";
  const text = (Math.abs(minor) / 100).toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${minor < 0 ? "-" : ""}${currency}${currency.length > 1 ? " " : ""}${text}`;
}

export function fmtQty(qty: number): string {
  return String(Math.round(qty * 1000) / 1000);
}

/** Short form for chart axes and tiles: ₹1.2L, ₹45K, ₹3.1Cr (Indian units). */
export function compact(minor: number, currency = ""): string {
  const value = Math.abs(minor) / 100;
  const [scaled, suffix] =
    value >= 1e7 ? [value / 1e7, "Cr"] : value >= 1e5 ? [value / 1e5, "L"] : value >= 1e3 ? [value / 1e3, "K"] : [value, ""];
  const text = scaled >= 100 || Number.isInteger(scaled) ? Math.round(scaled).toString() : scaled.toFixed(1).replace(/\.0$/, "");
  return `${minor < 0 ? "−" : ""}${currency}${text}${suffix}`;
}

/** Money for screens: like fmt, but whole amounts drop the ".00" so numbers are quicker to read. */
export function rs(minor: number, currency = ""): string {
  return minor % 100 === 0 ? fmt(minor, currency).replace(/\.00$/, "") : fmt(minor, currency);
}
