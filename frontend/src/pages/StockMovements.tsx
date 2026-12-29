import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Calendar, Filter, Plus } from "lucide-react";

import { api } from "../api";
import { FilterButton } from "../components/FilterButton";
import { MovementForm } from "../components/MovementForm";
import MovementRow from "../components/MovementRow";
import {
  ErrorBox,
  FormPage,
  inputClass,
  secondaryButton,
} from "../components/ui";
import { Material, Movement, Product } from "../types/type";
import { isInDayRange } from "../utils/dateRange";
import { formatQty } from "../utils/format";
import { confirmDiscard, useShortcuts } from "../utils/useShortcuts";

type ViewMode = "list" | "create";

export default function StockMovements() {
  const [movements, setMovements] = useState<Movement[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [filter, setFilter] = useState<
    "all" | "today" | "custom" | "material" | "product"
  >("all");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [showDatePicker, setShowDatePicker] = useState(false);

  const loadData = async () => {
    try {
      const data = await invoke<Movement[]>("list_movements");
      setMovements(data);
    } catch (e) {
      console.error("載入失敗", e);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const undo = async (m: Movement) => {
    const question = `確定要復原「${m.item_name}」的這筆異動嗎？會新增一筆反向紀錄，原紀錄會保留。`;
    if (!(await window.confirm(question))) return;
    try {
      await api.undoMovement(m.id);
      await loadData();
    } catch (e) {
      alert(`復原失敗: ${e}`);
    }
  };

  const getFilteredMovements = () => {
    return movements.filter((m) => {
      switch (filter) {
        case "today":
          return (
            new Date(m.created_at).toDateString() === new Date().toDateString()
          );

        case "custom":
          return isInDayRange(m.created_at, startDate, endDate);

        case "material":
          return m.item_type === "material";

        case "product":
          return m.item_type === "product";

        case "all":
        default:
          return true;
      }
    });
  };

  const filteredMovements = getFilteredMovements();

  useShortcuts(
    () => setViewMode("create"),
    () => {},
  );

  // --- 列表畫面 ---
  if (viewMode === "list") {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-end">
          <div>
            <h1 className="text-2xl font-bold text-soap-stone font-sans">
              庫存異動紀錄
            </h1>
            <p className="text-soap-accent">追蹤每一克原料與每一塊皂的去向</p>
          </div>
          <button
            onClick={() => setViewMode("create")}
            className="flex items-center gap-2 bg-soap-wood text-white px-6 py-2.5 rounded-lg shadow hover:bg-soap-stone transition-all"
          >
            <Plus size={18} /> 新增異動 (Alt+N)
          </button>
        </div>

        {/* 快捷篩選列 */}
        <div className="flex gap-4 overflow-x-auto pb-2 items-center">
          <button
            onClick={() => setFilter("all")}
            className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-bold transition-all whitespace-nowrap ${
              filter === "all"
                ? "bg-soap-wood text-white shadow-sm"
                : "bg-white border border-stone-200 text-soap-accent hover:border-soap-wood"
            }`}
          >
            <Filter size={14} /> 全部
          </button>
          <button
            onClick={() => setFilter("today")}
            className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-bold transition-all whitespace-nowrap ${
              filter === "today"
                ? "bg-soap-wood text-white shadow-sm"
                : "bg-white border border-stone-200 text-soap-accent hover:border-soap-wood"
            }`}
          >
            今日
          </button>
          <button
            onClick={() => setFilter("material")}
            className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-bold transition-all whitespace-nowrap ${
              filter === "material"
                ? "bg-soap-wood text-white shadow-sm"
                : "bg-white border border-stone-200 text-soap-accent hover:border-soap-wood"
            }`}
          >
            原料類
          </button>
          <button
            onClick={() => setFilter("product")}
            className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-bold transition-all whitespace-nowrap ${
              filter === "product"
                ? "bg-soap-wood text-white shadow-sm"
                : "bg-white border border-stone-200 text-soap-accent hover:border-soap-wood"
            }`}
          >
            成品類
          </button>

          {/* Date Range Picker Toggle */}
          <button
            onClick={() => setShowDatePicker(!showDatePicker)}
            className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-bold transition-all whitespace-nowrap ${
              filter === "custom"
                ? "bg-soap-wood text-white shadow-sm"
                : "bg-white border border-stone-200 text-soap-accent hover:border-soap-wood"
            }`}
          >
            <Calendar size={14} /> 自訂日期
          </button>
        </div>

        {/* Date Range Inputs (Collapsible) */}
        {showDatePicker && (
          <div className="flex items-center gap-3 p-4 bg-stone-50 border border-stone-200 rounded-xl">
            <label className="text-sm font-bold text-soap-stone whitespace-nowrap">
              日期範圍：
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setFilter("custom");
              }}
              className="px-3 py-2 border border-stone-200 rounded-lg text-sm focus:ring-soap-wood focus:border-soap-wood"
              placeholder="開始日期"
            />
            <span className="text-stone-400">至</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setFilter("custom");
              }}
              className="px-3 py-2 border border-stone-200 rounded-lg text-sm focus:ring-soap-wood focus:border-soap-wood"
              placeholder="結束日期"
            />
            <button
              onClick={() => {
                setStartDate("");
                setEndDate("");
                setFilter("all");
                setShowDatePicker(false);
              }}
              className="px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 rounded-lg transition-colors"
            >
              清除
            </button>
          </div>
        )}

        {/* 異動列表 */}
        <div className="bg-white rounded-xl shadow-sm border border-stone-200 overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-stone-50 border-b border-stone-200 text-xs uppercase tracking-wider font-bold text-stone-500">
                <th className="px-6 py-4">時間</th>
                <th className="px-6 py-4">類型</th>
                <th className="px-6 py-4">項目名稱</th>
                <th className="px-6 py-4 text-right">數量</th>
                <th className="px-6 py-4">備註/原因</th>
                <th className="px-6 py-4" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 font-medium">
              {filteredMovements.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-6 py-12 text-center text-stone-400"
                  >
                    尚無異動紀錄
                  </td>
                </tr>
              ) : (
                filteredMovements.map((m) => (
                  <MovementRow m={m} key={m.id} onUndo={undo} />
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // --- 新增異動表單 ---
  return (
    <MovementEntryForm
      onCancel={() => setViewMode("list")}
      onFinish={() => {
        setViewMode("list");
        loadData();
      }}
    />
  );
}

function MovementEntryForm({
  onCancel,
  onFinish,
}: {
  onCancel: () => void;
  onFinish: () => void;
}) {
  const [itemType, setItemType] = useState<"material" | "product">("material");
  const [items, setItems] = useState<(Material | Product)[]>([]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Material | Product | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isStale = false; // ignore a late reply for the previous type
    const request =
      itemType === "material" ? api.listMaterials() : api.listProducts();
    request.then(
      (data) => !isStale && setItems(data),
      (e) => !isStale && setError(`無法讀取項目: ${e}`),
    );
    return () => {
      isStale = true;
    };
  }, [itemType]);

  const leave = async () => {
    if (await confirmDiscard(isDirty)) onCancel();
  };
  useShortcuts(() => {}, leave);

  const changeType = (type: "material" | "product") => {
    if (type === itemType) return;
    setItemType(type);
    // IDs overlap between types, so a kept selection would hit the wrong item.
    setSelected(null);
    setItems([]);
    setQuery("");
  };

  const matches = items.filter((i) => i.name.includes(query.trim()));

  return (
    <FormPage title="建立庫存異動" onBack={leave}>
      <div className="space-y-6">
        <div className="flex gap-2">
          <FilterButton
            label="原料"
            isActive={itemType === "material"}
            onClick={() => changeType("material")}
          />
          <FilterButton
            label="產品"
            isActive={itemType === "product"}
            onClick={() => changeType("product")}
          />
        </div>
        <ErrorBox error={error} />
        {selected ? (
          <div onChange={() => setIsDirty(true)} className="space-y-6">
            <button
              type="button"
              className={secondaryButton}
              onClick={() => {
                setSelected(null);
                setIsDirty(false);
              }}
            >
              {selected.name}（重新選擇）
            </button>
            <MovementForm
              key={selected.id}
              item={selected}
              itemType={itemType}
              onFinish={onFinish}
            />
          </div>
        ) : (
          <>
            <input
              className={inputClass}
              placeholder="輸入名稱搜尋..."
              aria-label="搜尋項目"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
            <ul className="divide-y divide-stone-100 border border-stone-200 rounded-lg">
              {matches.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(item)}
                    className="w-full px-4 py-3 flex justify-between text-left hover:bg-soap-beige"
                  >
                    <span className="font-medium">{item.name}</span>
                    <span className="text-soap-accent">
                      {formatQty(item.current_stock, item.unit)}
                    </span>
                  </button>
                </li>
              ))}
              {matches.length === 0 && (
                <li className="p-4 text-center text-soap-accent">
                  找不到相符的項目
                </li>
              )}
            </ul>
          </>
        )}
      </div>
    </FormPage>
  );
}
