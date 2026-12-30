import { useState } from "react";
import { api } from "../api";
import { Lot } from "../types/type";
import { formatMoney } from "../utils/format";
import { ExpiryLabel } from "./ExpiryLabel";
import { Card, Empty, ErrorBox, secondaryButton } from "./ui";
import { formatAmount } from "../utils/units";

/** What is left of each purchase, the first to expire first. */
export function LotTable({
  lots,
  onChange,
}: {
  lots: Lot[];
  onChange: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const discard = async (lot: Lot) => {
    const amount = `${lot.material_name} ${formatAmount(lot.qty_remaining, lot)}`;
    if (!(await window.confirm(`確定要報廢 ${amount} 嗎？會從庫存扣除。`)))
      return;
    setError(null);
    try {
      await api.discardLot(lot.id);
      onChange();
    } catch (e) {
      setError(`報廢失敗: ${e}`);
    }
  };
  return (
    <Card title="在庫進貨與有效期限">
      <ErrorBox error={error} />
      {lots.length === 0 ? (
        <Empty>以「進貨」入庫並填寫有效期限後，會顯示在這裡。</Empty>
      ) : (
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-stone-200 text-soap-accent whitespace-nowrap">
              <th className="px-6 py-3">原料</th>
              <th className="px-4 py-3">有效期限</th>
              <th className="px-4 py-3 text-right">剩餘</th>
              <th className="px-4 py-3">進貨</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {lots.map((l) => (
              <tr key={l.id}>
                <td className="px-6 py-3 font-bold">{l.material_name}</td>
                <td className="px-4 py-3">
                  <ExpiryLabel expiresOn={l.expires_on} />
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {formatAmount(l.qty_remaining, l)}
                </td>
                <td className="px-4 py-3 text-soap-accent">
                  {[
                    l.received_on,
                    l.supplier_name,
                    l.total_cost !== null && formatMoney(l.total_cost),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    className={`${secondaryButton} inline-flex whitespace-nowrap`}
                    onClick={() => discard(l)}
                  >
                    報廢
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
