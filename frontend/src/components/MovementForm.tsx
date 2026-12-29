import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AlertTriangle } from "lucide-react";
import {
  Material,
  Product,
  MovementActionType,
  MOVEMENT_ACTION_LIST,
  quantityStep,
} from "../types/type";

interface MovementFormProps {
  item: Material | Product;
  itemType: "material" | "product";
  onFinish: () => void;
}

export function MovementForm({ item, itemType, onFinish }: MovementFormProps) {
  const [mType, setMType] = useState<MovementActionType>("in");
  const [qtyText, setQtyText] = useState("");
  const [note, setNote] = useState("");

  const qty = Number(qtyText);
  const exceedsStock = mType === "out" && qty > item.current_stock;
  const isValid =
    qtyText !== "" && !exceedsStock && (mType === "adj" ? qty >= 0 : qty > 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await invoke("add_inventory", {
        req: {
          item_id: item.id,
          item_type: itemType,
          change_amount: qty,
          action_type: mType,
          note: note || null,
        },
      });
      onFinish();
    } catch (err) {
      alert(`異動失敗: ${err}`);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      <div className="flex bg-stone-100 p-1.5 rounded-xl">
        {MOVEMENT_ACTION_LIST.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setMType(t)}
            className={`flex-1 py-2.5 rounded-lg text-sm font-bold transition-all ${mType === t ? "bg-white shadow-sm text-soap-wood" : "text-stone-400 hover:text-stone-600"}`}
          >
            {t === "in" && "入庫 (+)"} {t === "out" && "出庫 (-)"}{" "}
            {t === "adj" && "校準"}
          </button>
        ))}
      </div>

      <div className="space-y-2 text-center">
        <label className="block text-sm font-bold text-soap-accent uppercase tracking-widest">
          {mType === "adj" ? "校準後庫存" : "異動數量"} ({item.unit})
        </label>
        <input
          type="number"
          min="0"
          step={quantityStep(item.unit)}
          required
          value={qtyText}
          onChange={(e) => setQtyText(e.target.value)}
          className={`w-full text-center text-4xl font-mono font-bold bg-transparent border border-stone-200 rounded-lg focus:ring-0 ${exceedsStock ? "text-red-500" : "text-soap-stone"}`}
          placeholder="0"
          autoFocus
        />
        <p className="text-sm text-soap-accent">
          現有庫存：{item.current_stock} {item.unit}
        </p>
        {exceedsStock && (
          <p className="text-red-500 text-sm font-bold flex items-center justify-center gap-1 italic">
            <AlertTriangle size={14} /> 警告：出庫數量超過現有庫存！
          </p>
        )}
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-bold text-soap-stone">
          異動原因
        </label>
        <textarea
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="w-full border border-stone-200 rounded-lg"
          placeholder="例如：進貨、製作使用、盤點修正..."
        />
      </div>

      <button
        disabled={!isValid}
        className="w-full bg-soap-stone text-white py-4 rounded-2xl font-bold shadow-lg hover:opacity-90 disabled:opacity-20 disabled:grayscale transition-all text-lg"
      >
        確認並更新庫存
      </button>
    </form>
  );
}
