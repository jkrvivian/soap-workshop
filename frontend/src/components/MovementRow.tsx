import { Movement, MOVEMENT_REASONS } from "../types/type";
import { formatMoney, toDay } from "../utils/format";
import { ArrowDownCircle, ArrowUpCircle, RefreshCw, Undo2 } from "lucide-react";
import { formatStock, shownUnit } from "../utils/units";

export default function MovementRow({
  m,
  onUndo,
}: {
  m: Movement;
  onUndo?: (m: Movement) => void;
}) {
  const units = { unit: m.item_unit, display_unit: m.item_display_unit };
  return (
    <tr className="hover:bg-stone-50 transition-colors">
      <td className="px-6 py-4 text-xs text-soap-accent font-mono">
        {new Date(m.created_at).toLocaleString("zh-TW", {
          hour12: false,
        })}
        {/* Only when it was typed in on another day. */}
        {m.happened_on && m.happened_on !== toDay(new Date(m.created_at)) && (
          <span className="block font-bold text-soap-stone whitespace-nowrap">
            {m.order_id ? "交貨日" : m.batch_no ? "製作日" : "進貨日"}{" "}
            {m.happened_on}
          </span>
        )}
      </td>
      <td className="px-6 py-4">
        {m.action_type === "in" && (
          <span className="flex items-center gap-1 text-green-600 bg-green-50 px-2 py-0.5 rounded-md w-fit whitespace-nowrap text-xs border border-green-100">
            <ArrowUpCircle size={12} /> 入庫
          </span>
        )}
        {m.action_type === "out" && (
          <span className="flex items-center gap-1 text-red-600 bg-red-50 px-2 py-0.5 rounded-md w-fit whitespace-nowrap text-xs border border-red-100">
            <ArrowDownCircle size={12} /> 出庫
          </span>
        )}
        {m.action_type === "adj" && (
          <span className="flex items-center gap-1 text-soap-wood bg-stone-100 px-2 py-0.5 rounded-md w-fit whitespace-nowrap text-xs border border-stone-200">
            <RefreshCw size={12} /> 校準
          </span>
        )}
      </td>
      <td className="px-6 py-4 text-soap-stone min-w-48">
        <span className="text-[10px] bg-stone-100 text-stone-400 px-1 rounded mr-2 uppercase">
          {m.item_type === "material" ? "原" : "成"}
        </span>
        {m.item_name}
      </td>
      <td
        className={`px-6 py-4 text-right font-mono font-bold ${m.action_type === "out" ? "text-red-500" : m.action_type === "adj" ? "text-soap-wood" : "text-green-600"}`}
      >
        {m.action_type === "in" && <>+{formatStock(m.change_amount, units)}</>}
        {m.action_type === "out" && <>-{formatStock(m.change_amount, units)}</>}
        {m.action_type === "adj" && <>={formatStock(m.change_amount, units)}</>}
        <span className="text-s font-normal text-soap-accent ml-0.5">
          {shownUnit(units)}
        </span>
      </td>
      <td className="px-6 py-4 text-sm text-soap-accent min-w-48 wrap-anywhere">
        {[
          m.reason && MOVEMENT_REASONS[m.reason],
          m.batch_no,
          m.order_id && `訂單 #${m.order_id}`,
          m.supplier_name,
          m.total_cost !== null && formatMoney(m.total_cost),
          m.is_undone && "已復原",
          m.note,
        ]
          .filter(Boolean)
          .join(" · ") || "--"}
      </td>
      {onUndo && (
        <td className="px-6 py-4 text-right">
          {m.can_undo && (
            <button
              onClick={() => onUndo(m)}
              title="復原"
              aria-label={`復原 ${m.item_name}`}
              className="p-2 hover:bg-soap-beige rounded-full"
            >
              <Undo2 size={16} />
            </button>
          )}
        </td>
      )}
    </tr>
  );
}
