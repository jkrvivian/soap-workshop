import { ITEM_SORTS, ItemSort } from "../utils/items";
import { inputClass } from "./ui";

export function ItemSearch({
  query,
  sort,
  onQuery,
  onSort,
}: {
  query: string;
  sort: ItemSort;
  onQuery: (query: string) => void;
  onSort: (sort: ItemSort) => void;
}) {
  return (
    <div className="flex gap-4">
      <input
        type="search"
        placeholder="以名稱搜尋"
        aria-label="搜尋名稱"
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        className={`${inputClass} max-w-sm`}
      />
      <select
        aria-label="排序"
        value={sort}
        onChange={(e) => onSort(e.target.value as ItemSort)}
        className={`${inputClass} max-w-44`}
      >
        {Object.entries(ITEM_SORTS).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}
