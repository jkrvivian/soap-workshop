import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "../api";
import { AmountTable } from "../components/AmountTable";
import { CuringBar } from "../components/CuringBar";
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
import { Batch, BATCH_STATUS, Ingredient, Recipe, Stage } from "../types/type";
import { formatMoney, formatQty, formatUnitCost, today } from "../utils/format";
import { Need, scale, shortages } from "../utils/production";
import { useSave } from "../utils/useSave";
import { confirmDiscard, useShortcuts } from "../utils/useShortcuts";

type View =
  | { mode: "create"; recipeId?: number }
  | { mode: "start" | "finish" | "fail"; batch: Batch };

const TITLES = { start: "開始製作", finish: "完成入庫", fail: "記錄失敗" };

export default function Batches() {
  const request = useLocation().state as {
    create?: boolean;
    recipeId?: number;
  } | null;
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View | null>(
    request?.create || request?.recipeId
      ? { mode: "create", recipeId: request.recipeId }
      : null,
  );
  const [isDirty, setIsDirty] = useState(false);

  const load = useCallback(async () => {
    try {
      setBatches(await api.listBatches());
      setError(null);
    } catch (e) {
      setError(`無法讀取批次: ${e}`);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const open = (next: View) => {
    setIsDirty(false);
    setView(next);
  };
  const leave = async () => {
    if (view && (await confirmDiscard(isDirty))) setView(null);
  };
  useShortcuts(() => {
    if (!view) open({ mode: "create" });
  }, leave);
  const finish = () => {
    setView(null);
    load();
  };

  const cancel = async (batch: Batch) => {
    if (
      !(await window.confirm(`確定要取消「${batch.product_name}」的計畫嗎？`))
    )
      return;
    try {
      await api.cancelBatch(batch.id);
      await load();
    } catch (e) {
      setError(`取消失敗: ${e}`);
    }
  };

  if (view) {
    return (
      <FormPage
        title={
          view.mode === "create"
            ? "新增批次"
            : `${TITLES[view.mode]}：${view.batch.batch_no ?? ""} ${view.batch.product_name}`
        }
        onBack={leave}
      >
        <div onChange={() => setIsDirty(true)}>
          {view.mode === "create" && (
            <CreateForm recipeId={view.recipeId} onFinish={finish} />
          )}
          {view.mode === "start" && (
            <StartForm batch={view.batch} onFinish={finish} />
          )}
          {view.mode === "finish" && (
            <FinishForm batch={view.batch} onFinish={finish} />
          )}
          {view.mode === "fail" && (
            <FailForm batch={view.batch} onFinish={finish} />
          )}
        </div>
      </FormPage>
    );
  }

  const day = today();
  const isReady = (b: Batch) => b.status === "curing" && b.ready_on! <= day;
  const ready = batches.filter(isReady);
  const curing = batches.filter((b) => b.status === "curing" && !isReady(b));
  const planned = batches.filter((b) => b.status === "planned");
  const ended = batches.filter(
    (b) => !["curing", "planned"].includes(b.status),
  );

  const finishButton = (batch: Batch, className = secondaryButton) => (
    <button
      className={className}
      onClick={() => open({ mode: "finish", batch })}
    >
      完成入庫
    </button>
  );
  const failButton = (batch: Batch) => (
    <button
      className={secondaryButton}
      onClick={() => open({ mode: "fail", batch })}
    >
      記錄失敗
    </button>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="生產批次"
        subtitle="從製作、熟成到入庫"
        addLabel="新增批次"
        onAdd={() => open({ mode: "create" })}
      />
      <ErrorBox error={error} />
      {!loading && batches.length === 0 && (
        <Card>
          <Empty>還沒有批次。建立配方後，就能從這裡開始製作。</Empty>
        </Card>
      )}

      {ready.length > 0 && (
        <Card title="可入庫">
          {ready.map((b) => (
            <BatchRow key={b.id} batch={b}>
              {failButton(b)}
              {finishButton(b, primaryButton)}
            </BatchRow>
          ))}
        </Card>
      )}
      {curing.length > 0 && (
        <Card title="熟成中">
          {curing.map((b) => (
            <BatchRow key={b.id} batch={b}>
              {failButton(b)}
              {finishButton(b)}
            </BatchRow>
          ))}
        </Card>
      )}
      {planned.length > 0 && (
        <Card title="計畫中">
          {planned.map((b) => (
            <BatchRow key={b.id} batch={b}>
              <button className={secondaryButton} onClick={() => cancel(b)}>
                取消計畫
              </button>
              <button
                className={primaryButton}
                onClick={() => open({ mode: "start", batch: b })}
              >
                開始製作
              </button>
            </BatchRow>
          ))}
        </Card>
      )}
      {ended.length > 0 && (
        <Card title="已結束">
          {ended.map((b) => (
            <BatchRow key={b.id} batch={b} />
          ))}
        </Card>
      )}
    </div>
  );
}

function BatchRow({
  batch: b,
  children,
}: {
  batch: Batch;
  children?: React.ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <details className="border-b border-stone-100 last:border-0">
      <summary className="px-6 py-4 flex items-center gap-4 cursor-pointer hover:bg-stone-50">
        <span className="font-mono font-bold w-28 shrink-0">
          {b.batch_no ?? "尚未編號"}
        </span>
        <span className="flex-1 min-w-0">
          <span className="font-bold">{b.product_name}</span>{" "}
          <span className="text-soap-accent">
            {formatQty(b.actual_qty ?? b.planned_qty, b.product_unit)}
          </span>
          {b.status === "curing" && <CuringBar batch={b} />}
          {!["curing", "planned"].includes(b.status) && (
            <span className="block text-sm text-soap-accent">
              {BATCH_STATUS[b.status]}
              {b.end_reason && `：${b.end_reason}`}
            </span>
          )}
        </span>
        {/* Buttons must not also open the row. */}
        <span
          className="flex gap-2 shrink-0"
          onClick={(e) => e.preventDefault()}
        >
          {children}
        </span>
      </summary>
      <div className="px-6 pb-4 text-sm space-y-2">
        <p className="text-soap-accent">
          配方：{b.recipe_name} 第 {b.recipe_version} 版
          {b.started_on && `　製作：${b.started_on}`}
          {b.ready_on && `　熟成至：${b.ready_on}`}
        </p>
        <ul>
          {b.items.map((i) => (
            <li key={`${i.material_id}-${i.stage}`}>
              {i.material_name}{" "}
              {formatQty(i.actual_qty ?? i.planned_qty, i.unit)}
              {i.actual_qty === null && (
                <span className="text-soap-accent">（預計）</span>
              )}
            </li>
          ))}
        </ul>
        {b.started_on && (
          <p>
            {b.cost > 0
              ? `原料成本 ${formatMoney(b.cost)}，每${b.product_unit} ${formatUnitCost(b.cost / (b.actual_qty ?? b.planned_qty))}${b.actual_qty === null ? "（預估）" : ""}${b.is_cost_complete ? "" : "（部分原料沒有進貨金額）"}`
              : "原料沒有進貨金額，無法計算成本"}
          </p>
        )}
        {b.note && <p className="whitespace-pre-wrap">{b.note}</p>}
        {["curing", "finished"].includes(b.status) && (
          <button
            className={secondaryButton}
            onClick={() => navigate(`/batches/${b.id}/labels`)}
          >
            列印標籤
          </button>
        )}
      </div>
    </details>
  );
}

const texts = (needs: Need[]) =>
  Object.fromEntries(needs.map((n) => [n.material_id, String(n.quantity)]));

const toIngredients = (
  needs: Need[],
  values: Record<number, string>,
  stage: Stage,
): Ingredient[] =>
  needs.map((n) => ({
    material_id: n.material_id,
    stage,
    quantity: Number(values[n.material_id]),
  }));

const isShort = (needs: Need[], values: Record<number, string>) =>
  shortages(
    needs.map((n) => ({ ...n, quantity: Number(values[n.material_id]) })),
  ).length > 0;

function CreateForm({
  recipeId,
  onFinish,
}: {
  recipeId?: number;
  onFinish: () => void;
}) {
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [bars, setBars] = useState("");
  const [oilWeight, setOilWeight] = useState("");
  const [values, setValues] = useState<Record<number, string>>({});
  const [startedOn, setStartedOn] = useState(today());
  const [note, setNote] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const { saving, error, save } = useSave(onFinish);

  const oilPerBatch = (r: Recipe) =>
    r.items
      .filter((i) => i.category === "油品" && i.stage === "start")
      .reduce((sum, i) => sum + i.quantity, 0);

  const resize = (r: Recipe, factor: number) =>
    setValues(
      texts(
        r.items
          .filter((i) => i.stage === "start")
          .map((i) => ({ ...i, quantity: scale(i.quantity, factor, i.unit) })),
      ),
    );

  const choose = (r: Recipe | null) => {
    setRecipe(r);
    if (!r) return;
    setBars(String(r.yield_qty));
    setOilWeight(String(oilPerBatch(r)));
    resize(r, 1);
  };

  useEffect(() => {
    api.listRecipes().then(
      (saved) => {
        // Blank ones can't be made until their ingredients are filled in.
        const all = saved.filter((r) => r.items.length > 0);
        setRecipes(all);
        choose(all.find((r) => r.id === recipeId) ?? null);
      },
      (e) => setLoadError(`無法讀取配方: ${e}`),
    );
  }, [recipeId]);

  const changeBars = (text: string) => {
    setBars(text);
    if (!recipe || !(Number(text) > 0)) return;
    const factor = Number(text) / recipe.yield_qty;
    setOilWeight(String(scale(oilPerBatch(recipe), factor, "g")));
    resize(recipe, factor);
  };

  const changeOil = (text: string) => {
    setOilWeight(text);
    if (!recipe || !(Number(text) > 0)) return;
    const factor = Number(text) / oilPerBatch(recipe);
    setBars(String(Math.max(1, Math.round(recipe.yield_qty * factor))));
    resize(recipe, factor);
  };

  const start = recipe?.items.filter((i) => i.stage === "start") ?? [];
  const packing = recipe?.items.filter((i) => i.stage === "finish") ?? [];

  const submit = (startNow: boolean) =>
    save(() =>
      api.createBatch({
        recipe_id: recipe!.id,
        planned_qty: Number(bars),
        items: [
          ...toIngredients(start, values, "start"),
          ...packing.map((i) => ({
            material_id: i.material_id,
            stage: i.stage,
            quantity: scale(
              i.quantity,
              Number(bars) / recipe!.yield_qty,
              i.unit,
            ),
          })),
        ],
        note: note || null,
        started_on: startNow ? startedOn : null,
      }),
    );

  if (recipes?.length === 0)
    return <Empty>還沒有可製作的配方，請先到「配方」頁新增或填寫用料。</Empty>;

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        const button = (e.nativeEvent as SubmitEvent)
          .submitter as HTMLButtonElement | null;
        submit(button?.value !== "plan");
      }}
    >
      <ErrorBox error={loadError} />
      <Field label="配方">
        <select
          required
          value={recipe?.id ?? ""}
          onChange={(e) =>
            choose(
              recipes?.find((r) => String(r.id) === e.target.value) ?? null,
            )
          }
          className={inputClass}
        >
          <option value="">請選擇</option>
          {recipes?.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}（{r.product_name}）
            </option>
          ))}
        </select>
      </Field>
      {recipe && (
        <>
          <div className="grid grid-cols-3 gap-6">
            <Field label={`預計產量 (${recipe.product_unit})`}>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={bars}
                onChange={(e) => changeBars(e.target.value)}
                className={inputClass}
              />
            </Field>
            {oilPerBatch(recipe) > 0 && (
              <Field label="或以總油重計算 (g)">
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={oilWeight}
                  onChange={(e) => changeOil(e.target.value)}
                  className={inputClass}
                />
              </Field>
            )}
            <Field label="製作日期">
              <input
                type="date"
                required
                max={today()}
                value={startedOn}
                onChange={(e) => setStartedOn(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <AmountTable
            needs={start}
            values={values}
            onChange={(id, value) =>
              setValues((all) => ({ ...all, [id]: value }))
            }
          />
          {packing.length > 0 && (
            <p className="text-sm text-soap-accent">
              完成入庫時才扣除：
              {packing.map((i) => i.material_name).join("、")}
            </p>
          )}
          <Field label="備註">
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={inputClass}
            />
          </Field>
          <ErrorBox error={error} />
          <div className="flex gap-3">
            <button
              disabled={saving || isShort(start, values)}
              className={`${primaryButton} flex-1`}
            >
              扣除原料並開始熟成
            </button>
            <button value="plan" disabled={saving} className={secondaryButton}>
              先存為計畫
            </button>
          </div>
        </>
      )}
    </form>
  );
}

