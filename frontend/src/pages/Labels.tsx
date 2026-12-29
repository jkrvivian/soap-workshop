import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import {
  ErrorBox,
  Field,
  inputClass,
  primaryButton,
  secondaryButton,
} from "../components/ui";
import { Batch } from "../types/type";

const MAX_LABELS = 200;

/** Labels for the bars of one batch, three across on A4. */
export default function Labels() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const [batch, setBatch] = useState<Batch | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copies, setCopies] = useState("1");
  const [weight, setWeight] = useState("");
  const [bestBefore, setBestBefore] = useState("");
  const [showIngredients, setShowIngredients] = useState(true);

  useEffect(() => {
    api.listBatches().then(
      (all) => {
        const found = all.find((b) => b.id === id);
        if (!found) return setError("查無此批次");
        setBatch(found);
        setCopies(
          String(Math.min(MAX_LABELS, found.actual_qty ?? found.planned_qty)),
        );
      },
      (e) => setError(`無法讀取批次: ${e}`),
    );
  }, [id]);

  const count = Math.min(MAX_LABELS, Math.max(0, Math.floor(Number(copies))));
  const ingredients = batch?.items
    .filter((i) => i.stage === "start" && i.actual_qty)
    .sort((a, b) => b.actual_qty! - a.actual_qty!)
    .map((i) => i.material_name)
    .join("、");

  return (
    <div className="space-y-6">
      <div className="print:hidden space-y-6">
        <button
          onClick={() => navigate("/batches")}
          className="text-soap-accent hover:text-soap-stone font-medium"
        >
          ← 返回生產批次
        </button>
        <h1 className="text-2xl font-bold">列印標籤：{batch?.batch_no}</h1>
        <ErrorBox error={error} />
        <div className="grid grid-cols-3 gap-6">
          <Field label="張數" hint={`最多 ${MAX_LABELS} 張`}>
            <input
              type="number"
              min="1"
              max={MAX_LABELS}
              step="1"
              value={copies}
              onChange={(e) => setCopies(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="重量（選填）">
            <input
              placeholder="例如：100 g"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="建議使用期限（選填）">
            <input
              type="date"
              value={bestBefore}
              onChange={(e) => setBestBefore(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
        <div className="flex items-center gap-6">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={showIngredients}
              onChange={(e) => setShowIngredients(e.target.checked)}
            />
            顯示成分
          </label>
          <button
            disabled={!batch || count === 0}
            onClick={() => window.print()}
            className={primaryButton}
          >
            <Printer size={18} /> 列印
          </button>
          <button
            onClick={() => navigate("/batches")}
            className={secondaryButton}
          >
            返回
          </button>
        </div>
      </div>

      {batch && (
        <div className="grid grid-cols-3 gap-2">
          {Array.from({ length: count }, (_, i) => (
            <div
              key={i}
              data-label
              className="bg-white border border-stone-400 rounded p-3 text-xs space-y-1 break-inside-avoid"
            >
              <p className="text-sm font-bold">
                {batch.product_name} {weight}
              </p>
              <p>批號 {batch.batch_no}</p>
              <p>製作 {batch.started_on}</p>
              {bestBefore && <p>建議使用期限 {bestBefore}</p>}
              {showIngredients && <p>成分 {ingredients}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
