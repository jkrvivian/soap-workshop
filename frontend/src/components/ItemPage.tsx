import { ReactNode, useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, Edit2, LucideIcon, Trash2 } from "lucide-react";
import { Material, Product } from "../types/type";
import { ItemSort, searchItems } from "../utils/items";
import { confirmDiscard, useShortcuts } from "../utils/useShortcuts";
import { FilterButton } from "./FilterButton";
import { ItemSearch } from "./ItemSearch";
import { MovementForm } from "./MovementForm";
import { StockBadge } from "./StockBadge";
import { Card, ErrorBox, FormPage, PageHeader } from "./ui";
import { formatStock } from "../utils/units";

const ALL = "全部";

type View<T> = { mode: "add" } | { mode: "edit" | "movement"; item: T };

/** The list, filters and forms that materials and products share. */
export function ItemPage<T extends Material | Product>({
  itemType,
  itemLabel,
  title,
  subtitle,
  addTitle,
  categories,
  columns,
  load,
  remove,
  rowAction,
  onAdd,
  renderForm,
  notice,
  renderFooter,
}: {
  itemType: "material" | "product";
  itemLabel: string;
  title: string;
  subtitle: string;
  addTitle: string;
  categories: string[];
  /** Shown between the stock and the status. */
  columns: {
    title: string;
    className?: string;
    cell: (item: T) => ReactNode;
  }[];
  /** Must keep its identity between renders. */
  load: () => Promise<T[]>;
  remove: (id: number) => Promise<unknown>;
  /** An extra button in each row. */
  rowAction?: { label: string; Icon: LucideIcon; run: (item: T) => void };
  onAdd?: () => void;
  renderForm: (item: T | null, onFinish: () => void) => ReactNode;
  notice?: ReactNode;
  renderFooter?: (reload: () => void) => ReactNode;
}) {
  /** Null when they could not be read. */
  const [items, setItems] = useState<T[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState(ALL);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<ItemSort>("name");
  /** The open form, or null for the list. */
  const [view, setView] = useState<View<T> | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await load());
    } catch (e) {
      setItems(null);
      setError(`錯誤: ${e}`);
    } finally {
      setLoading(false);
    }
  }, [load]);
  useEffect(() => {
    reload();
  }, [reload]);

  const removeItem = async (id: number) => {
    setLoading(true);
    try {
      await remove(id);
      await reload();
    } catch (e) {
      setError(`刪除失敗: ${e}`);
      setLoading(false);
    }
  };

  const open = (next: View<T>) => {
    if (next.mode === "add") onAdd?.();
    setIsDirty(false);
    setView(next);
  };
  const leave = async () => {
    if (view && (await confirmDiscard(isDirty))) setView(null);
  };
  useShortcuts(() => {
    if (!view) open({ mode: "add" });
  }, leave);

  if (view) {
    const finish = () => {
      setView(null);
      reload();
    };
    const formTitle =
      view.mode === "add"
        ? `✨ ${addTitle}`
        : view.mode === "edit"
          ? `✏️ 編輯: ${view.item.name}`
          : `⚖️ 庫存異動: ${view.item.name}`;
    return (
      <FormPage title={formTitle} onBack={leave}>
        <div onChange={() => setIsDirty(true)}>
          {view.mode === "movement" ? (
            <MovementForm
              item={view.item}
              itemType={itemType}
              onFinish={finish}
            />
          ) : (
            renderForm(view.mode === "edit" ? view.item : null, finish)
          )}
        </div>
      </FormPage>
    );
  }

  const shown = searchItems(
    (items ?? []).filter((i) => category === ALL || i.category === category),
    query,
    sort,
  );
  const actions = [
    {
      label: "紀錄異動",
      Icon: ArrowLeftRight,
      run: (item: T) => open({ mode: "movement", item }),
    },
    {
      label: "編輯",
      Icon: Edit2,
      run: (item: T) => open({ mode: "edit", item }),
    },
    ...(rowAction ? [rowAction] : []),
    { label: "刪除", Icon: Trash2, run: (item: T) => removeItem(item.id) },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        subtitle={subtitle}
        addLabel={`新增${itemLabel}`}
        onAdd={() => open({ mode: "add" })}
      />
      {notice}
      <div className="flex gap-4 overflow-x-auto pb-2 items-center">
        {[ALL, ...categories].map((c) => (
          <FilterButton
            key={c}
            label={c}
            isActive={category === c}
            onClick={() => setCategory(c)}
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
      <ErrorBox error={error} />
      {!loading && items && (
        <>
          <Card>
            <table className="w-full text-left whitespace-nowrap">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200 text-xs font-bold text-stone-500">
                  <th className="p-4">{itemLabel}名稱</th>
                  <th className="p-4">類型</th>
                  <th className="p-4 text-right">現存量</th>
                  {columns.map((c) => (
                    <th key={c.title} className={`p-4 ${c.className ?? ""}`}>
                      {c.title}
                    </th>
                  ))}
                  <th className="p-4">狀態</th>
                  <th className="p-4 text-center">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {shown.length === 0 && (
                  <tr>
                    <td
                      colSpan={columns.length + 5}
                      className="px-6 py-12 text-center text-stone-400"
                    >
                      暫無{itemLabel}資料
                    </td>
                  </tr>
                )}
                {shown.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-stone-50 transition-colors"
                  >
                    <td className="p-4 font-semibold text-soap-stone">
                      {item.name}
                    </td>
                    <td className="p-4 text-soap-accent text-sm">
                      {item.category ?? "未分類"}
                    </td>
                    <td className="p-4 text-right font-mono font-bold">
                      {formatStock(item.current_stock, item)}
                    </td>
                    {columns.map((c) => (
                      <td key={c.title} className={`p-4 ${c.className ?? ""}`}>
                        {c.cell(item)}
                      </td>
                    ))}
                    <td className="p-4">
                      <StockBadge status={item.stock_status} />
                    </td>
                    <td className="p-4 text-center space-x-2">
                      {actions.map(({ label, Icon, run }) => (
                        <button
                          key={label}
                          onClick={() => run(item)}
                          className="p-2 hover:bg-soap-beige rounded-full text-soap-accent transition-colors"
                          title={label}
                          aria-label={`${label} ${item.name}`}
                        >
                          <Icon size={16} />
                        </button>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          {renderFooter?.(reload)}
        </>
      )}
    </div>
  );
}
