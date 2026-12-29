import { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Plus,
  AlertCircle,
  Edit2,
  ArrowLeftRight,
  Save,
  ChevronLeft,
  Trash2,
} from "lucide-react";

import { api } from "../api";
import { Lot, Material, ViewMode, MATERIAL_UNIT_LIST } from "../types/type";
import {
  MATERIAL_FILTERS,
  MaterialFilterType,
  MATERIAL_CATEGORIES,
} from "../types/filters";
import { FilterButton } from "../components/FilterButton";
import { ItemSearch } from "../components/ItemSearch";
import { LotTable } from "../components/LotTable";
import { MovementForm } from "../components/MovementForm";
import { StockBadge } from "../components/StockBadge";
import { formatQty, formatUnitCost } from "../utils/format";
import { ItemSort, searchItems } from "../utils/items";
import { confirmDiscard, useShortcuts } from "../utils/useShortcuts";

export default function Materials() {
  // --- state management ---
  const [materials, setMaterials] = useState<Material[]>([]);
  const [lots, setLots] = useState<Lot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<MaterialFilterType>("all");

  // UI mode switching
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [selectedItem, setSelectedItem] = useState<Material | null>(null);

  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<ItemSort>("name");

  const [isDirty, setIsDirty] = useState(false);

  // --- data loading ---
  const loadMaterials = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await invoke<Material[]>("list_materials");
      setMaterials(data);
      setLots(await api.listLots());
    } catch (err) {
      setError(err as string);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMaterials();
  }, [loadMaterials]);

  const getFilteredMaterials = () => {
    return materials.filter((m) => {
      if (filter === "all") return true;
      return m.category == MATERIAL_FILTERS[filter].label;
    });
  };

  const filteredMaterials = searchItems(getFilteredMaterials(), query, sort);

  const deleteMaterial = useCallback(
    async (materialId: number) => {
      setLoading(true);
      try {
        await invoke("remove_material", { material: { id: materialId } });
        await loadMaterials();
      } catch (err) {
        alert(`刪除失敗: ${err}`);
      } finally {
        setLoading(false);
      }
    },
    [loadMaterials],
  );

  const openAdd = () => {
    setSelectedItem(null);
    setIsDirty(false);
    setViewMode("add");
  };

  const leaveForm = async () => {
    if (viewMode === "list" || !(await confirmDiscard(isDirty))) return;
    setIsDirty(false);
    setViewMode("list");
  };

  useShortcuts(() => {
    if (viewMode === "list") openAdd();
  }, leaveForm);

  if (viewMode === "list") {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-end">
          <div>
            <h1 className="text-2xl font-bold text-soap-stone">原料庫存管理</h1>
            <p className="text-soap-accent">管理油脂、精油與添加物</p>
          </div>
          <button
            onClick={openAdd}
            className="flex items-center gap-2 bg-soap-wood text-white px-6 py-2.5 rounded-lg shadow hover:bg-soap-stone transition-all"
          >
            <Plus size={18} /> 新增原料 (Alt+N)
          </button>
        </div>

        {/* filters */}
        <div className="flex gap-4 overflow-x-auto pb-2 items-center">
          {Object.values(MATERIAL_FILTERS).map((m) => (
            <FilterButton
              key={m.key}
              label={m.label}
              isActive={filter === m.key}
              onClick={() => setFilter(m.key)}
            />
          ))}
        </div>

        <ItemSearch
          query={query}
          sort={sort}
          onQuery={setQuery}
          onSort={setSort}
        />

        {loading && <p className="text-center py-8">載入中...</p>}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-center gap-3">
            <AlertCircle className="text-red-600" size={20} />
            <p className="text-red-600 font-medium">錯誤: {error}</p>
          </div>
        )}

        {!loading && !error && (
          <div className="bg-white rounded-xl shadow-sm border border-stone-200 overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200 text-xs uppercase tracking-wider font-bold text-stone-500">
                  <th className="px-4 py-4 whitespace-nowrap">原料名稱</th>
                  <th className="px-4 py-4 whitespace-nowrap">類型</th>
                  <th className="px-4 py-4 whitespace-nowrap text-right">
                    現存量
                  </th>
                  <th className="px-4 py-4 whitespace-nowrap">單位</th>
                  <th className="px-4 py-4 whitespace-nowrap text-right">
                    平均成本
                  </th>
                  <th className="px-4 py-4 whitespace-nowrap">狀態</th>
                  <th className="px-4 py-4 whitespace-nowrap text-center">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredMaterials.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-6 py-12 text-center text-stone-400"
                    >
                      暫無原料資料
                    </td>
                  </tr>
                ) : (
                  filteredMaterials.map((m) => (
                    <tr
                      key={m.id}
                      className="hover:bg-stone-50 transition-colors group"
                    >
                      <td className="px-4 py-4 whitespace-nowrap font-semibold text-soap-stone">
                        {m.name}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-soap-accent text-sm">
                        {m.category ?? "未分類"}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-right font-mono font-bold">
                        {formatQty(m.current_stock)}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-sm text-soap-accent">
                        {m.unit}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-right text-sm">
                        {m.avg_unit_cost === null
                          ? "--"
                          : `${formatUnitCost(m.avg_unit_cost)} / ${m.unit}`}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <StockBadge status={m.stock_status} />
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-center space-x-2">
                        <button
                          onClick={() => {
                            setSelectedItem(m);
                            setViewMode("movement");
                          }}
                          className="p-2 hover:bg-soap-beige rounded-full text-soap-wood transition-colors"
                          title="紀錄異動"
                        >
                          <ArrowLeftRight size={16} />
                        </button>
                        <button
                          onClick={() => {
                            setSelectedItem(m);
                            setViewMode("edit");
                          }}
                          className="p-2 hover:bg-soap-beige rounded-full text-soap-accent transition-colors"
                          title="編輯"
                        >
                          <Edit2 size={16} />
                        </button>
                        <button
                          onClick={() => {
                            deleteMaterial(m.id);
                          }}
                          className="p-2 hover:bg-soap-beige rounded-full text-soap-accent transition-colors"
                          title="刪除"
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
        {!loading && !error && (
          <LotTable lots={lots} onChange={loadMaterials} />
        )}
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <button
        onClick={leaveForm}
        className="flex items-center gap-1 text-soap-accent hover:text-soap-stone transition-colors font-medium"
      >
        <ChevronLeft size={20} /> 返回列表 (Esc)
      </button>

      <div className="bg-white rounded-2xl shadow-sm border border-stone-200 overflow-hidden">
        <div className="px-8 py-6 bg-stone-50 border-b border-stone-200">
          <h2 className="text-xl font-bold text-soap-stone">
            {viewMode === "add" && "✨ 新增原料項目"}
            {viewMode === "edit" && `✏️ 編輯: ${selectedItem?.name}`}
            {viewMode === "movement" && `⚖️ 庫存異動: ${selectedItem?.name}`}
          </h2>
        </div>

        <div className="p-8" onChange={() => setIsDirty(true)}>
          {viewMode === "movement" ? (
            <MovementForm
              item={selectedItem!}
              itemType="material"
              onFinish={() => {
                setIsDirty(false);
                setViewMode("list");
                loadMaterials();
              }}
            />
          ) : (
            <CreateEditForm
              key={selectedItem?.id ?? "add"}
              viewMode={viewMode}
              item={selectedItem!}
              onFinish={() => {
                setIsDirty(false);
                setViewMode("list");
                loadMaterials();
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function CreateEditForm({
  viewMode,
  item,
  onFinish,
}: {
  viewMode: "add" | "edit";
  item: Material;
  onFinish: () => void;
}) {
  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // Extract form data
    const formData = new FormData(e.currentTarget);
    const payload = Object.fromEntries(formData.entries());

    try {
      if (viewMode === "add") {
        await invoke("add_material", {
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
      }

      onFinish();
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
          onClick={onFinish}
          className="px-8 py-3 border border-stone-200 rounded-xl text-soap-accent hover:bg-stone-50 font-medium"
        >
          取消
        </button>
      </div>
    </form>
  );
}
