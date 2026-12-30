import { FormEvent, useState } from "react";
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
import { UnitField } from "./UnitField";
import {
  largeUnit,
  shownUnit,
  toBase,
  toUnits,
  unitSize,
} from "../utils/units";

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

  const [unit, setUnit] = useState(
    item ? shownUnit(item) : MATERIAL_UNIT_LIST[0],
  );
  const [limit, setLimit] = useState(
    String((item?.low_stock_alert ?? 0) / (item ? unitSize(item) : 1)),
  );
  const large = item && largeUnit(item.unit);

  // Keeps the amount the same when changing between g and kg.
  const changeUnit = (next: string) => {
    const [from, to] = [toUnits(unit), toUnits(next)];
    if (limit && from.unit === to.unit)
      setLimit(String(toBase(Number(limit), from) / unitSize(to)));
    setUnit(next);
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >;
    const units = item && !large ? item : toUnits(data.unit.trim());
    const req = {
      name: data.name,
      category: data.category,
      display_unit: units.display_unit,
      low_stock_alert: limit ? toBase(Number(limit), units) : null,
      note: data.note || null,
    };
    // Stock arrives through purchases, so its cost and expiry are recorded.
    save(() =>
      item
        ? api.updateMaterial(item.id, req)
        : api.addMaterial({ ...req, unit: units.unit, current_stock: 0 }),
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
        {large ? (
          <Field label="單位" hint="只改變顯示方式，庫存量不變">
            <select
              name="unit"
              value={unit}
              onChange={(e) => changeUnit(e.target.value)}
              className={inputClass}
            >
              <option>{item.unit}</option>
              <option>{large}</option>
            </select>
          </Field>
        ) : (
          <UnitField
            units={MATERIAL_UNIT_LIST}
            current={item?.unit}
            loadItems={api.listMaterials}
            onChange={changeUnit}
          />
        )}
        <Field
          label={`安全庫存警示量${unit && `（${unit}）`}`}
          className="col-span-2"
        >
          <input
            name="low_stock_alert"
            type="number"
            min="0"
            step="any"
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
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
