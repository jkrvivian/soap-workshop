import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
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

import { Product, ViewMode, PRODUCT_UNIT_LIST } from "../types/type";
import {
  PRODUCT_FILTERS,
  ProductFilterType,
  PRODUCT_CATEGORIES,
} from "../types/filters";
import { FilterButton } from "../components/FilterButton";
import { ItemSearch } from "../components/ItemSearch";
import { MovementForm } from "../components/MovementForm";
import { StockBadge } from "../components/StockBadge";
import { formatMoney, formatQty } from "../utils/format";
import { ItemSort, searchItems } from "../utils/items";
import { confirmDiscard, useShortcuts } from "../utils/useShortcuts";

export default function Products() {
  // --- state management ---
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ProductFilterType>("all");

  // UI mode switching
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [selectedItem, setSelectedItem] = useState<Product | null>(null);

  const [added, setAdded] = useState<{ id: number; name: string } | null>(null);

  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<ItemSort>("name");

  const [isDirty, setIsDirty] = useState(false);

  // --- data loading ---
  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await invoke<Product[]>("list_products");
      setProducts(data);
    } catch (err) {
      setError(err as string);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const getFilteredProducts = () => {
    return products.filter((p) => {
      if (filter === "all") return true;
      return p.category === PRODUCT_FILTERS[filter].label;
    });
  };

  const filteredProducts = searchItems(getFilteredProducts(), query, sort);

  const deleteProduct = useCallback(
    async (productId: number) => {
      setLoading(true);
      try {
        await invoke("remove_product", { product: { id: productId } });
        await loadProducts();
      } catch (err) {
        alert(`刪除失敗: ${err}`);
      } finally {
        setLoading(false);
      }
    },
    [loadProducts],
  );

  const openAdd = () => {
    setAdded(null);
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
            <h1 className="text-2xl font-bold text-soap-stone">產品管理</h1>
            <p className="text-soap-accent">管理成品庫存</p>
          </div>
          <button
            onClick={openAdd}
            className="flex items-center gap-2 bg-soap-wood text-white px-6 py-2.5 rounded-lg shadow hover:bg-soap-stone transition-all"
          >
            <Plus size={18} /> 新增產品 (Alt+N)
          </button>
        </div>

        {added && (
          <div
            role="status"
            className="bg-white border border-stone-200 rounded-lg p-4 flex items-center justify-between gap-3"
          >
            <span>已新增「{added.name}」，並建立一份待填用料的配方。</span>
            <Link
              to="/recipes"
              state={{ fillInProductId: added.id }}
              className="font-bold text-soap-wood underline whitespace-nowrap"
            >
              填寫用料
            </Link>
          </div>
        )}

        {/* filters */}
        <div className="flex gap-4 overflow-x-auto pb-2 items-center">
          {Object.values(PRODUCT_FILTERS).map((filterConfig) => (
            <FilterButton
              key={filterConfig.key}
              label={filterConfig.label}
              isActive={filter === filterConfig.key}
              onClick={() => setFilter(filterConfig.key as ProductFilterType)}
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
                  <th className="px-4 py-4 whitespace-nowrap">產品名稱</th>
                  <th className="px-4 py-4 whitespace-nowrap">類型</th>
                  <th className="px-4 py-4 whitespace-nowrap text-right">
                    現存量
                  </th>
                  <th className="px-4 py-4 whitespace-nowrap text-right">
                    可售
                  </th>
                  <th className="px-4 py-4 whitespace-nowrap">單位</th>
                  <th className="px-4 py-4 whitespace-nowrap text-right">
                    售價
                  </th>
                  <th className="px-4 py-4 whitespace-nowrap">狀態</th>
                  <th className="px-4 py-4 whitespace-nowrap text-center">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-6 py-12 text-center text-stone-400"
                    >
                      暫無產品資料
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((m) => (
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
                      <td
                        className="px-4 py-4 whitespace-nowrap text-right font-mono"
                        title={`訂單預留 ${m.reserved}`}
                      >
                        {formatQty(m.current_stock - m.reserved)}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-sm text-soap-accent">
                        {m.unit}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-right">
                        {m.price === null ? "--" : formatMoney(m.price)}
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
                            setSelectedItem(m);
                            deleteProduct(m.id);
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
            {viewMode === "add" && "✨ 新增產品"}
            {viewMode === "edit" && `✏️ 編輯: ${selectedItem?.name}`}
            {viewMode === "movement" && `⚖️ 庫存異動: ${selectedItem?.name}`}
          </h2>
        </div>

        <div className="p-8" onChange={() => setIsDirty(true)}>
          {viewMode === "movement" ? (
            <MovementForm
              item={selectedItem!}
              itemType="product"
              onFinish={() => {
                setIsDirty(false);
                setViewMode("list");
                loadProducts();
              }}
            />
          ) : (
            <CreateEditForm
              key={viewMode === "add" ? "add" : selectedItem?.id}
              viewMode={viewMode}
              item={selectedItem!}
              onAdded={(id, name) => setAdded({ id, name })}
              onFinish={() => {
                setIsDirty(false);
                setViewMode("list");
                loadProducts();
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
  onAdded,
  onFinish,
}: {
  viewMode: "add" | "edit";
  item: Product;
  onAdded: (id: number, name: string) => void;
  onFinish: () => void;
}) {
  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // Extract form data
    const formData = new FormData(e.currentTarget);
    const payload = Object.fromEntries(formData.entries());

    try {
      if (viewMode === "add") {
        const id = await invoke<number>("add_product", {
          product: {
            name: String(payload.name),
            category: String(payload.category),
            unit: String(payload.unit),
            current_stock: Number(payload.current_stock),
            low_stock_alert: payload.low_stock_alert
              ? Number(payload.low_stock_alert)
              : null,
            price: payload.price ? Number(payload.price) : null,
            note: payload.note ? String(payload.note) : null,
          },
        });
        onAdded(id, String(payload.name).trim());
      } else if (viewMode === "edit") {
        await invoke("update_product", {
          id: item?.id,
          req: {
            name: String(payload.name),
            category: String(payload.category),
            low_stock_alert: payload.low_stock_alert
              ? Number(payload.low_stock_alert)
              : null,
            price: payload.price ? Number(payload.price) : null,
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
            產品名稱
          </label>
          <input
            name="name"
            type="text"
            required
            defaultValue={item?.name ?? ""}
            className="w-full border border-stone-200 rounded-lg focus:ring-soap-wood focus:border-soap-wood"
            autoFocus
          />
        </div>
        <div className="col-span-2">
          <label className="block text-sm font-bold text-soap-stone mb-2">
            產品分類
          </label>
          <select
            name="category"
            defaultValue={item?.category ?? "洗顏"}
            className="w-full border border-stone-200 rounded-lg"
          >
            {Object.values(PRODUCT_CATEGORIES).map((f) => (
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
            defaultValue={item?.unit ?? "個"}
            disabled={viewMode === "edit"}
            className={`w-full border border-stone-200 rounded-lg ${viewMode === "edit" ? "opacity-50 cursor-not-allowed" : ""}`}
          >
            {Object.values(PRODUCT_UNIT_LIST).map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-bold text-soap-stone mb-2">
            當前庫存
          </label>
          <input
            name="current_stock"
            type="number"
            min="0"
            defaultValue={item?.current_stock ?? 0}
            disabled={viewMode === "edit"}
            className={`w-full border border-stone-200 rounded-lg ${viewMode === "edit" ? "opacity-50 cursor-not-allowed" : ""}`}
          />
          {viewMode === "edit" && (
            <p className="text-xs text-stone-400 mt-1">通過異動功能更新</p>
          )}
        </div>
        <div className="col-span-2">
          <label className="block text-sm font-bold text-soap-stone mb-2">
            安全庫存警示量
          </label>
          <input
            name="low_stock_alert"
            type="number"
            min="0"
            step="1"
            defaultValue={item ? (item.low_stock_alert ?? "") : 10}
            className="w-full border border-stone-200 rounded-lg"
          />
        </div>
        <div className="col-span-2">
          <label
            htmlFor="price"
            className="block text-sm font-bold text-soap-stone mb-2"
          >
            售價 (NT$)
          </label>
          <input
            id="price"
            name="price"
            type="number"
            min="0"
            step="1"
            defaultValue={item?.price ?? ""}
            className="w-full border border-stone-200 rounded-lg"
            placeholder="新增訂單時自動帶入，可再修改"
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
            placeholder="記錄任何備註信息..."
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
