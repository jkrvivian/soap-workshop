import { FormEvent } from "react";
import { Save } from "lucide-react";
import { api } from "../api";
import { MATERIAL_CATEGORIES } from "../types/filters";
import { Material, MATERIAL_UNIT_LIST } from "../types/type";
import { useSave } from "../utils/useSave";
import {
  ErrorBox,
  Field,
  inputClass,
  primaryButton,
  secondaryButton,
} from "./ui";

/** Edits `item`, or adds a material if it is null. `onFinish` gets the ID of one just added. */
export function MaterialForm({
  item,
  onFinish,
}: {
  item: Material | null;
  onFinish: (addedId?: number) => void;
}) {
  const { saving, error, save } = useSave<number | null>((addedId) =>
    onFinish(addedId ?? undefined),
  );

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >;
    const req = {
      name: data.name,
      category: data.category,
      low_stock_alert: data.low_stock_alert
        ? Number(data.low_stock_alert)
        : null,
      note: data.note || null,
    };
    // Stock arrives through purchases, so its cost and expiry are recorded.
    save(() =>
      item
        ? api.updateMaterial(item.id, req)
        : api.addMaterial({ ...req, unit: data.unit, current_stock: 0 }),
    );
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid grid-cols-2 gap-6">
        <Field label="原料名稱" className="col-span-2">
          <input
            name="name"
            required
            defaultValue={item?.name}
            className={inputClass}
            placeholder="例如：初榨橄欖油"
            autoFocus
          />
        </Field>
        <Field label="類型">
          <select
            name="category"
            defaultValue={item?.category ?? "油品"}
            className={inputClass}
          >
            {MATERIAL_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="單位">
          <select
            name="unit"
            defaultValue={item?.unit ?? "g"}
            disabled={item !== null}
            className={`${inputClass} disabled:opacity-50`}
          >
            {MATERIAL_UNIT_LIST.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </Field>
        <Field label="安全庫存警示量" className="col-span-2">
          <input
            name="low_stock_alert"
            type="number"
            min="0"
            step="any"
            defaultValue={item?.low_stock_alert ?? 0}
            className={inputClass}
          />
        </Field>
        <Field label="備註" className="col-span-2">
          <textarea
            name="note"
            rows={3}
            defaultValue={item?.note ?? ""}
            className={inputClass}
          />
        </Field>
      </div>
      <ErrorBox error={error} />
      <div className="flex gap-3">
        <button disabled={saving} className={`${primaryButton} flex-1`}>
          <Save size={18} /> 儲存資料
        </button>
        <button
          type="button"
          onClick={() => onFinish()}
          className={secondaryButton}
        >
          取消
        </button>
      </div>
    </form>
  );
}
