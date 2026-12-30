import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api } from "../api";
import { Customer, Order, Product } from "../types/type";
import { formatMoney, today } from "../utils/format";
import { useSave } from "../utils/useSave";
import { CustomerForm } from "./CustomerForm";
import {
  ErrorBox,
  Field,
  Modal,
  inputClass,
  primaryButton,
  secondaryButton,
} from "./ui";

interface Row {
  key: number;
  product_id: string;
  quantity: string;
  unit_price: string;
}

let nextKey = 0;
const emptyRow = (): Row => ({
  key: nextKey++,
  product_id: "",
  quantity: "1",
  unit_price: "",
});

export function OrderForm({
  order,
  customerId,
  onFinish,
}: {
  order: Order | null;
  customerId?: number;
  onFinish: () => void;
}) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [customer, setCustomer] = useState(
    String(order?.customer_id ?? customerId ?? ""),
  );
  const [isAddingCustomer, setIsAddingCustomer] = useState(false);
  const [orderDate, setOrderDate] = useState(order?.order_date ?? today());
  const [channel, setChannel] = useState(order?.channel ?? "");
  const [note, setNote] = useState(order?.note ?? "");
  const [delivered, setDelivered] = useState(false);
  const [rows, setRows] = useState<Row[]>(
    () =>
      order?.items.map((i) => ({
        key: nextKey++,
        product_id: String(i.product_id),
        quantity: String(i.quantity),
        unit_price: String(i.unit_price),
      })) ?? [emptyRow()],
  );
  const { saving, error, save } = useSave(onFinish);

  useEffect(() => {
    Promise.all([api.listCustomers(), api.listProducts()]).then(
      ([c, p]) => {
        setCustomers(c);
        setProducts(p);
      },
      (e) => setLoadError(`無法讀取客戶與產品: ${e}`),
    );
  }, []);

  const chooseAdded = async (id: number) => {
    try {
      setCustomers(await api.listCustomers());
      setCustomer(String(id));
    } catch (e) {
      setLoadError(`客戶已新增，但無法重新讀取客戶: ${e}`);
    }
  };

  const change = (key: number, update: Partial<Row>) =>
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...update } : r)));

  /** What can be promised: not counting bars this same order already holds. */
  const available = (p: Product) =>
    p.current_stock -
    p.reserved +
    (order?.items ?? [])
      .filter((i) => i.product_id === p.id)
      .reduce((sum, i) => sum + i.quantity, 0);

  const wanted = (productId: string) =>
    rows
      .filter((r) => r.product_id === productId)
      .reduce((sum, r) => sum + Number(r.quantity), 0);

  const total = rows.reduce(
    (sum, r) => sum + Number(r.quantity) * Number(r.unit_price),
    0,
  );

  return (
    <>
      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          save(() =>
            api.saveOrder(
              order?.id ?? null,
              {
                customer_id: customer ? Number(customer) : null,
                order_date: orderDate,
                channel: channel || null,
                note: note || null,
                items: rows.map((r) => ({
                  product_id: Number(r.product_id),
                  quantity: Number(r.quantity),
                  unit_price: Number(r.unit_price),
                })),
              },
              delivered ? orderDate : null,
            ),
          );
        }}
      >
        <ErrorBox error={loadError} />
        <div className="grid grid-cols-3 gap-6">
          <Field label="客戶">
            <select
              value={customers.length ? customer : ""}
              onChange={(e) =>
                e.target.value === "new"
                  ? setIsAddingCustomer(true)
                  : setCustomer(e.target.value)
              }
              className={inputClass}
            >
              <option value="">現場客人（不記名）</option>
              {customers
                .filter((c) => !c.archived_at || String(c.id) === customer)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.phone && `（${c.phone}）`}
                  </option>
                ))}
              <option value="new">＋ 新增客戶…</option>
            </select>
          </Field>
          <Field label="訂單日期">
            <input
              type="date"
              required
              max={today()}
              value={orderDate}
              onChange={(e) => setOrderDate(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="通路">
            <input
              list="channels"
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
              className={inputClass}
            />
            <datalist id="channels">
              {["私訊", "市集", "網路商店", "寄售"].map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-bold mb-2">產品</legend>
          {rows.map((row) => {
            const product = products.find(
              (p) => String(p.id) === row.product_id,
            );
            const missing = product
              ? wanted(row.product_id) - available(product)
              : 0;
            return (
              <div key={row.key}>
                <div className="flex gap-2 items-center">
                  <select
                    required
                    aria-label="產品"
                    value={products.length ? row.product_id : ""}
                    onChange={(e) => {
                      const next = products.find(
                        (p) => String(p.id) === e.target.value,
                      );
                      change(row.key, {
                        product_id: e.target.value,
                        unit_price: String(next?.price ?? ""),
                      });
                    }}
                    className={inputClass}
                  >
                    <option value="">選擇產品</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}（可售 {available(p)}）
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    aria-label="數量"
                    value={row.quantity}
                    onChange={(e) =>
                      change(row.key, { quantity: e.target.value })
                    }
                    className={`${inputClass} max-w-20 text-right`}
                  />
                  <span>×</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    required
                    aria-label="單價"
                    placeholder="單價"
                    value={row.unit_price}
                    onChange={(e) =>
                      change(row.key, { unit_price: e.target.value })
                    }
                    className={`${inputClass} max-w-28 text-right`}
                  />
                  <button
                    type="button"
                    aria-label="移除產品"
                    disabled={rows.length === 1}
                    onClick={() =>
                      setRows((all) => all.filter((r) => r.key !== row.key))
                    }
                    className="p-2 rounded-full hover:bg-soap-beige disabled:opacity-30"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                {missing > 0 && (
                  <p className="text-sm text-orange-700 mt-1">
                    可售數量少 {missing} {product!.unit}
                    ，仍可先接單，等入庫後再交貨。
                  </p>
                )}
              </div>
            );
          })}
          <div className="flex justify-between items-center">
            <button
              type="button"
              onClick={() => setRows((all) => [...all, emptyRow()])}
              className={secondaryButton}
            >
              <Plus size={16} /> 加入產品
            </button>
            <p className="font-bold text-lg">合計 {formatMoney(total)}</p>
          </div>
        </fieldset>

        <Field label="備註">
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={inputClass}
          />
        </Field>
        <label className="flex items-center gap-2 font-medium">
          <input
            type="checkbox"
            checked={delivered}
            onChange={(e) => setDelivered(e.target.checked)}
          />
          當天已交貨（儲存時扣除產品庫存）
        </label>
        <ErrorBox error={error} />
        <button disabled={saving} className={`${primaryButton} w-full`}>
          儲存訂單
        </button>
      </form>
      {/* Outside the form, so saving a customer doesn't submit the order. */}
      {isAddingCustomer && (
        <Modal title="新增客戶" onClose={() => setIsAddingCustomer(false)}>
          {(close) => (
            <CustomerForm
              customer={null}
              onFinish={async (id) => {
                await chooseAdded(id);
                close();
              }}
            />
          )}
        </Modal>
      )}
    </>
  );
}
