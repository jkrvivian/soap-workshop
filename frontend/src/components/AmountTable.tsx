import { formatQty } from "../utils/format";
import { Need, shortages } from "../utils/production";
import { inputClass } from "./ui";

/** Editable amounts next to the stock, with a warning for anything short. */
export function AmountTable({
  needs,
  values,
  onChange,
}: {
  needs: Need[];
  values: Record<number, string>;
  onChange: (materialId: number, value: string) => void;
}) {
  return (
    <table className="w-full text-left text-sm">
      <thead>
        <tr className="text-soap-accent border-b border-stone-200">
          <th className="py-2">原料</th>
          <th className="py-2 w-36">用量</th>
          <th className="py-2 pl-4">使用後庫存</th>
        </tr>
      </thead>
      <tbody>
        {needs.map((need) => {
          const quantity = Number(values[need.material_id]);
          const short = shortages([{ ...need, quantity }])[0];
          return (
            <tr key={need.material_id} className="border-b border-stone-100">
              <td className="py-2 font-medium">{need.material_name}</td>
              <td className="py-2">
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    aria-label={`${need.material_name}用量`}
                    value={values[need.material_id]}
                    onChange={(e) => onChange(need.material_id, e.target.value)}
                    className={`${inputClass} text-right`}
                  />
                  {need.unit}
                </div>
              </td>
              <td className="py-2 pl-4">
                {short ? (
                  <span className="text-red-600 font-bold">
                    還缺 {formatQty(short.missing, short.unit)}
                  </span>
                ) : (
                  <span className="text-soap-accent">
                    {formatQty(need.current_stock)} →{" "}
                    {formatQty(need.current_stock - quantity, need.unit)}
                  </span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
