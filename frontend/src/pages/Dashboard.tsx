import { ReactNode, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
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
import {
  Card,
  Empty,
  ErrorBox,
  PageHeader,
  primaryButton,
  secondaryButton,
} from "../components/ui";
import { Batch, Lot, Order, Movement, Material, Product } from "../types/type";
import { daysBetween, formatMoney, formatQty, today } from "../utils/format";
import MovementRow from "../components/MovementRow";
import { formatAmount } from "../utils/units";

export default function Dashboard() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Null until loaded, so missing data is not shown as zero or empty.
  const [materials, setMaterials] = useState<Material[] | null>(null);
  const [products, setProducts] = useState<Product[] | null>(null);
  const [recentMovements, setRecentMovements] = useState<Movement[] | null>(
    null,
  );

  const [orders, setOrders] = useState<Order[] | null>(null);
  const [lots, setLots] = useState<Lot[]>([]);
  const [batches, setBatches] = useState<Batch[] | null>(null);
  const [backupWarning, setBackupWarning] = useState<string | null>(null);

  const navigate = useNavigate();

  useEffect(() => {
    // Each part is shown even if another one fails.
    Promise.all([
      api.listMaterials().then(setMaterials),
      api.listProducts().then(setProducts),
      api.listRecentMovements().then(setRecentMovements),
      api.listBatches().then(setBatches),
      api.listLots().then(setLots),
      api.listOrders().then(setOrders),
      api.getBackupStatus().then((b) => setBackupWarning(b.warning)),
    ])
      .catch((e) =>
        setError(`錯誤: 載入資料時發生錯誤，請稍後再試。Error:${e}`),
      )
      .finally(() => setLoading(false));
  }, []);

  const curing = (batches ?? []).filter((b) => b.status === "curing");
  const readyCount = curing.filter((b) => b.ready_on! <= today()).length;

  // Delivered but not paid, the longest wait first.
  const unpaid = (orders ?? [])
    .filter((o) => o.status === "delivered" && o.balance > 0)
    .sort((a, b) => a.delivered_on!.localeCompare(b.delivered_on!));
  const owed = unpaid.reduce((sum, o) => sum + o.balance, 0);

  const expiring = lots.filter((l) => isExpiring(l.expires_on));

  const lowStockItems = [
    ...(materials ?? []).map((item) => ({ item, key: `material-${item.id}` })),
    ...(products ?? []).map((item) => ({ item, key: `product-${item.id}` })),
  ].filter(({ item }) => item.stock_status !== "ok");

  return (
    <div className="space-y-10 pb-12">
      <PageHeader
        title="工作室概況"
        subtitle={`今天是 ${new Date().toLocaleDateString("zh-TW", {
          weekday: "long",
          month: "long",
          day: "numeric",
          year: "numeric",
        })}`}
      >
        <button
          onClick={() => navigate("/movements")}
          className={secondaryButton}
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
      </PageHeader>

      {loading && <p className="text-center py-8">載入中...</p>}
      <ErrorBox error={error} />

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
          icon={<Beaker />}
          label="原料種類"
          value={materials?.length}
          unit="種"
          onClick={() => navigate("/materials")}
        />
        <StatCard
          icon={<Package />}
          label="成品總量"
          value={products?.reduce((sum, p) => sum + p.current_stock, 0)}
          unit="件"
          onClick={() => navigate("/products")}
        />
        <StatCard
          icon={<Factory />}
          label="熟成中"
          value={batches && curing.length}
          unit="批"
          onClick={() => navigate("/batches")}
        />
        <StatCard
          icon={<ShoppingBag />}
          label="未交貨訂單"
          value={orders?.filter((o) => o.status === "open").length}
          unit="筆"
          onClick={() => navigate("/orders", { state: { filter: "未交貨" } })}
        />
      </div>

      {unpaid.length > 0 && (
        <Section
          icon={<Wallet className="text-orange-600" size={20} />}
          title={`待收款 ${formatMoney(owed)}`}
          link="前往收款"
          onLink={() => navigate("/orders", { state: { filter: "未結清" } })}
        >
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
        </Section>
      )}
      {curing.length > 0 && (
        <Section
          icon={<Factory className="text-soap-wood" size={20} />}
          title={readyCount > 0 ? `${readyCount} 批可以入庫` : "熟成進度"}
          link="前往生產批次"
          onLink={() => navigate("/batches")}
        >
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
        </Section>
      )}
      {expiring.length > 0 && (
        <Section
          icon={<CalendarClock className="text-orange-600" size={20} />}
          title="即將到期的原料"
          link="前往處理"
          onLink={() => navigate("/materials")}
        >
          {expiring.map((l) => (
            <li key={l.id} className="p-4 flex gap-4">
              <span className="font-bold flex-1">{l.material_name}</span>
              <ExpiryLabel expiresOn={l.expires_on} />
              <span className="w-28 text-right">
                {formatAmount(l.qty_remaining, l)}
              </span>
            </li>
          ))}
        </Section>
      )}
      <Section
        icon={<AlertTriangle className="text-red-500" size={20} />}
        title="低庫存提醒"
        link="採購清單"
        onLink={() => navigate("/shopping")}
      >
        {lowStockItems.map(({ item, key }) => (
          <LowStockRow m={item} key={key} />
        ))}
        {lowStockItems.length === 0 && (
          <li>
            <Empty>
              {materials && products
                ? "🎊 恭喜！目前沒有低庫存的項目！🎊"
                : "--"}
            </Empty>
          </li>
        )}
      </Section>

      <section className="space-y-4">
        <h2 className="px-2 text-lg font-bold flex items-center gap-2">
          <Activity className="text-soap-accent" size={20} /> 最近庫存異動
        </h2>
        <Card>
          <table className="w-full text-left border-collapse">
            <tbody className="divide-y divide-stone-50 font-medium">
              {recentMovements?.map((movement) => (
                <MovementRow key={movement.id} m={movement} />
              ))}
            </tbody>
          </table>
          {!recentMovements?.length && (
            <Empty>{recentMovements ? "暫無異動紀錄" : "--"}</Empty>
          )}
          <div className="bg-stone-50 p-3 text-center">
            <button
              onClick={() => navigate("/movements")}
              className="text-sm font-bold text-soap-accent hover:text-soap-stone"
            >
              查看完整歷史紀錄
            </button>
          </div>
        </Card>
      </section>
    </div>
  );
}

