import { useEffect, useState } from "react";
import { Field, inputClass } from "./ui";

const CUSTOM = "custom";

/**
 * Chooses a unit or types a new one. A new unit needs no list of its own: it
 * is offered again as long as an item uses it.
 */
export function UnitField({
  units,
  current,
  loadItems,
  onChange,
}: {
  /** The first one is the default. */
  units: readonly string[];
  /** The unit of an existing item, which can't be changed. */
  current?: string;
  loadItems: () => Promise<{ unit: string }[]>;
  /** Gets an empty text while a new unit is being typed. */
  onChange?: (unit: string) => void;
}) {
  const [used, setUsed] = useState<string[]>([]);
  const [unit, setUnit] = useState(current ?? units[0]);
  const [isCustom, setIsCustom] = useState(false);

  useEffect(() => {
    if (current !== undefined) return;
    loadItems().then(
      (items) => setUsed(items.map((i) => i.unit)),
      () => {}, // the usual units still work, and a unit can be typed
    );
  }, [current, loadItems]);

  if (isCustom)
    return (
      <div>
        <Field label="單位" hint="以整數計算，例如：塊、條、包。儲存後不能修改">
          <input
            name="unit"
            required
            autoFocus
            maxLength={10}
            className={inputClass}
          />
        </Field>
        <button
          type="button"
          onClick={() => {
            setIsCustom(false);
            onChange?.(unit);
          }}
          className="mt-1 text-xs font-bold text-soap-wood underline"
        >
          改選現有單位
        </button>
      </div>
    );

  return (
    <Field label="單位">
      <select
        name="unit"
        value={unit}
        onChange={(e) => {
          const isNew = e.target.value === CUSTOM;
          if (isNew) setIsCustom(true);
          else setUnit(e.target.value);
          onChange?.(isNew ? "" : e.target.value);
        }}
        disabled={current !== undefined}
        className={`${inputClass} disabled:opacity-50`}
      >
        {[...new Set([...units, ...used, unit])].map((u) => (
          <option key={u}>{u}</option>
        ))}
        <option value={CUSTOM}>＋ 自訂單位…</option>
      </select>
    </Field>
  );
}
