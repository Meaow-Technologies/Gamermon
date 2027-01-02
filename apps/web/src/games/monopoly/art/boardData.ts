import {
  BOARD_SPACES,
  PROPERTY_GROUPS,
  type BoardSpace,
  type CompanySpace,
  type PropertyGroupId,
} from "@gamermon/monopoly-engine";

export { BOARD_SPACES, PROPERTY_GROUPS, type BoardSpace, type CompanySpace, type PropertyGroupId };

/** Short tile labels so dense board tiles stay legible on both desktop and mobile. */
export const SHORT_NAMES: Record<number, string> = {
  0: "GO",
  1: "Lidl",
  2: "Mystery",
  3: "Walmart",
  4: "Inc. Tax",
  5: "Visa",
  6: "Nike",
  7: "Mystery",
  8: "Zara",
  9: "Adidas",
  10: "Jail",
  11: "McDonald's",
  12: "DHL",
  13: "Starbucks",
  14: "KFC",
  15: "Mastercard",
  16: "Instagram",
  17: "Mystery",
  18: "TikTok",
  19: "YouTube",
  20: "Casino",
  21: "Qatar Air",
  22: "Mystery",
  23: "Ryanair",
  24: "Turkish Air",
  25: "PayPal",
  26: "Amazon",
  27: "AliExpress",
  28: "FedEx",
  29: "eBay",
  30: "Go To Jail",
  31: "Tesla",
  32: "BMW",
  33: "Mystery",
  34: "Toyota",
  35: "Revolut",
  36: "Mystery",
  37: "Apple",
  38: "Lux. Tax",
  39: "Microsoft",
};

/** Maps each board space (0..39) to its 1-indexed CSS grid row/col inside the 11×11 board. */
export function getGridCoords(pos: number): { row: number; col: number; edge: "top" | "right" | "bottom" | "left" | "corner" } {
  if (pos === 0) return { row: 1, col: 1, edge: "corner" };
  if (pos >= 1 && pos <= 9) return { row: 1, col: pos + 1, edge: "top" };
  if (pos === 10) return { row: 1, col: 11, edge: "corner" };
  if (pos >= 11 && pos <= 19) return { row: pos - 9, col: 11, edge: "right" };
  if (pos === 20) return { row: 11, col: 11, edge: "corner" };
  if (pos >= 21 && pos <= 29) return { row: 11, col: 31 - pos, edge: "bottom" };
  if (pos === 30) return { row: 11, col: 1, edge: "corner" };
  return { row: 41 - pos, col: 1, edge: "left" };
}

/** CSS custom property color for any sector band (adapts across Modern & 90s Vintage!). */
export function getSectorVar(group: PropertyGroupId): string {
  return `var(--sector-${group})`;
}

/** Short 2-3 letter monogram fallback / badge for stylized original company tiles. */
export const COMPANY_MONOGRAMS: Record<string, string> = {
  lidl: "LD",
  aldi: "AL",
  walmart: "WM",
  visa: "VS",
  nike: "NK",
  zara: "ZR",
  adidas: "AD",
  mcdonalds: "MC",
  dhl: "DH",
  starbucks: "SB",
  kfc: "KF",
  mastercard: "MS",
  instagram: "IG",
  x: "X",
  tiktok: "TT",
  youtube: "YT",
  "qatar-airways": "QA",
  ryanair: "RY",
  "turkish-airlines": "TK",
  paypal: "PP",
  amazon: "AZ",
  aliexpress: "AE",
  fedex: "FX",
  ebay: "EB",
  tesla: "TS",
  bmw: "BM",
  toyota: "TY",
  revolut: "RV",
  apple: "AP",
  microsoft: "MI",
};

export function fmtCash(amount: number): string {
  return `$${Math.round(amount).toLocaleString()}`;
}

export function fmtClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, "0")}`;
}
