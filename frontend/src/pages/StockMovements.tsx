import { useCallback, useEffect, useState } from "react";
import { Calendar } from "lucide-react";

import { api } from "../api";
import { FilterButton } from "../components/FilterButton";
import { MovementForm } from "../components/MovementForm";
import MovementRow from "../components/MovementRow";
import {
  Card,
  Empty,
  ErrorBox,
  FormPage,
  PageHeader,
  inputClass,
  secondaryButton,
} from "../components/ui";
import { Material, Movement, Product } from "../types/type";
import { isInDayRange } from "../utils/dateRange";
import { confirmDiscard, useShortcuts } from "../utils/useShortcuts";
import { formatAmount } from "../utils/units";

const FILTERS: { label: string; matches: (m: Movement) => boolean }[] = [
  { label: "全部", matches: () => true },
  {
    label: "今日",
    matches: (m) =>
      new Date(m.created_at).toDateString() === new Date().toDateString(),
  },
  { label: "原料類", matches: (m) => m.item_type === "material" },
  { label: "成品類", matches: (m) => m.item_type === "product" },
];
const CUSTOM_DATES = "自訂日期";

export default function StockMovements() {
  const [movements, setMovements] = useState<Movement[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [filter, setFilter] = useState("全部");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [showDatePicker, setShowDatePicker] = useState(false);

  const load = useCallback(async () => {
    try {
      setMovements(await api.listMovements());
      setError(null);
    } catch (e) {
      setError(`無法讀取庫存異動: ${e}`);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const undo = async (m: Movement) => {
    const question = `確定要復原「${m.item_name}」的這筆異動嗎？會新增一筆反向紀錄，原紀錄會保留。`;
    if (!(await window.confirm(question))) return;
    try {
      await api.undoMovement(m.id);
      await load();
    } catch (e) {
      setError(`復原失敗: ${e}`);
    }
  };

  useShortcuts(
    () => setIsCreating(true),
    () => {},
  );

  if (isCreating) {
    return (
      <MovementEntryForm
        onCancel={() => setIsCreating(false)}
        onFinish={() => {
          setIsCreating(false);
          load();
        }}
      />
    );
  }

  const matches =
    FILTERS.find((f) => f.label === filter)?.matches ??
    ((m: Movement) => isInDayRange(m.created_at, startDate, endDate));
  const shown = movements?.filter(matches);

  return (
    <div className="space-y-6">
      <PageHeader
        title="庫存異動紀錄"
        subtitle="追蹤每一克原料與每一塊皂的去向"
        addLabel="新增異動"
        onAdd={() => setIsCreating(true)}
      />
      <div className="flex gap-4 overflow-x-auto pb-2 items-center">
        {FILTERS.map(({ label }) => (
          <FilterButton
            key={label}
            label={label}
            isActive={filter === label}
            onClick={() => setFilter(label)}
          />
        ))}
        <FilterButton
          label={CUSTOM_DATES}
          icon={<Calendar size={14} />}
          isActive={filter === CUSTOM_DATES}
          onClick={() => setShowDatePicker(!showDatePicker)}
        />
      </div>

      {showDatePicker && (
        <div className="flex items-center gap-3 p-4 bg-stone-50 border border-stone-200 rounded-xl">
          <span className="text-sm font-bold whitespace-nowrap">
            日期範圍：
          </span>
          <input
            type="date"
            aria-label="開始日期"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setFilter(CUSTOM_DATES);
            }}
            className={`${inputClass} max-w-44`}
          />
          <span className="text-stone-400">至</span>
          <input
            type="date"
            aria-label="結束日期"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setFilter(CUSTOM_DATES);
            }}
            className={`${inputClass} max-w-44`}
          />
          <button
            onClick={() => {
              setStartDate("");
              setEndDate("");
              setFilter("全部");
              setShowDatePicker(false);
            }}
            className="px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 rounded-lg transition-colors"
          >
            清除
          </button>
        </div>
      )}

      {/* Stays in view when undoing a row far down the list fails. */}
      {error && (
        <div className="sticky top-0 z-10">
          <ErrorBox error={error} />
        </div>
      )}
      {shown && (
        <Card>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-stone-50 border-b border-stone-200 text-xs uppercase tracking-wider font-bold text-stone-500">
                <th className="px-6 py-4">紀錄時間</th>
                <th className="px-6 py-4">類型</th>
                <th className="px-6 py-4">項目名稱</th>
                <th className="px-6 py-4 text-right">數量</th>
                <th className="px-6 py-4">備註/原因</th>
                <th className="px-6 py-4" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 font-medium">
              {shown.map((m) => (
                <MovementRow m={m} key={m.id} onUndo={undo} />
              ))}
            </tbody>
          </table>
          {shown.length === 0 && <Empty>尚無異動紀錄</Empty>}
        </Card>
      )}
    </div>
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
                      {formatAmount(item.current_stock, item)}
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
