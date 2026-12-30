import { FormEvent } from "react";
import { Save } from "lucide-react";
import { api } from "../api";
import { PRODUCT_CATEGORIES } from "../types/filters";
import { Product, PRODUCT_UNIT_LIST } from "../types/type";
import { useSave } from "../utils/useSave";
import {
  ErrorBox,
  Field,
  inputClass,
  primaryButton,
  secondaryButton,
} from "./ui";

export type AddedProduct = { id: number; name: string };

/** Edits `item`, or adds a product without one. `onFinish` gets the new one. */
export function ProductForm({
  item,
  onFinish,
}: {
  item: Product | null;
  onFinish: (added?: AddedProduct) => void;
}) {
  const { saving, error, save } = useSave<AddedProduct | undefined>(onFinish);

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >;
    const req = {
      name: data.name.trim(),
      category: data.category,
      low_stock_alert: data.low_stock_alert
        ? Number(data.low_stock_alert)
        : null,
      price: data.price ? Number(data.price) : null,
      note: data.note || null,
    };
    save(async () => {
      if (item) {
        await api.updateProduct(item.id, req);
        return;
      }
      const id = await api.addProduct({
        ...req,
        unit: data.unit,
        current_stock: Number(data.current_stock),
      });
      return { id, name: req.name };
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid grid-cols-2 gap-6">
        <Field label="產品名稱" className="col-span-2">
          <input
            name="name"
            required
            defaultValue={item?.name}
            className={inputClass}
            autoFocus
          />
        </Field>
        <Field label="產品分類" className="col-span-2">
          <select
            name="category"
            defaultValue={item?.category ?? "洗顏"}
            className={inputClass}
          >
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="單位">
          <select
            name="unit"
            defaultValue={item?.unit ?? "個"}
            disabled={item !== null}
            className={`${inputClass} disabled:opacity-50`}
          >
            {PRODUCT_UNIT_LIST.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </Field>
        <Field label="當前庫存" hint={item && "通過異動功能更新"}>
          <input
            name="current_stock"
            type="number"
            min="0"
            defaultValue={item?.current_stock ?? 0}
            disabled={item !== null}
            className={`${inputClass} disabled:opacity-50`}
          />
        </Field>
        <Field label="安全庫存警示量" className="col-span-2">
          <input
            name="low_stock_alert"
            type="number"
            min="0"
            step="1"
            defaultValue={item ? (item.low_stock_alert ?? "") : 10}
            className={inputClass}
          />
        </Field>
        <Field label="售價 (NT$)" className="col-span-2">
          <input
            name="price"
            type="number"
            min="0"
            step="1"
            defaultValue={item?.price ?? ""}
            className={inputClass}
            placeholder="新增訂單時自動帶入，可再修改"
          />
        </Field>
        <Field label="備註" className="col-span-2">
          <textarea
            name="note"
            rows={3}
            defaultValue={item?.note ?? ""}
            className={inputClass}
            placeholder="記錄任何備註信息..."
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
