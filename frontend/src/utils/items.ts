import { matchesText } from "./search.ts";

export const ITEM_SORTS = {
  name: "依名稱",
  low: "庫存由少到多",
  high: "庫存由多到少",
} as const;
export type ItemSort = keyof typeof ITEM_SORTS;

/** Filters by name and sorts, without changing the original list. */
export function searchItems<T extends { name: string; current_stock: number }>(
  items: T[],
  query: string,
  sort: ItemSort,
): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, "zh-TW");
  return items
    .filter((i) => matchesText(i.name, query))
    .sort((a, b) => {
      const difference = a.current_stock - b.current_stock;
      if (sort === "low" && difference !== 0) return difference;
      if (sort === "high" && difference !== 0) return -difference;
      return byName(a, b);
    });
}