const needsOf = (batch: Batch, stage: Stage, factor = 1): Need[] =>
  batch.items
    .filter((i) => i.stage === stage)
    .map((i) => ({ ...i, quantity: scale(i.planned_qty, factor, i.unit) }));

function StartForm({
  batch,
  onFinish,
}: {
  batch: Batch;
  onFinish: () => void;
}) {
  const needs = needsOf(batch, "start");
  const [values, setValues] = useState(() => texts(needs));
  const [startedOn, setStartedOn] = useState(today());
  const { saving, error, save } = useSave(onFinish);
  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        save(() =>
          api.startBatch(
            batch.id,
            startedOn,
            toIngredients(needs, values, "start"),
          ),
        );
      }}
    >
      <Field label="製作日期">
        <input
          type="date"
          required
          max={today()}
          value={startedOn}
          onChange={(e) => setStartedOn(e.target.value)}
          className={inputClass}
        />
      </Field>
      <AmountTable
        needs={needs}
        values={values}
        onChange={(id, value) => setValues((all) => ({ ...all, [id]: value }))}
      />
      <ErrorBox error={error} />
      <button
        disabled={saving || isShort(needs, values)}
        className={`${primaryButton} w-full`}
      >
        扣除原料並開始熟成
      </button>
    </form>
  );
}

