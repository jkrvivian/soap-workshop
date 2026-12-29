import { StockStatus } from "../types/type";

const STATUS = {
  out: {
    label: "缺貨",
    style: "text-red-600 bg-red-50 border-red-200 font-bold",
  },
  low: {
    label: "低庫存",
    style: "text-orange-600 bg-orange-50 border-orange-200 font-bold",
  },
  ok: { label: "正常", style: "text-stone-500 bg-stone-50 border-stone-200" },
} as const;

export function StockBadge({ status }: { status: StockStatus }) {
  return (
    <span
      className={`px-3 py-1 rounded-full text-xs border ${STATUS[status].style}`}
    >
      {STATUS[status].label}
    </span>
  );
}
