import { invoke } from "@tauri-apps/api/core";
import { Save } from "lucide-react";

import { MATERIAL_CATEGORIES } from "../types/filters";
import { Material, MATERIAL_UNIT_LIST } from "../types/type";

/** Adds or edits a material. `onFinish` gets the ID of one just added. */
export function MaterialForm({
  viewMode,
  item,
  onFinish,
}: {
  viewMode: "add" | "edit";
  item: Material | null;
  onFinish: (addedId?: number) => void;
}) {
  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // Extract form data
    const formData = new FormData(e.currentTarget);
    const payload = Object.fromEntries(formData.entries());

    try {
      if (viewMode === "add") {
        const id = await invoke<number>("add_material", {
          material: {
            name: String(payload.name),
            category: String(payload.category),
            unit: String(payload.unit),
            current_stock: 0,
            low_stock_alert: payload.low_stock_alert
              ? Number(payload.low_stock_alert)
              : null,
            note: payload.note ? String(payload.note) : null,
          },
        });
        onFinish(id);
      } else if (viewMode === "edit") {
        await invoke("update_material", {
          id: item?.id,
          req: {
            name: String(payload.name),
            category: String(payload.category),
            low_stock_alert: payload.low_stock_alert
              ? Number(payload.low_stock_alert)
              : null,
            note: payload.note ? String(payload.note) : null,
          },
        });
        onFinish();
      }
    } catch (err) {
      alert(`儲存失敗: ${err}`);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid grid-cols-2 gap-6">
        <div className="col-span-2">
          <label className="block text-sm font-bold text-soap-stone mb-2">
            原料名稱
          </label>
          <input
            name="name"
            type="text"
            required
            defaultValue={item?.name ?? ""}
            className="w-full border border-stone-200 rounded-lg focus:ring-soap-wood focus:border-soap-wood"
            placeholder="例如：初榨橄欖油"
            autoFocus
          />
        </div>
        <div>
          <label className="block text-sm font-bold text-soap-stone mb-2">
            類型
          </label>
          <select
            name="category"
            defaultValue={item?.category ?? "油品"}
            className="w-full border border-stone-200 rounded-lg"
          >
            {Object.values(MATERIAL_CATEGORIES).map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-bold text-soap-stone mb-2">
            單位
          </label>
          <select
            name="unit"
            defaultValue={item?.unit ?? "g"}
            disabled={viewMode === "edit"}
            className={`w-full border border-stone-200 rounded-lg ${viewMode === "edit" ? "opacity-50 cursor-not-allowed" : ""}`}
          >
            {Object.values(MATERIAL_UNIT_LIST).map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>
        <div className="col-span-2">
          <label className="block text-sm font-bold text-soap-stone mb-2">
            安全庫存警示量
          </label>
          <input
            name="low_stock_alert"
            type="number"
            min="0"
            step="any"
            defaultValue={item?.low_stock_alert ?? 0}
            className="w-full border border-stone-200 rounded-lg"
          />
        </div>
        <div className="col-span-2">
          <label className="block text-sm font-bold text-soap-stone mb-2">
            備註
          </label>
          <textarea
            name="note"
            rows={3}
            defaultValue={item?.note ?? ""}
            className="w-full border border-stone-200 rounded-lg"
          />
        </div>
      </div>
      <div className="pt-4 flex gap-3">
        <button
          type="submit"
          className="flex-1 bg-soap-wood text-white py-3 rounded-xl font-bold flex justify-center items-center gap-2 hover:bg-soap-stone shadow-md transition-all"
        >
          <Save size={18} /> 儲存資料
        </button>
        <button
          type="button"
          onClick={() => onFinish()}
          className="px-8 py-3 border border-stone-200 rounded-xl text-soap-accent hover:bg-stone-50 font-medium"
        >
          取消
        </button>
      </div>
    </form>
  );
}
