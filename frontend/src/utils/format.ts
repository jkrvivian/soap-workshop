const quantity = new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 2 });

export const formatQty = (value: number, unit = "") =>
  `${quantity.format(value)} ${unit}`.trim();

export const formatMoney = (value: number) =>
  `NT$ ${Math.round(value).toLocaleString("zh-TW")}`;

/** For small amounts such as cost per gram, where cents matter. */
export const formatUnitCost = (value: number) =>
  `NT$ ${value.toLocaleString("zh-TW", { maximumFractionDigits: 2 })}`;

/** A local calendar day as "YYYY-MM-DD", the format of date inputs. */
export function toDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const today = () => toDay(new Date());

/** Whole calendar days from one day to another. Negative if `to` is earlier. */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
