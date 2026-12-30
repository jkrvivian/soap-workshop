import { useEffect, useState } from "react";
import { api } from "../api";
import {
  Material,
  Supplier,
  Product,
  MovementActionType,
  MovementReason,
  MOVEMENT_ACTION_LIST,
  MOVEMENT_ACTIONS,
  MOVEMENT_REASONS,
  quantityStep,
} from "../types/type";
import { formatQty, today } from "../utils/format";
import { useSave } from "../utils/useSave";
import { ErrorBox, Field, inputClass, primaryButton } from "./ui";

const REASONS: Record<
  MovementActionType,
  { material: MovementReason[]; product: MovementReason[] }
> = {
  in: {
    material: ["purchase", "other"],
    product: ["production", "purchase", "other"],
  },
  out: {
    material: ["production", "waste", "gift", "other"],
    product: ["sale", "gift", "waste", "other"],
  },
  adj: { material: ["correction"], product: ["correction"] },
};

/** Larger units for typing. Stock is always kept in the base unit. */
const LARGE_UNITS: Record<string, string> = { g: "kg", mL: "L" };

interface MovementFormProps {
  item: Material | Product;
  itemType: "material" | "product";
  onFinish: () => void;
}

export function MovementForm({ item, itemType, onFinish }: MovementFormProps) {
  const [action, setAction] = useState<MovementActionType>("in");
  const [reason, setReason] = useState<MovementReason>(REASONS.in[itemType][0]);
  const [qtyText, setQtyText] = useState("");
  const [useLargeUnit, setUseLargeUnit] = useState(false);
  const [note, setNote] = useState("");
  const { saving, error, save } = useSave(onFinish);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [suppliersError, setSuppliersError] = useState<string | null>(null);
  const [supplierId, setSupplierId] = useState("");
  const [totalCost, setTotalCost] = useState("");
  const [receivedOn, setReceivedOn] = useState(today());
  const [expiresOn, setExpiresOn] = useState("");

  const isPurchase =
    itemType === "material" && action === "in" && reason === "purchase";
  useEffect(() => {
    if (itemType !== "material") return;
    api.listSuppliers().then(
      (all) => setSuppliers(all.filter((s) => !s.archived_at)),
      (e) => setSuppliersError(`無法讀取供應商: ${e}`),
    );
  }, [itemType]);

  const largeUnit = LARGE_UNITS[item.unit];
  // Rounded, because 1.005 * 1000 is 1004.9999999999999.
  const qty =
    Math.round(Number(qtyText) * (useLargeUnit ? 1000 : 1) * 1000) / 1000;
  const after =
    action === "adj"
      ? qty
      : item.current_stock + (action === "in" ? qty : -qty);
  const exceedsStock = after < 0;
  const isValid =
    qtyText !== "" && !exceedsStock && (action === "adj" ? qty >= 0 : qty > 0);

  const changeAction = (next: MovementActionType) => {
    setAction(next);
    setReason(REASONS[next][itemType][0]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    save(() =>
      api.addMovement({
        item_id: item.id,
        item_type: itemType,
        change_amount: qty,
        action_type: action,
        reason,
        note: note || null,
        purchase: isPurchase
          ? {
              supplier_id: supplierId ? Number(supplierId) : null,
              total_cost: totalCost === "" ? null : Number(totalCost),
              received_on: receivedOn,
              expires_on: expiresOn || null,
            }
          : null,
      }),
    );
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex bg-stone-100 p-1.5 rounded-xl">
        {MOVEMENT_ACTION_LIST.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => changeAction(t)}
            className={`flex-1 py-2.5 rounded-lg text-sm font-bold transition-all ${action === t ? "bg-white shadow-sm text-soap-stone" : "text-soap-accent hover:text-soap-stone"}`}
          >
            {MOVEMENT_ACTIONS[t].label}
          </button>
        ))}
      </div>

      <div>
        <label
          htmlFor="quantity"
          className="block text-sm font-bold text-soap-stone mb-2"
        >
          {action === "adj" ? "校準後庫存" : "異動數量"}
        </label>
        <div className="flex gap-2 items-center">
          <input
            id="quantity"
            type="number"
            min="0"
            step={useLargeUnit ? "any" : quantityStep(item.unit)}
            required
            value={qtyText}
            onChange={(e) => setQtyText(e.target.value)}
            className={`${inputClass} text-2xl font-mono font-bold`}
            placeholder="0"
            autoFocus
          />
          {largeUnit ? (
            <select
              aria-label="單位"
              value={useLargeUnit ? largeUnit : item.unit}
              onChange={(e) => setUseLargeUnit(e.target.value === largeUnit)}
              className="px-3 py-2 border border-stone-200 rounded-lg bg-white"
            >
              <option>{item.unit}</option>
              <option>{largeUnit}</option>
            </select>
          ) : (
            <span className="px-3 font-bold">{item.unit}</span>
          )}
        </div>
        <p
          className={`mt-2 text-sm ${exceedsStock ? "text-red-600 font-bold" : "text-soap-accent"}`}
        >
          {exceedsStock
            ? `出庫數量超過現有庫存 ${formatQty(item.current_stock, item.unit)}`
            : `${item.name} ${formatQty(item.current_stock, item.unit)} → ${formatQty(qtyText === "" ? item.current_stock : after, item.unit)}`}
        </p>
      </div>

      {action !== "adj" && (
        <Field label="原因">
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value as MovementReason)}
            className={inputClass}
          >
            {REASONS[action][itemType].map((r) => (
              <option key={r} value={r}>
                {MOVEMENT_REASONS[r]}
              </option>
            ))}
          </select>
        </Field>
      )}

      {isPurchase && (
        <div className="grid grid-cols-2 gap-6">
          <Field label="進貨總金額 (NT$)" hint="用來計算每塊皂的成本">
            <input
              type="number"
              min="0"
              step="1"
              value={totalCost}
              onChange={(e) => setTotalCost(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="供應商">
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className={inputClass}
            >
              <option value="">未指定</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="進貨日期">
            <input
              type="date"
              required
              max={today()}
              value={receivedOn}
              onChange={(e) => setReceivedOn(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="有效期限">
            <input
              type="date"
              min={receivedOn}
              value={expiresOn}
              onChange={(e) => setExpiresOn(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
      )}

      <Field label="備註">
        <textarea
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className={inputClass}
        />
      </Field>

      <ErrorBox error={error ?? suppliersError} />
      <button
        disabled={!isValid || saving}
        className={`${primaryButton} w-full`}
      >
        確認並更新庫存
      </button>
    </form>
  );
}
