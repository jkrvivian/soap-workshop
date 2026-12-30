import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Archive, Edit2, Factory, Plus, Trash2 } from "lucide-react";
import { api } from "../api";
import {
  Card,
  Empty,
  ErrorBox,
  Field,
  FormPage,
  Modal,
  PageHeader,
  inputClass,
  primaryButton,
  secondaryButton,
} from "../components/ui";
import { MaterialForm } from "../components/MaterialForm";
import { Material, Product, Recipe, Stage, STAGES } from "../types/type";
import { formatMoney, formatQty, formatUnitCost } from "../utils/format";
import { batchCost, possibleBatches, shortages } from "../utils/production";
import { confirmDiscard, useShortcuts } from "../utils/useShortcuts";

export default function Recipes() {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Recipe | "new" | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const navigate = useNavigate();
  // Set when coming from a new product, to open its blank recipe once.
  const toFillIn = useRef<number | undefined>(
    useLocation().state?.fillInProductId,
  );

  const load = useCallback(async () => {
    try {
      const all = await api.listRecipes();
      setRecipes(all);
      setError(null);
      const blank = all.find(
        (r) => r.product_id === toFillIn.current && r.items.length === 0,
      );
      toFillIn.current = undefined;
      if (blank) setEditing(blank);
    } catch (e) {
      setError(`無法讀取配方: ${e}`);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const open = (recipe: Recipe | "new") => {
    setIsDirty(false);
    setEditing(recipe);
  };
  const leave = async () => {
    if (editing && (await confirmDiscard(isDirty))) setEditing(null);
  };
  useShortcuts(() => {
    if (!editing) open("new");
  }, leave);

  const archive = async (recipe: Recipe) => {
    if (
      !(await window.confirm(
        `確定要封存「${recipe.name}」嗎？既有批次的紀錄會保留。`,
      ))
    )
      return;
    try {
      await api.archiveRecipe(recipe.id);
      await load();
    } catch (e) {
      setError(`封存失敗: ${e}`);
    }
  };

  if (editing) {
    return (
      <FormPage
        title={editing === "new" ? "新增配方" : `編輯配方：${editing.name}`}
        onBack={leave}
      >
        <div onChange={() => setIsDirty(true)}>
          <RecipeForm
            recipe={editing === "new" ? null : editing}
            onFinish={() => {
              setEditing(null);
              load();
            }}
          />
        </div>
      </FormPage>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="配方"
        subtitle="每種皂的用料、產量與熟成天數"
        addLabel="新增配方"
        onAdd={() => open("new")}
      />
      <ErrorBox error={error} />
      {!loading && recipes.length === 0 && (
        <Card>
          <Empty>還沒有配方。新增產品時會自動建立一份。</Empty>
        </Card>
      )}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {recipes.map((recipe) => {
          const possible = possibleBatches(recipe.items);
          const { cost, isComplete } = batchCost(recipe.items);
          const missing = shortages(recipe.items, possible + 1);
          const isBlank = recipe.items.length === 0;
          return (
            <Card
              key={recipe.id}
              title={
                <span className="flex justify-between">
                  {recipe.name}
                  <span className="text-sm font-normal text-soap-accent">
                    第 {recipe.version} 版
                  </span>
                </span>
              }
            >
              <div className="p-6 space-y-4 text-sm">
                <p>
                  製作 {recipe.product_name}{" "}
                  {formatQty(recipe.yield_qty, recipe.product_unit)}，熟成{" "}
                  {recipe.cure_days} 天
                </p>
                <ul className="divide-y divide-stone-100">
                  {recipe.items.map((i) => (
                    <li
                      key={`${i.material_id}-${i.stage}`}
                      className="flex justify-between py-1.5"
                    >
                      <span>
                        {i.material_name}
                        {i.stage === "finish" && (
                          <span className="text-soap-accent">（包裝）</span>
                        )}
                      </span>
                      <span className="font-mono">
                        {formatQty(i.quantity, i.unit)}
                      </span>
                    </li>
                  ))}
                </ul>
                {isBlank ? (
                  <p className="text-amber-800 font-bold">
                    尚未填寫用料，填好後才能製作
                  </p>
                ) : (
                  <>
                    <p>
                      {cost > 0
                        ? `預估原料成本 ${formatMoney(cost)}，每${recipe.product_unit} ${formatUnitCost(cost / recipe.yield_qty)}${isComplete ? "" : "（部分原料沒有進貨金額）"}`
                        : "記錄進貨金額後，會在這裡估算成本"}
                    </p>
                    <p
                      className={
                        possible === 0
                          ? "text-red-600 font-bold"
                          : "text-soap-accent"
                      }
                    >
                      庫存足夠製作 {possible} 批
                      {missing.length > 0 &&
                        `；下一批還缺 ${missing.map((m) => `${m.material_name} ${formatQty(m.missing, m.unit)}`).join("、")}`}
                    </p>
                  </>
                )}
                {recipe.note && (
                  <p className="text-soap-accent whitespace-pre-wrap">
                    {recipe.note}
                  </p>
                )}
                <div className="flex gap-2">
                  {!isBlank && (
                    <button
                      className={secondaryButton}
                      onClick={() =>
                        navigate("/batches", { state: { recipeId: recipe.id } })
                      }
                    >
                      <Factory size={16} /> 製作
                    </button>
                  )}
                  <button
                    className={secondaryButton}
                    onClick={() => open(recipe)}
                  >
                    <Edit2 size={16} /> {isBlank ? "填寫用料" : "編輯"}
                  </button>
                  <button
                    className={secondaryButton}
                    onClick={() => archive(recipe)}
                  >
                    <Archive size={16} /> 封存
                  </button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

interface Row {
  key: number;
  material_id: string;
  stage: Stage;
  quantity: string;
}

const NEW_MATERIAL = "new";

let nextKey = 0;
const emptyRow = (): Row => ({
  key: nextKey++,
  material_id: "",
  stage: "start",
  quantity: "",
});

function RecipeForm({
  recipe,
  onFinish,
}: {
  recipe: Recipe | null;
  onFinish: () => void;
}) {
  const [materials, setMaterials] = useState<Material[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productId, setProductId] = useState(
    recipe ? String(recipe.product_id) : "",
  );
  const [name, setName] = useState(recipe?.name ?? "");
  const [yieldQty, setYieldQty] = useState(String(recipe?.yield_qty ?? ""));
  const [cureDays, setCureDays] = useState(String(recipe?.cure_days ?? 42));
  const [note, setNote] = useState(recipe?.note ?? "");
  const [rows, setRows] = useState<Row[]>(() =>
    recipe?.items.length
      ? recipe.items.map((i) => ({
          key: nextKey++,
          material_id: String(i.material_id),
          stage: i.stage,
          quantity: String(i.quantity),
        }))
      : [emptyRow()],
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // The row that is waiting for a new material.
  const [addingFor, setAddingFor] = useState<number | null>(null);

  useEffect(() => {
    Promise.all([api.listMaterials(), api.listProducts()]).then(
      ([m, p]) => {
        setMaterials(m);
        setProducts(p);
      },
      (e) => setError(`無法讀取原料與產品: ${e}`),
    );
  }, []);

  const change = (key: number, update: Partial<Row>) =>
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...update } : r)));

  const chooseMaterial = (key: number, id: string, from = materials) => {
    const material = from.find((m) => String(m.id) === id);
    change(key, {
      material_id: id,
      stage: material?.category === "包裝材料" ? "finish" : "start",
    });
  };

  const chooseAdded = async (key: number, id: number) => {
    try {
      const all = await api.listMaterials();
      setMaterials(all);
      chooseMaterial(key, String(id), all);
    } catch (e) {
      setError(`無法讀取原料: ${e}`);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.saveRecipe(recipe?.id ?? null, {
        product_id: Number(productId),
        name,
        yield_qty: Number(yieldQty),
        cure_days: Number(cureDays),
        note: note || null,
        items: rows.map((r) => ({
          material_id: Number(r.material_id),
          stage: r.stage,
          quantity: Number(r.quantity),
        })),
      });
      onFinish();
    } catch (err) {
      setError(`儲存失敗: ${err}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <form onSubmit={submit} className="space-y-6">
        <div className="grid grid-cols-2 gap-6">
          <Field label="製作的產品">
            <select
              required
              // Shown once the options exist, or the saved choice would be lost.
              value={products.length ? productId : ""}
              onChange={(e) => {
                const product = products.find(
                  (p) => String(p.id) === e.target.value,
                );
                setProductId(e.target.value);
                if (product && !name) setName(product.name);
              }}
              className={inputClass}
            >
              <option value="">請選擇</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="配方名稱">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field
            label={`每批產量（${products.find((p) => String(p.id) === productId)?.unit ?? "請先選產品"}）`}
          >
            <input
              type="number"
              min="1"
              step="1"
              required
              value={yieldQty}
              onChange={(e) => setYieldQty(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="熟成時間（天）">
            <input
              type="number"
              min="0"
              max="730"
              step="1"
              required
              value={cureDays}
              onChange={(e) => setCureDays(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-bold mb-2">每批用料</legend>
          <div className="flex gap-2 text-xs text-soap-accent" aria-hidden>
            <span className="flex-1">原料</span>
            <span className="w-32">用量</span>
            <span className="w-10">單位</span>
            <span className="w-40">何時扣庫存</span>
            <span className="w-8" />
          </div>
          {rows.map((row) => {
            const material = materials.find(
              (m) => String(m.id) === row.material_id,
            );
            return (
              <div key={row.key} className="flex gap-2 items-center">
                <select
                  required
                  aria-label="原料"
                  value={materials.length ? row.material_id : ""}
                  onChange={(e) =>
                    e.target.value === NEW_MATERIAL
                      ? setAddingFor(row.key)
                      : chooseMaterial(row.key, e.target.value)
                  }
                  className={`${inputClass} flex-1 min-w-0`}
                >
                  <option value="">選擇原料</option>
                  <option value={NEW_MATERIAL}>＋ 新增原料…</option>
                  {materials.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}（{m.unit}）
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  aria-label="用量"
                  value={row.quantity}
                  onChange={(e) =>
                    change(row.key, { quantity: e.target.value })
                  }
                  className={`${inputClass} w-32! shrink-0 text-right`}
                />
                <span className="w-10 text-sm shrink-0">
                  {material?.unit ?? "--"}
                </span>
                <select
                  aria-label="何時扣庫存"
                  value={row.stage}
                  onChange={(e) =>
                    change(row.key, { stage: e.target.value as Stage })
                  }
                  className={`${inputClass} w-40! shrink-0`}
                >
                  {Object.entries(STAGES).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-label="移除原料"
                  disabled={rows.length === 1}
                  onClick={() =>
                    setRows((all) => all.filter((r) => r.key !== row.key))
                  }
                  className="p-2 rounded-full hover:bg-soap-beige disabled:opacity-30"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => setRows((all) => [...all, emptyRow()])}
            className={secondaryButton}
          >
            <Plus size={16} /> 加入原料
          </button>
          <p className="text-xs text-soap-accent">
            油品、氫氧化鈉、精油等選「開始製作時」；包裝紙、貼紙等選「完成包裝時」，熟成後按「完成入庫」才會扣除。單位沿用原料的設定。氫氧化鈉用量請以可靠的鹼量計算工具確認。
          </p>
        </fieldset>

        <Field label="備註">
          <textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={inputClass}
          />
        </Field>
        <ErrorBox error={error} />
        <button disabled={saving} className={`${primaryButton} w-full`}>
          儲存配方
        </button>
      </form>
      {/* Outside the form, so saving a material doesn't submit the recipe. */}
      {addingFor !== null && (
        <Modal title="新增原料" onClose={() => setAddingFor(null)}>
          {(close) => (
            <MaterialForm
              viewMode="add"
              item={null}
              onFinish={async (id) => {
                if (id !== undefined) await chooseAdded(addingFor, id);
                close();
              }}
            />
          )}
        </Modal>
      )}
    </>
  );
}
