import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "../api";
import { FilterButton } from "../components/FilterButton";
import { OrderForm } from "../components/OrderForm";
import { OrderList } from "../components/OrderList";
import { Card, ErrorBox, FormPage, PageHeader } from "../components/ui";
import { Order } from "../types/type";
import { useEditing } from "../utils/useEditing";

const FILTERS: { label: string; matches: (o: Order) => boolean }[] = [
  { label: "全部", matches: () => true },
  { label: "未交貨", matches: (o) => o.status === "open" },
  // Includes refunds to make, so no money is forgotten.
  { label: "未結清", matches: (o) => o.balance !== 0 },
  { label: "已取消", matches: (o) => o.status === "cancelled" },
];

export default function Orders() {
  const request = useLocation().state as {
    create?: boolean;
    filter?: string;
  } | null;
  const navigate = useNavigate();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState(request?.filter ?? "全部");
  const { editing, open, close, leave, markDirty } = useEditing<Order | "new">(
    "new",
    request?.create ? "new" : null,
  );

  const load = useCallback(async () => {
    try {
      setOrders(await api.listOrders());
      setError(null);
    } catch (e) {
      setError(`無法讀取訂單: ${e}`);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  // Forget the request, or going back in the history would open the form again.
  useEffect(() => {
    if (request?.create) navigate(".", { replace: true });
  }, [request, navigate]);

  if (editing) {
    return (
      <FormPage
        title={editing === "new" ? "新增訂單" : `編輯訂單 #${editing.id}`}
        onBack={leave}
      >
        <div onChange={markDirty}>
          <OrderForm
            order={editing === "new" ? null : editing}
            onFinish={() => {
              close();
              load();
            }}
          />
        </div>
      </FormPage>
    );
  }

  const matches = FILTERS.find((f) => f.label === filter)!.matches;
  return (
    <div className="space-y-6">
      <PageHeader
        title="訂單"
        subtitle="交貨與收款分開記錄"
        addLabel="新增訂單"
        onAdd={() => open("new")}
      />
      <div className="flex gap-4">
        {FILTERS.map(({ label }) => (
          <FilterButton
            key={label}
            label={label}
            isActive={filter === label}
            onClick={() => setFilter(label)}
          />
        ))}
      </div>
      <ErrorBox error={error} />
      {!loading && (
        <Card>
          <OrderList
            orders={orders.filter(matches)}
            onEdit={open}
            onChange={load}
          />
        </Card>
      )}
    </div>
  );
}
