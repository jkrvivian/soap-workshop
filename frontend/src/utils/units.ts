/** Amounts are kept in g and mL. A material can be shown in kg or L instead. */
const LARGE_UNITS: Record<string, string> = { g: "kg", mL: "L" };

export interface Units {
  unit: string;
  /** "kg" or "L", or empty to show `unit`. */
  display_unit?: string | null;
}

export const largeUnit = (unit: string): string | undefined =>
  LARGE_UNITS[unit];

/** Splits a chosen unit into the one to keep and the one to show. */
export function toUnits(chosen: string) {
  const base = Object.keys(LARGE_UNITS).find((u) => LARGE_UNITS[u] === chosen);
  return { unit: base ?? chosen, display_unit: base ? chosen : null };
}

export const shownUnit = (i: Units) => i.display_unit ?? i.unit;

/** How many base units one shown unit is. */
export const unitSize = (i: Units) => (i.display_unit ? 1000 : 1);

/** Rounded, because 1.005 * 1000 is 1004.9999999999999. */
export const toBase = (shown: number, i: Units) =>
  Math.round(shown * unitSize(i) * 1000) / 1000;

const grams = new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 2 });
// Three decimals, so no gram is lost.
const kilos = new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 3 });

/** Only the number, in the shown unit. */
export const formatStock = (amount: number, i: Units) =>
  (i.display_unit ? kilos : grams).format(amount / unitSize(i));

export const formatAmount = (amount: number, i: Units) =>
  `${formatStock(amount, i)} ${shownUnit(i)}`;
