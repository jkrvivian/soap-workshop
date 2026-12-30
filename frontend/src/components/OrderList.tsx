import { useState } from "react";
import { api } from "../api";
import { Order, ORDER_STATUS } from "../types/type";
import { formatMoney, today } from "../utils/format";
import { useSave } from "../utils/useSave";
import {
  Empty,
  ErrorBox,
  Field,
  inputClass,
  primaryButton,
  secondaryButton,
} from "./ui";

function paymentLabel(order: Order): { text: string; style: string } {
  if (order.status === "cancelled")
    return order.balance < 0
      ? {
          text: `待退款 ${formatMoney(-order.balance)}`,
          style: "text-red-600 bg-red-50",
        }
      : { text: "", style: "" };
  if (order.balance === 0)
    return { text: "已付款", style: "text-green-700 bg-green-50" };
  return {
    text: `${order.paid > 0 ? "部分付款，未付" : "未付"} ${formatMoney(order.balance)}`,
    style: "text-orange-700 bg-orange-50",
  };
}

/** Orders with everything that can be done to them, for any page. */
export function OrderList({
  orders,
  showCustomer = true,
  onEdit,
  onChange,
}: {
  orders: Order[];
  showCustomer?: boolean;
  onEdit: (order: Order) => void;
  onChange: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState<{
    id: number;
    kind: "deliver" | "pay" | "refund";
  } | null>(null);

  const run = async (question: string, command: () => Promise<unknown>) => {
    if (!(await window.confirm(question))) return;
    setError(null);
    try {
      await command();
      onChange();
    } catch (e) {
      setError(`操作失敗: ${e}`);
    }
  };
  const cancel = (o: Order) =>
    run(
      [
        "確定要取消這筆訂單嗎？",
        o.status === "delivered" && "已交貨的產品會加回庫存。",
        o.paid > 0 &&
          `已收的 ${formatMoney(o.paid)} 需要退款，接著請記錄退款。`,
      ]
        .filter(Boolean)
        .join("\n"),
      async () => {
        await api.cancelOrder(o.id);
        if (o.paid > 0) setAction({ id: o.id, kind: "refund" });
      },
    );
  const finish = () => {
    setAction(null);
    onChange();
  };

  if (orders.length === 0) return <Empty>沒有訂單</Empty>;
  return (
    <>
      <ErrorBox error={error} />
      <ul className="divide-y divide-stone-100">
        {orders.map((o) => {
          const payment = paymentLabel(o);
          return (
            <li key={o.id} className="px-6 py-4 space-y-3">
              <div className="flex items-start gap-4">
                <div className="flex-1 min-w-0">
                  <p>
                    <span className="font-mono text-soap-accent">
                      {o.order_date}
                    </span>{" "}
                    {showCustomer && (
                      <span className="font-bold">
                        {o.customer_name ?? "現場客人"}
                      </span>
                    )}{" "}
                    <span className="text-sm text-soap-accent">
                      #{o.id} {o.channel}
                    </span>
                  </p>
                  <p className={o.status === "cancelled" ? "line-through" : ""}>
                    {o.items
                      .map((i) => `${i.product_name} ×${i.quantity}`)
                      .join("、")}
                  </p>
                  {o.note && (
                    <p className="text-sm text-soap-accent whitespace-pre-wrap">
                      {o.note}
                    </p>
                  )}
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <p className="font-bold">{formatMoney(o.total)}</p>
                  <p className="text-xs font-bold">
                    <span className="px-2 py-1 rounded bg-stone-100">
                      {ORDER_STATUS[o.status]}
                      {o.status === "delivered" && ` ${o.delivered_on}`}
                    </span>{" "}
                    {payment.text && (
                      <span className={`px-2 py-1 rounded ${payment.style}`}>
                        {payment.text}
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {o.payments.length > 0 && (
                <ul className="text-sm text-soap-accent">
                  {o.payments.map((p) => (
                    <li key={p.id}>
                      {p.paid_on} {p.amount < 0 ? "退款" : "收款"}{" "}
                      {formatMoney(Math.abs(p.amount))}{" "}
                      {[p.method, p.note].filter(Boolean).join(" · ")}
                      <button
                        className="ml-2 underline hover:text-soap-stone"
                        onClick={() =>
                          run("確定要刪除這筆輸入錯誤的紀錄嗎？", () =>
                            api.voidPayment(p.id),
                          )
                        }
                      >
                        刪除
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {/* The refund form waits until the cancelled order is loaded. */}
              {action?.id === o.id &&
              (action.kind !== "refund" || o.balance < 0) ? (
                action.kind === "deliver" ? (
                  <DeliverForm
                    order={o}
                    onCancel={() => setAction(null)}
                    onFinish={finish}
                  />
                ) : (
                  <PaymentForm
                    order={o}
                    onCancel={() => setAction(null)}
                    onFinish={finish}
                  />
                )
              ) : (
                <div className="flex gap-2">
                  {o.status === "open" && (
                    <>
                      <button
                        className={secondaryButton}
                        onClick={() => setAction({ id: o.id, kind: "deliver" })}
                      >
                        交貨
                      </button>
                      <button
                        className={secondaryButton}
                        onClick={() => onEdit(o)}
                      >
                        編輯
                      </button>
                    </>
                  )}
                  {o.balance !== 0 && (
                    <button
                      className={secondaryButton}
                      onClick={() => setAction({ id: o.id, kind: "pay" })}
                    >
                      {o.balance < 0 ? "記錄退款" : "記錄收款"}
                    </button>
                  )}
                  {o.status !== "cancelled" && (
                    <button
                      className={secondaryButton}
                      onClick={() => cancel(o)}
                    >
                      {o.paid > 0 ? "取消並退款" : "取消訂單"}
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

interface ActionProps {
  order: Order;
  onCancel: () => void;
  onFinish: () => void;
}

function DeliverForm({ order, onCancel, onFinish }: ActionProps) {
  const [day, setDay] = useState(today());
  const { saving, error, save } = useSave(onFinish);
  return (
    <form
      className="bg-soap-beige rounded-lg p-4 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save(() => api.deliverOrder(order.id, day));
      }}
    >
      <Field label="交貨日期" hint="儲存後會扣除產品庫存" className="max-w-xs">
        <input
          type="date"
          required
          max={today()}
          value={day}
          onChange={(e) => setDay(e.target.value)}
          className={inputClass}
        />
      </Field>
      <ErrorBox error={error} />
      <div className="flex gap-2">
        <button disabled={saving} className={primaryButton}>
          確認交貨
        </button>
        <button type="button" onClick={onCancel} className={secondaryButton}>
          返回
        </button>
      </div>
    </form>
  );
}

function PaymentForm({ order, onCancel, onFinish }: ActionProps) {
  const due = Math.abs(order.balance);
  const [amount, setAmount] = useState(String(due));
  const [day, setDay] = useState(today());
  const [method, setMethod] = useState("");
  const { saving, error, save } = useSave(onFinish);
  return (
    <form
      className="bg-soap-beige rounded-lg p-4 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save(() =>
          api.addPayment({
            order_id: order.id,
            paid_on: day,
            amount: Number(amount),
            method: method || null,
            note: null,
          }),
        );
      }}
    >
      <div className="grid grid-cols-3 gap-4">
        <Field label={order.balance < 0 ? "退款金額" : "收款金額"}>
          <input
            type="number"
            min="1"
            max={due}
            step="1"
            required
            autoFocus
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="日期">
          <input
            type="date"
            required
            max={today()}
            value={day}
            onChange={(e) => setDay(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="方式">
          <input
            list="payment-methods"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className={inputClass}
          />
          <datalist id="payment-methods">
            {["現金", "轉帳", "LINE Pay"].map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </Field>
      </div>
      <ErrorBox error={error} />
      <div className="flex gap-2">
        <button disabled={saving} className={primaryButton}>
          {order.balance < 0 ? "確認退款" : "確認收款"}
        </button>
        <button type="button" onClick={onCancel} className={secondaryButton}>
          返回
        </button>
      </div>
    </form>
  );
}