function Section({
  icon,
  title,
  link,
  onLink,
  children,
}: {
  icon: ReactNode;
  title: string;
  link: string;
  onLink: () => void;
  children: ReactNode;
}) {
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between px-2">
        <h2 className="text-lg font-bold flex items-center gap-2">
          {icon} {title}
        </h2>
        <button
          onClick={onLink}
          className="text-xs font-bold text-soap-wood hover:underline flex items-center"
        >
          {link} <ChevronRight size={14} />
        </button>
      </div>
      <Card>
        <ul className="divide-y divide-stone-100">{children}</ul>
      </Card>
    </section>
  );
}

function StatCard({
  icon,
  label,
  value,
  unit,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  value?: number | null;
  unit: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm text-left hover:shadow-md hover:border-soap-wood focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-soap-wood transition-all group"
    >
      <span className="flex justify-between items-start mb-4">
        <span className="p-3 bg-soap-beige rounded-xl text-soap-wood group-hover:bg-soap-wood group-hover:text-white transition-colors">
          {icon}
        </span>
        <ArrowUpRight
          size={18}
          className="text-stone-300 group-hover:text-soap-wood"
        />
      </span>
      <span className="block text-sm font-bold text-soap-accent">{label}</span>
      <span className="block text-3xl font-black mt-1">
        {value ?? "--"}{" "}
        <span className="text-sm font-bold text-soap-accent">{unit}</span>
      </span>
    </button>
  );
}

function LowStockRow({ m }: { m: Material | Product }) {
  return (
    <li className="flex items-center justify-between p-4">
      <span className="flex items-center gap-3 font-bold">
        <span className="w-2 h-2 rounded-full bg-red-500 motion-safe:animate-pulse" />
        {m.name}
      </span>
      {m.low_stock_alert ? (
        <span className="font-mono font-bold">
          應備有 {formatAmount(m.low_stock_alert, m)}
        </span>
      ) : null}
      <span className="font-mono font-bold text-red-600">
        僅剩 {formatAmount(m.current_stock, m)}
      </span>
    </li>
  );
}
