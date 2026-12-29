import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import {
  AlertCircle,
  AlertTriangle,
  Activity,
  Package,
  ArrowUpRight,
  ChevronRight,
  Beaker,
  CalendarClock,
  Factory,
  ShoppingBag,
  Wallet,
} from "lucide-react";

import { api } from "../api";
import { ExpiryLabel, isExpiring } from "../components/ExpiryLabel";
import { CuringBar } from "../components/CuringBar";
import { primaryButton } from "../components/ui";
import {
  BackupStatus,
  Batch,
  Lot,
  Order,
  Movement,
  Material,
  Product,
} from "../types/type";
import { daysBetween, formatMoney, formatQty, today } from "../utils/format";
import MovementRow from "../components/MovementRow";

export default function Dashboard() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [recentMovements, setRecentMovements] = useState<Movement[]>([]);

  const [orders, setOrders] = useState<Order[]>([]);
  const [lots, setLots] = useState<Lot[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [backupWarning, setBackupWarning] = useState<string | null>(null);

  const navigate = useNavigate();

  const loadData = async () => {
    setLoading(true);
    try {
      const materials = await invoke<Material[]>("list_materials");
      setMaterials(materials);
      const products = await invoke<Product[]>("list_products");
      setProducts(products);
      const movements = await invoke<Movement[]>("list_recent_movements");
      setRecentMovements(movements);
      setBatches(await api.listBatches());
      setLots(await api.listLots());
      setOrders(await api.listOrders());
      const backup = await invoke<BackupStatus>("get_backup_status");
      setBackupWarning(backup.warning);
    } catch (e) {
      console.error("載入失敗", e);
      setError(("載入資料時發生錯誤，請稍後再試。Error:" + e) as string);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const curing = batches.filter((b) => b.status === "curing");
  const readyCount = curing.filter((b) => b.ready_on! <= today()).length;

  const openCount = orders.filter((o) => o.status === "open").length;
  // Delivered but not paid, the longest wait first.
  const unpaid = orders
    .filter((o) => o.status === "delivered" && o.balance > 0)
    .sort((a, b) => a.delivered_on!.localeCompare(b.delivered_on!));
  const owed = unpaid.reduce((sum, o) => sum + o.balance, 0);

  const expiring = lots.filter((l) => isExpiring(l.expires_on));

  const lowStockItems = [
    ...materials.map((item) => ({ item, key: `material-${item.id}` })),
    ...products.map((item) => ({ item, key: `product-${item.id}` })),
  ].filter(({ item }) => item.stock_status !== "ok");

  return (
    <div className="space-y-10 pb-12">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-soap-stone font-sans tracking-tight">
            工作室概況
          </h1>
          <p className="text-soap-accent font-medium mt-1">
            今天是{" "}
            {new Date().toLocaleDateString("zh-TW", {
              weekday: "long",
              month: "long",
              day: "numeric",
              year: "numeric",
            })}
          </p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={() => navigate("/movements")}
            className="flex items-center gap-2 bg-white border border-stone-200 px-5 py-2.5 rounded-xl text-sm font-bold text-soap-stone shadow-sm hover:bg-stone-50 transition-all"
          >
            <Activity size={16} /> 快速紀錄異動
          </button>
          <button
            onClick={() => navigate("/batches", { state: { create: true } })}
            className={primaryButton}
          >
            <Factory size={16} /> 開始製作
          </button>
          <button
            onClick={() => navigate("/orders", { state: { create: true } })}
            className={primaryButton}
          >
            <ShoppingBag size={16} /> 新增訂單
          </button>
        </div>
      </div>

      {loading && <p className="text-center py-8">載入中...</p>}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-center gap-3">
          <AlertCircle className="text-red-600" size={20} />
          <p className="text-red-600 font-medium">錯誤: {error}</p>
        </div>
      )}

      {backupWarning && (
        <button
          onClick={() => navigate("/settings")}
          className="w-full text-left bg-orange-50 border border-orange-200 rounded-lg p-4 flex items-center gap-3"
        >
          <AlertTriangle className="text-orange-600 shrink-0" size={20} />
          <span className="text-orange-700 font-medium">
            自動備份未完成: {backupWarning}
          </span>
        </button>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <StatCard
          icon={<Beaker className="text-soap-wood group-hover:text-white" />}
          label="原料種類"
          value={materials.length}
          unit="種"
          onClick={() => navigate("/materials")}
        />
        <StatCard
          icon={<Package className="text-soap-wood group-hover:text-white" />}
          label="成品總量"
          value={products.reduce((sum, p) => sum + p.current_stock, 0)}
          unit="件"
          onClick={() => navigate("/products")}
        />
        <StatCard
          icon={<Factory className="text-soap-wood group-hover:text-white" />}
          label="熟成中"
          value={curing.length}
          unit="批"
          onClick={() => navigate("/batches")}
        />
        <StatCard
          icon={
            <ShoppingBag className="text-soap-wood group-hover:text-white" />
          }
          label="未交貨訂單"
          value={openCount}
          unit="筆"
          onClick={() => navigate("/orders", { state: { filter: "未交貨" } })}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {unpaid.length > 0 && (
          <section className="lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between px-2">
              <h2 className="text-lg font-bold text-soap-stone flex items-center gap-2">
                <Wallet className="text-orange-600" size={20} /> 待收款{" "}
                {formatMoney(owed)}
              </h2>
              <button
                onClick={() =>
                  navigate("/orders", { state: { filter: "未結清" } })
                }
                className="text-xs font-bold text-soap-wood hover:underline flex items-center"
              >
                前往收款 <ChevronRight size={14} />
              </button>
            </div>
            <ul className="bg-white rounded-2xl shadow-sm border border-stone-200 divide-y divide-stone-100">
              {unpaid.map((o) => (
                <li key={o.id} className="p-4 flex gap-4">
                  <span className="font-bold flex-1">
                    {o.customer_name ?? "現場客人"}
                  </span>
                  <span className="text-soap-accent">
                    {o.delivered_on} 交貨，已{" "}
                    {daysBetween(o.delivered_on!, today())} 天
                  </span>
                  <span className="font-bold w-28 text-right">
                    {formatMoney(o.balance)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {curing.length > 0 && (
          <section className="lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between px-2">
              <h2 className="text-lg font-bold text-soap-stone flex items-center gap-2">
                <Factory className="text-soap-wood" size={20} />
                {readyCount > 0 ? `${readyCount} 批可以入庫` : "熟成進度"}
              </h2>
              <button
                onClick={() => navigate("/batches")}
                className="text-xs font-bold text-soap-wood hover:underline flex items-center"
              >
                前往生產批次 <ChevronRight size={14} />
              </button>
            </div>
            <ul className="bg-white rounded-2xl shadow-sm border border-stone-200 divide-y divide-stone-100">
              {curing.map((b) => (
                <li key={b.id} className="p-4 flex items-center gap-4">
                  <span className="font-mono font-bold w-28">{b.batch_no}</span>
                  <span className="font-bold flex-1">
                    {b.product_name}{" "}
                    <span className="font-normal text-soap-accent">
                      {formatQty(b.planned_qty, b.product_unit)}
                    </span>
                  </span>
                  <span className="w-64">
                    <CuringBar batch={b} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {expiring.length > 0 && (
          <section className="lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between px-2">
              <h2 className="text-lg font-bold text-soap-stone flex items-center gap-2">
                <CalendarClock className="text-orange-600" size={20} />{" "}
                即將到期的原料
              </h2>
              <button
                onClick={() => navigate("/materials")}
                className="text-xs font-bold text-soap-wood hover:underline flex items-center"
              >
                前往處理 <ChevronRight size={14} />
              </button>
            </div>
            <ul className="bg-white rounded-2xl shadow-sm border border-stone-200 divide-y divide-stone-100">
              {expiring.map((l) => (
                <li key={l.id} className="p-4 flex gap-4">
                  <span className="font-bold flex-1">{l.material_name}</span>
                  <ExpiryLabel expiresOn={l.expires_on} />
                  <span className="w-28 text-right">
                    {formatQty(l.qty_remaining, l.unit)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between px-2">
            <h2 className="text-lg font-bold text-soap-stone flex items-center gap-2">
              <AlertTriangle className="text-red-500" size={20} /> 低庫存提醒
            </h2>
            <button
              onClick={() => navigate("/materials")}
              className="text-xs font-bold text-soap-wood hover:underline flex items-center"
            >
              查看全部 <ChevronRight size={14} />
            </button>
          </div>
          <div className="bg-white rounded-2xl shadow-sm border border-stone-200 overflow-hidden">
            <div className="divide-y divide-stone-100">
              <table className="w-full text-left border-collapse">
                <tbody className="divide-y divide-stone-50 font-medium">
                  {lowStockItems.length > 0 ? (
                    lowStockItems.map(({ item, key }) => (
                      <LowStockRow m={item} key={key} />
                    ))
                  ) : (
                    <tr>
                      <td className="px-6 py-12 text-center text-stone-400">
                        🎊 恭喜！目前沒有低庫存的項目！🎊
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between px-2">
            <h2 className="text-lg font-bold text-soap-stone flex items-center gap-2">
              <Activity className="text-soap-accent" size={20} /> 最近庫存異動
            </h2>
          </div>
          <div className="bg-white rounded-2xl shadow-sm border border-stone-200 overflow-hidden">
            <table className="w-full text-left border-collapse">
              <tbody className="divide-y divide-stone-50 font-medium">
                {recentMovements.length > 0 ? (
                  recentMovements.map((movement) => (
                    <MovementRow key={movement.id} m={movement} />
                  ))
                ) : (
                  <tr>
                    <td className="px-6 py-12 text-center text-stone-400">
                      暫無異動紀錄
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            <div className="bg-stone-50 p-3 text-center">
              <button
                onClick={() => navigate("/movements")}
                className="text-sm font-bold text-soap-accent hover:text-soap-stone"
              >
                查看完整歷史紀錄
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function StatCard({ icon, label, value, unit, onClick }: any) {
  return (
    <div
      onClick={onClick}
      className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm hover:shadow-md hover:border-soap-wood cursor-pointer transition-all group"
    >
      <div className="flex justify-between items-start mb-4">
        <div className="p-3 bg-soap-beige rounded-xl group-hover:bg-soap-wood group-hover:text-white transition-colors">
          {icon}
        </div>
        <ArrowUpRight
          size={18}
          className="text-stone-300 group-hover:text-soap-wood"
        />
      </div>
      <div>
        <p className="text-sm font-bold text-soap-accent uppercase tracking-wider">
          {label}
        </p>
        <p className="text-3xl font-black text-soap-stone mt-1">
          {value}{" "}
          <span className="text-sm font-bold text-soap-accent">{unit}</span>
        </p>
      </div>
    </div>
  );
}

function LowStockRow({ m }: { m: Material | Product }) {
  return (
    <tr className="flex items-center justify-between p-4 hover:bg-stone-50 transition-colors">
      <td className="flex items-center gap-3">
        <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
        <span className="font-bold text-soap-stone">{m.name}</span>
      </td>
      <td className="text-left">
        {m.low_stock_alert ? (
          <span className="font-mono font-bold">
            應備有 {formatQty(m.low_stock_alert, m.unit)}
          </span>
        ) : null}
      </td>
      <td className="text-right text-red-600">
        <span className="font-mono font-bold">
          僅剩 {formatQty(m.current_stock)}
        </span>
        <span className="text-ms ml-1 font-bold">{m.unit}</span>
      </td>
    </tr>
  );
}
