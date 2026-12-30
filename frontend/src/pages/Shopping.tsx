import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { api } from "../api";
import {
  Card,
  Empty,
  ErrorBox,
  PageHeader,
  secondaryButton,
} from "../components/ui";
import { formatMoney, today } from "../utils/format";
import { ShoppingItem, shoppingList } from "../utils/shopping";
import { formatAmount } from "../utils/units";

export default function Shopping() {
  const [items, setItems] = useState<ShoppingItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.listMaterials(), api.listBatches(), api.listLots()]).then(
      ([materials, batches, lots]) =>
        setItems(shoppingList(materials, batches, lots, today())),
      (e) => setError(`無法讀取採購清單: ${e}`),
    );
  }, []);

  const estimate = (i: ShoppingItem) =>
    i.toBuy * (i.material.avg_unit_cost ?? 0);

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-end">
        <PageHeader
          title="採購清單"
          subtitle="低於安全庫存，或不夠製作與包裝已排定批次的原料"
        />
        <button
          onClick={() => window.print()}
          className={`${secondaryButton} print:hidden`}
        >
          <Printer size={16} /> 列印
        </button>
      </div>
      <ErrorBox error={error} />
      {items && (
        <Card>
          {items.length === 0 ? (
            <Empty>目前不需要採購</Empty>
          ) : (
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-stone-200 text-sm text-soap-accent whitespace-nowrap">
                  <th className="px-6 py-3">原料</th>
                  <th className="px-4 py-3 text-right">現有</th>
                  <th className="px-4 py-3 text-right">批次需要</th>
                  <th className="px-4 py-3 text-right">安全庫存</th>
                  <th className="px-4 py-3 text-right">至少購買</th>
                  <th className="px-6 py-3 text-right">預估金額</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {items.map((i) => (
                  <tr key={i.material.id}>
                    <td className="px-6 py-3 font-bold">
                      {i.material.name}
                      {i.expired > 0 && (
                        <div className="text-sm font-normal text-red-600">
                          另有 {formatAmount(i.expired, i.material)} 已過期
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {formatAmount(i.usable, i.material)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {formatAmount(i.needed, i.material)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {i.material.low_stock_alert
                        ? formatAmount(i.material.low_stock_alert, i.material)
                        : "--"}
                    </td>
                    <td className="px-4 py-3 text-right font-bold">
                      {i.toBuy > 0
                        ? formatAmount(i.toBuy, i.material)
                        : "自行決定"}
                    </td>
                    <td className="px-6 py-3 text-right">
                      {estimate(i) > 0 ? formatMoney(estimate(i)) : "--"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}
    </div>
  );
}