function FinishForm({
  batch,
  onFinish,
}: {
  batch: Batch;
  onFinish: () => void;
}) {
  const [bars, setBars] = useState(String(batch.planned_qty));
  const needs = needsOf(batch, "finish");
  const [values, setValues] = useState(() => texts(needs));
  const { saving, error, save } = useSave(onFinish);
  const isEarly = batch.ready_on! > today();

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        save(() =>
          api.finishBatch(
            batch.id,
            Number(bars),
            toIngredients(needs, values, "finish"),
          ),
        );
      }}
    >
      {isEarly && (
        <p className="bg-orange-50 border border-orange-200 rounded-lg p-4 text-orange-700 font-medium">
          這批預計熟成至 {batch.ready_on}，現在入庫會提早結束熟成。
        </p>
      )}
      <Field
        label={`可用數量 (${batch.product_unit})`}
        hint={`預計 ${formatQty(batch.planned_qty, batch.product_unit)}，請填寫實際可販售的數量`}
      >
        <input
          type="number"
          min="1"
          step="1"
          required
          autoFocus
          value={bars}
          onChange={(e) => {
            setBars(e.target.value);
            const factor = Number(e.target.value) / batch.planned_qty;
            setValues(texts(needsOf(batch, "finish", factor)));
          }}
          className={inputClass}
        />
      </Field>
      {needs.length > 0 && (
        <AmountTable
          needs={needs}
          values={values}
          onChange={(id, value) =>
            setValues((all) => ({ ...all, [id]: value }))
          }
        />
      )}
      <ErrorBox error={error} />
      <button
        disabled={saving || isShort(needs, values)}
        className={`${primaryButton} w-full`}
      >
        加入產品庫存
      </button>
    </form>
  );
}

function FailForm({ batch, onFinish }: { batch: Batch; onFinish: () => void }) {
  const [reason, setReason] = useState("");
  const { saving, error, save } = useSave(onFinish);
  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        save(() => api.failBatch(batch.id, reason));
      }}
    >
      <Field label="失敗原因" hint="已使用的原料不會退回庫存">
        <textarea
          rows={3}
          required
          autoFocus
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className={inputClass}
        />
      </Field>
      <ErrorBox error={error} />
      <button disabled={saving} className={`${primaryButton} w-full`}>
        記錄為失敗
      </button>
    </form>
  );
}
