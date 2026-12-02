// How Window Studio draws each product and cloth. The shop's list has names and prices only, so the look
// is read from the name and the colours are chosen here. None of this touches a quantity or a price.
import { kindOf } from "@/lib/curtain-calc";

export type Look = "pleat" | "ripple" | "eyelet" | "roman" | "zebra" | "venetian" | "wood" | "vertical" | "pvc" | "roller";

/** Curtains drawn hanging at the sides of the window, from a rod */
export const SIDE_LOOKS: Look[] = ["pleat", "ripple", "eyelet"];

export function lookOf(item: { name: string; unit: string; needs_cloth: number }): Look {
  const n = item.name.toLowerCase();
  if (n.includes("ripple")) return "ripple";
  if (n.includes("eyelet")) return "eyelet";
  if (n.includes("roman")) return "roman";
  if (n.includes("zebra")) return "zebra";
  if (n.includes("venetian")) return "venetian";
  if (n.includes("wood")) return "wood";
  if (n.includes("vertical")) return "vertical";
  if (n.includes("pvc") || n.includes("outdoor")) return "pvc";
  if (n.includes("roller")) return "roller";
  const area = kindOf(item.unit) === "area";
  if (item.needs_cloth) return area ? "roman" : "pleat";
  return area ? "roller" : "pleat";
}

/** The colour of a blind that takes no cloth, or of a curtain with no cloth chosen */
export function typeColor(look: Look): string {
  return { zebra: "#d3cbbf", venetian: "#e9e6e1", wood: "#9c6a42", vertical: "#e6e1d9", pvc: "#8fbccb", roller: "#cfc6b8" }[look as string] ?? "#e9e2d6";
}

// A cloth's colour from its name where the name says it; otherwise a quiet colour picked from the name,
// so the same cloth always looks the same.
const NAMED: [RegExp, string][] = [
  [/sheer|net/, "#f4efe7"],
  [/velvet/, "#7a2a3a"],
  [/blackout/, "#3f4048"],
  [/sun ?stop/, "#d3a849"],
  [/dimout/, "#c2a98b"],
  [/lining/, "#ece6da"],
  [/natura/, "#86684f"],
  [/fairway/, "#34574f"],
  [/elica/, "#46628a"],
  [/casio/, "#7f9583"],
  [/stone/, "#9a948b"],
  [/grain/, "#a58d6f"],
  [/ice/, "#cfdde3"],
];
const PALETTE = ["#7f9583", "#46628a", "#86684f", "#34574f", "#b08968", "#6b5b73", "#8c6d46", "#5f7a8a", "#a3616a", "#c7b299", "#4f5d4a", "#9b8a7a"];

export type ClothLook = { color: string; sheer: boolean; velvet: boolean };

export function clothLook(name: string): ClothLook {
  const n = name.toLowerCase();
  let color = NAMED.find(([pattern]) => pattern.test(n))?.[1];
  if (!color) {
    let hash = 0;
    for (const ch of n) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    color = PALETTE[hash % PALETTE.length];
  }
  return { color, sheer: /sheer|net/.test(n), velvet: /velvet/.test(n) };
}

/** A round cloth swatch with a soft highlight */
export function swatch(hex: string): string {
  return `radial-gradient(circle at 32% 28%, ${tint(hex, 0.2)}, ${hex} 58%, ${tint(hex, -0.16)})`;
}

export function tint(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c + amount * 255)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

// The wall behind: kept as it is for a darker cloth, a deeper shade for a light one so the curtain stands out
export const WALL = "#e9ebee";
const COOL = "#93a6b2";
const WARM = "#ad9784";
const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export function wallFor(hex: string): string {
  if (luminance(hex) < 0.45) return WALL;
  const [r, , b] = rgb(hex);
  return r - b >= 6 ? COOL : WARM;
}

/** Small drawings of each kind, for the choice tiles (38 x 28) */
export const ICON: Record<Look, string> = {
  pleat: '<rect x="4" y="3" width="30" height="2.4" rx="1.2" fill="#3b3632"/>' + [0, 1, 2, 3, 4].map((i) => `<rect x="${5 + i * 2.6}" y="5" width="2.5" height="21" rx="1" fill="${i % 2 ? "#cdb9a1" : "#b29a7e"}"/><rect x="${20 + i * 2.6}" y="5" width="2.5" height="21" rx="1" fill="${i % 2 ? "#cdb9a1" : "#b29a7e"}"/>`).join(""),
  ripple: '<rect x="4" y="3" width="30" height="1.8" rx=".9" fill="#3b3632"/><path d="M5 5 q2 4 4 0 t4 0 t4 0 V26 H5Z M21 5 q2 4 4 0 t4 0 t4 0 V26 H21Z" fill="#b8a189"/>',
  eyelet: '<rect x="4" y="3.4" width="30" height="1.6" rx=".8" fill="#3b3632"/>' + [0, 1, 2, 3, 4, 5].map((i) => `<circle cx="${6 + i * 5.2}" cy="4.2" r="1.5" fill="none" stroke="#b08d4f"/>`).join("") + '<rect x="5" y="6" width="12" height="20" rx="2" fill="#b8a189"/><rect x="21" y="6" width="12" height="20" rx="2" fill="#b8a189"/>',
  roman: '<rect x="7" y="3" width="24" height="2.4" rx="1.2" fill="#3b3632"/><rect x="8" y="5" width="22" height="17" fill="#c8b59c"/>' + [10, 15, 20].map((y) => `<path d="M8 ${y} q11 3 22 0" stroke="#9e8a70" fill="none"/>`).join(""),
  zebra: '<rect x="7" y="3" width="24" height="2.4" rx="1.2" fill="#6d6762"/>' + [0, 1, 2, 3].map((i) => `<rect x="8" y="${6 + i * 5}" width="22" height="3" fill="#b9b1a5"/>`).join(""),
  venetian: '<rect x="7" y="3" width="24" height="2.4" rx="1.2" fill="#6d6762"/>' + [0, 1, 2, 3, 4, 5, 6].map((i) => `<rect x="8" y="${6 + i * 2.9}" width="22" height="2" rx="1" fill="#cfcac3"/>`).join(""),
  wood: '<rect x="7" y="3" width="24" height="2.4" rx="1.2" fill="#5d3e25"/>' + [0, 1, 2, 3, 4, 5].map((i) => `<rect x="8" y="${6 + i * 3.4}" width="22" height="2.6" rx="1" fill="${i % 2 ? "#a5713f" : "#8f5f33"}"/>`).join(""),
  vertical: '<rect x="7" y="3" width="24" height="2.4" rx="1.2" fill="#6d6762"/>' + [0, 1, 2, 3, 4, 5, 6].map((i) => `<rect x="${8 + i * 3.2}" y="5" width="2.4" height="21" rx="1" fill="${i % 2 ? "#d9d4cc" : "#c7c0b6"}"/>`).join(""),
  pvc: '<rect x="7" y="3" width="24" height="3" rx="1.5" fill="#6d6762"/><rect x="8" y="6" width="22" height="20" rx="1.5" fill="#9cc3cf" opacity=".65"/>',
  roller: '<rect x="7" y="3" width="24" height="3" rx="1.5" fill="#6d6762"/><rect x="8" y="6" width="22" height="18" rx="1" fill="#cfc6b8"/><rect x="8" y="23" width="22" height="1.6" fill="#8f8a84"/>',
};

export const PRESETS = ["Hall", "Living room", "Master bedroom", "Bedroom", "Kids room", "Guest room", "Kitchen", "Dining", "Study", "Pooja room", "Balcony", "Office"];
