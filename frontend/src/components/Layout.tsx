import { useEffect, useState } from "react";
import { NavLink, Outlet, useOutletContext } from "react-router-dom";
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
import { api } from "../api";
import { showOnWindow } from "../utils/logo";

const navGroups = [
  { items: [{ to: "/", label: "儀表板", Icon: LayoutDashboard }] },
  {
    title: "生產",
    items: [
      { to: "/batches", label: "生產批次", Icon: Factory },
      { to: "/recipes", label: "配方", Icon: BookOpen },
    ],
  },
  {
    title: "庫存",
    items: [
      { to: "/materials", label: "原料管理", Icon: Beaker },
      { to: "/products", label: "產品管理", Icon: Package },
      { to: "/movements", label: "庫存異動", Icon: ArrowLeftRight },
      { to: "/shopping", label: "採購清單", Icon: ShoppingCart },
      { to: "/suppliers", label: "供應商", Icon: Truck },
    ],
  },
  {
    title: "銷售",
    items: [
      { to: "/orders", label: "訂單", Icon: ShoppingBag },
      { to: "/customers", label: "客戶", Icon: Users },
    ],
  },
  {
    title: "分析",
    items: [{ to: "/reports", label: "報表", Icon: BarChart3 }],
  },
  { items: [{ to: "/settings", label: "設定", Icon: Settings }] },
];

interface LogoContext {
  logo: string | null;
  changeLogo: (logo: string | null) => Promise<void>;
}

/** The studio's picture, for pages inside the layout. */
export const useLogo = () => useOutletContext<LogoContext>();

export default function Layout() {
  const [logo, setLogo] = useState<string | null>(null);
  useEffect(() => {
    api.getLogo().then(
      (saved) => {
        setLogo(saved);
        if (saved) showOnWindow(saved);
      },
      (e) => console.error("Could not read the logo", e),
    );
  }, []);
  const changeLogo = async (next: string | null) => {
    await api.setLogo(next);
    setLogo(next);
    await showOnWindow(next);
  };

  return (
    <div className="flex h-screen w-full bg-soap-beige text-soap-stone overflow-hidden print:block print:h-auto print:overflow-visible print:bg-white">
      {/* 左側功能列 */}
      <aside className="w-56 shrink-0 bg-white border-r border-stone-200 flex flex-col print:hidden">
        <div className="p-4 text-xl font-bold border-b border-stone-100 flex items-center gap-2">
          <Logo src={logo} className="w-8 h-8" />
          工作室管理
        </div>
        <nav className="flex-1 px-4 py-2 flex flex-col overflow-y-auto">
          {navGroups.map(({ title, items }) => (
            <div key={items[0].to} className="shrink-0 last:mt-auto">
              {title && (
                <p className="px-3 pt-2 pb-0.5 text-xs text-soap-accent">
                  {title}
                </p>
              )}
              {items.map(({ to, label, Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                      isActive
                        ? "bg-soap-wood text-white shadow-md"
                        : "hover:bg-stone-100 text-soap-stone"
                    }`
                  }
                >
                  <Icon size={18} />
                  {label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      {/* 主畫面 */}
      <main className="flex-1 overflow-auto p-8 print:overflow-visible print:p-0">
        <Outlet context={{ logo, changeLogo } satisfies LogoContext} />
      </main>
    </div>
  );
}

/** A plain circle until the user chooses a picture. */
export function Logo({
  src,
  className,
}: {
  src: string | null;
  className: string;
}) {
  return src ? (
    <img
      src={src}
      alt=""
      className={`${className} shrink-0 rounded-full object-cover`}
    />
  ) : (
    <div className={`${className} shrink-0 rounded-full bg-soap-wood`} />
  );
}
