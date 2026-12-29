import { NavLink, Outlet } from "react-router-dom";
import {
  LayoutDashboard,
  BarChart3,
  Beaker,
  BookOpen,
  Factory,
  Package,
  ArrowLeftRight,
  Settings,
  ShoppingCart,
  ShoppingBag,
  Truck,
  Users,
} from "lucide-react";

const navItems = [
  { to: "/", label: "儀表板", icon: <LayoutDashboard size={20} /> },
  { to: "/batches", label: "生產批次", icon: <Factory size={20} /> },
  { to: "/orders", label: "訂單", icon: <ShoppingBag size={20} /> },
  { to: "/customers", label: "客戶", icon: <Users size={20} /> },
  { to: "/recipes", label: "配方", icon: <BookOpen size={20} /> },
  { to: "/materials", label: "原料管理", icon: <Beaker size={20} /> },
  { to: "/products", label: "產品管理", icon: <Package size={20} /> },
  { to: "/shopping", label: "採購清單", icon: <ShoppingCart size={20} /> },
  { to: "/suppliers", label: "供應商", icon: <Truck size={20} /> },
  { to: "/movements", label: "庫存異動", icon: <ArrowLeftRight size={20} /> },
  { to: "/reports", label: "報表", icon: <BarChart3 size={20} /> },
  { to: "/settings", label: "設定", icon: <Settings size={20} /> },
];

export default function Layout() {
  return (
    <div className="flex h-screen w-full bg-soap-beige text-soap-stone overflow-hidden print:block print:h-auto print:overflow-visible print:bg-white">
      {/* 左側功能列 */}
      <aside className="w-56 shrink-0 bg-white border-r border-stone-200 flex flex-col print:hidden">
        <div className="p-6 text-xl font-bold border-b border-stone-100 flex items-center gap-2">
          <div className="w-8 h-8 bg-soap-wood rounded-full" />
          工作室管理
        </div>
        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-1.5 rounded-lg transition-all ${
                  isActive
                    ? "bg-soap-wood text-white shadow-md"
                    : "hover:bg-stone-100 text-soap-stone"
                }`
              }
            >
              {item.icon}
              <span className="font-medium">{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>

      {/* 主畫面 */}
      <main className="flex-1 overflow-auto p-8 print:overflow-visible print:p-0">
        <Outlet />
      </main>
    </div>
  );
}
