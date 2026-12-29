import { useCallback, useEffect, useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { api } from "../api";
import { OrderForm } from "../components/OrderForm";
import { OrderList } from "../components/OrderList";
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
import { Customer, Order } from "../types/type";
import { formatMoney } from "../utils/format";
import { matchesCustomer } from "../utils/search";
import { useSave } from "../utils/useSave";
import { confirmDiscard, useShortcuts } from "../utils/useShortcuts";

type Form = { mode: "customer" } | { mode: "order"; order: Order | null };

export default function Customers() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  const load = useCallback(async () => {
    try {
      const [c, o] = await Promise.all([api.listCustomers(), api.listOrders()]);
      setCustomers(c);
      setOrders(o);
      setError(null);
    } catch (e) {
      setError(`無法讀取客戶: ${e}`);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const selected = customers.find((c) => c.id === selectedId) ?? null;

  const open = (next: Form) => {
    setIsDirty(false);
    setForm(next);
  };
  const leave = async () => {
    if (!form) setSelectedId(null);
    else if (await confirmDiscard(isDirty)) setForm(null);
  };
  // On a customer's page, "new" means a new order for that customer.
  const openNew = () =>
    open(selected ? { mode: "order", order: null } : { mode: "customer" });
  useShortcuts(() => {
    if (!form) openNew();
  }, leave);

  if (form) {
    const finish = () => {
      setForm(null);
      load();
    };
    const title =
      form.mode === "order"
        ? `${form.order ? "編輯" : "新增"}訂單：${selected!.name}`
        : selected
          ? `編輯客戶：${selected.name}`
          : "新增客戶";
    return (
      <FormPage title={title} onBack={leave}>
        <div onChange={() => setIsDirty(true)}>
          {form.mode === "order" ? (
            <OrderForm
              order={form.order}
              customerId={selected!.id}
              onFinish={finish}
            />
          ) : (
            <CustomerForm customer={selected} onFinish={finish} />
          )}
        </div>
      </FormPage>
    );
  }

  if (selected) {
    const archive = async () => {
      try {
        await api.setCustomerArchived(selected.id, !selected.archived_at);
        await load();
      } catch (e) {
        setError(`儲存失敗: ${e}`);
      }
    };
    return (
      <div className="space-y-6">
        <button
          onClick={leave}
          className="text-soap-accent hover:text-soap-stone font-medium"
        >
          ← 返回客戶列表 (Esc)
        </button>
        <div className="flex justify-between items-start gap-4">
          <div>
            <h1 className="text-2xl font-bold">
              {selected.name}
              {selected.archived_at && "（已封存）"}
            </h1>
            <p className="text-soap-accent">
              {[selected.phone, selected.email].filter(Boolean).join("　") ||
                "沒有聯絡資料"}
            </p>
            {selected.note && (
              <p className="whitespace-pre-wrap">備註：{selected.note}</p>
            )}
          </div>
          <div className="flex gap-2 shrink-0">
            <button className={secondaryButton} onClick={archive}>
              {selected.archived_at ? "取消封存" : "封存"}
            </button>
            <button
              className={secondaryButton}
              onClick={() => open({ mode: "customer" })}
            >
              編輯
            </button>
            <button className={primaryButton} onClick={openNew}>
              <Plus size={18} /> 新增訂單 (Alt+N)
            </button>
          </div>
        </div>
        <ErrorBox error={error} />
        <dl className="grid grid-cols-4 gap-4">
          {[
            ["訂單", `${selected.order_count} 筆`],
            ["累計金額", formatMoney(selected.total)],
            ["已交貨未付", formatMoney(selected.owed)],
            ["最近訂購", selected.last_order_on ?? "--"],
          ].map(([label, value]) => (
            <div
              key={label}
              className="bg-white rounded-xl border border-stone-200 p-4"
            >
              <dt className="text-sm text-soap-accent">{label}</dt>
              <dd className="text-lg font-bold">{value}</dd>
            </div>
          ))}
        </dl>
        <Card title="訂單紀錄">
          <OrderList
            orders={orders.filter((o) => o.customer_id === selected.id)}
            showCustomer={false}
            onEdit={(order) => open({ mode: "order", order })}
            onChange={load}
          />
        </Card>
      </div>
    );
  }

  const shown = customers.filter(
    (c) => Boolean(c.archived_at) === showArchived && matchesCustomer(c, query),
  );
  return (
    <div className="space-y-6">
      <PageHeader
        title="客戶"
        subtitle="聯絡資料、偏好與購買紀錄"
        addLabel="新增客戶"
        onAdd={openNew}
      />
      <div className="flex gap-4 items-center">
        <input
          type="search"
          placeholder="以姓名或電話搜尋"
          aria-label="搜尋客戶"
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
          {shown.length === 0 && <Empty>沒有符合的客戶</Empty>}
          <ul className="divide-y divide-stone-100">
            {shown.map((c) => (
              <li key={c.id}>
                <button
                  onClick={() => setSelectedId(c.id)}
                  className="w-full px-6 py-4 flex items-center gap-4 text-left hover:bg-stone-50"
                >
                  <span className="flex-1">
                    <span className="font-bold">{c.name}</span>{" "}
                    <span className="text-soap-accent">{c.phone}</span>
                  </span>
                  {c.owed > 0 && (
                    <span className="text-orange-700 font-bold">
                      未付 {formatMoney(c.owed)}
                    </span>
                  )}
                  <span className="text-sm text-soap-accent">
                    {c.order_count} 筆訂單
                  </span>
                  <ChevronRight size={16} />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function CustomerForm({
  customer,
  onFinish,
}: {
  customer: Customer | null;
  onFinish: () => void;
}) {
  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const [email, setEmail] = useState(customer?.email ?? "");
  const [note, setNote] = useState(customer?.note ?? "");
  const { saving, error, save } = useSave(onFinish);
  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        save(() =>
          api.saveCustomer(customer?.id ?? null, {
            name,
            phone: phone.trim() || null,
            email: email.trim() || null,
            note: note || null,
          }),
        );
      }}
    >
      <Field label="姓名">
        <input
          required
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
      </Field>
      <div className="grid grid-cols-2 gap-6">
        <Field label="電話">
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Email">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
        </Field>
      </div>
      <Field label="備註">
        <textarea
          rows={3}
          placeholder="例如：敏感肌、偏好無香"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className={inputClass}
        />
      </Field>
      <ErrorBox error={error} />
      <button disabled={saving} className={`${primaryButton} w-full`}>
        儲存客戶
      </button>
    </form>
  );
}
