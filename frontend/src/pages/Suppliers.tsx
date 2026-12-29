import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import {
  Card,
  Empty,
  ErrorBox,
  Field,
  FormPage,
  PageHeader,
  inputClass,
  primaryButton,
  secondaryButton,
} from "../components/ui";
import { Movement, Supplier } from "../types/type";
import { formatMoney, formatQty, toDay } from "../utils/format";
import { matchesText } from "../utils/search";
import { useSave } from "../utils/useSave";
import { confirmDiscard, useShortcuts } from "../utils/useShortcuts";

export default function Suppliers() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<Supplier | "new" | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, m] = await Promise.all([
        api.listSuppliers(),
        api.listMovements(),
      ]);
      setSuppliers(s);
      setPurchases(m.filter((x) => x.supplier_id !== null && !x.is_undone));
      setError(null);
    } catch (e) {
      setError(`無法讀取供應商: ${e}`);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const open = (supplier: Supplier | "new") => {
    setIsDirty(false);
    setEditing(supplier);
  };
  const leave = async () => {
    if (editing && (await confirmDiscard(isDirty))) setEditing(null);
  };
  useShortcuts(() => {
    if (!editing) open("new");
  }, leave);

  if (editing) {
    return (
      <FormPage
        title={editing === "new" ? "新增供應商" : `編輯：${editing.name}`}
        onBack={leave}
      >
        <div onChange={() => setIsDirty(true)}>
          <SupplierForm
            supplier={editing === "new" ? null : editing}
            onFinish={() => {
              setEditing(null);
              load();
            }}
          />
        </div>
      </FormPage>
    );
  }

  const archive = async (s: Supplier) => {
    try {
      await api.setSupplierArchived(s.id, !s.archived_at);
      await load();
    } catch (e) {
      setError(`儲存失敗: ${e}`);
    }
  };

  const shown = suppliers.filter(
    (s) =>
      Boolean(s.archived_at) === showArchived && matchesText(s.name, query),
  );
  return (
    <div className="space-y-6">
      <PageHeader
        title="供應商"
        subtitle="聯絡資料與進貨紀錄"
        addLabel="新增供應商"
        onAdd={() => open("new")}
      />
      <div className="flex gap-4 items-center">
        <input
          type="search"
          placeholder="以名稱搜尋"
          aria-label="搜尋供應商"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className={`${inputClass} max-w-sm`}
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
          只看已封存
        </label>
      </div>
      <ErrorBox error={error} />
      {!loading && (
        <Card>
          {shown.length === 0 && <Empty>沒有符合的供應商</Empty>}
          {shown.map((s) => {
            const bought = purchases.filter((p) => p.supplier_id === s.id);
            const total = bought.reduce(
              (sum, p) => sum + (p.total_cost ?? 0),
              0,
            );
            return (
              <details
                key={s.id}
                className="border-b border-stone-100 last:border-0"
              >
                <summary className="px-6 py-4 flex items-center gap-4 cursor-pointer hover:bg-stone-50">
                  <span className="flex-1">
                    <span className="font-bold">{s.name}</span>{" "}
                    <span className="text-soap-accent">
                      {[s.contact, s.phone, s.email]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <span className="text-sm text-soap-accent">
                    進貨 {bought.length} 次，{formatMoney(total)}
                  </span>
                  <span
                    className="flex gap-2"
                    onClick={(e) => e.preventDefault()}
                  >
                    <button
                      className={secondaryButton}
                      onClick={() => archive(s)}
                    >
                      {s.archived_at ? "取消封存" : "封存"}
                    </button>
                    <button className={secondaryButton} onClick={() => open(s)}>
                      編輯
                    </button>
                  </span>
                </summary>
                <div className="px-6 pb-4 text-sm space-y-1">
                  {s.note && <p className="whitespace-pre-wrap">{s.note}</p>}
                  {bought.length === 0 && (
                    <p className="text-soap-accent">還沒有進貨紀錄</p>
                  )}
                  {bought.map((p) => (
                    <p key={p.id}>
                      {toDay(new Date(p.created_at))} {p.item_name}{" "}
                      {formatQty(p.change_amount, p.item_unit)}
                      {p.total_cost !== null && ` ${formatMoney(p.total_cost)}`}
                    </p>
                  ))}
                </div>
              </details>
            );
          })}
        </Card>
      )}
    </div>
  );
}

function SupplierForm({
  supplier,
  onFinish,
}: {
  supplier: Supplier | null;
  onFinish: () => void;
}) {
  const [values, setValues] = useState({
    name: supplier?.name ?? "",
    contact: supplier?.contact ?? "",
    phone: supplier?.phone ?? "",
    email: supplier?.email ?? "",
    note: supplier?.note ?? "",
  });
  const { saving, error, save } = useSave(onFinish);
  const field = (name: keyof typeof values) => ({
    value: values[name],
    onChange: (
      e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => {
      const { value } = e.target;
      setValues((all) => ({ ...all, [name]: value }));
    },
    className: inputClass,
  });
  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        save(() =>
          api.saveSupplier(supplier?.id ?? null, {
            name: values.name,
            contact: values.contact.trim() || null,
            phone: values.phone.trim() || null,
            email: values.email.trim() || null,
            note: values.note || null,
          }),
        );
      }}
    >
      <div className="grid grid-cols-2 gap-6">
        <Field label="名稱">
          <input required autoFocus {...field("name")} />
        </Field>
        <Field label="聯絡人">
          <input {...field("contact")} />
        </Field>
        <Field label="電話">
          <input type="tel" {...field("phone")} />
        </Field>
        <Field label="Email">
          <input type="email" {...field("email")} />
        </Field>
      </div>
      <Field label="備註">
        <textarea rows={3} {...field("note")} />
      </Field>
      <ErrorBox error={error} />
      <button disabled={saving} className={`${primaryButton} w-full`}>
        儲存供應商
      </button>
    </form>
  );
}
