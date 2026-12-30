import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BookOpen } from "lucide-react";
import { api } from "../api";
import { ItemPage } from "../components/ItemPage";
import { AddedProduct, ProductForm } from "../components/ProductForm";
import { PRODUCT_CATEGORIES } from "../types/filters";
import { formatMoney, formatQty } from "../utils/format";

export default function Products() {
  const [added, setAdded] = useState<AddedProduct | null>(null);
  const navigate = useNavigate();

  return (
    <ItemPage
      itemType="product"
      itemLabel="產品"
      title="產品管理"
      subtitle="管理成品庫存"
      addTitle="新增產品"
      categories={PRODUCT_CATEGORIES}
      columns={[
        {
          title: "可售",
          className: "text-right",
          cell: (p) => (
            <span className="font-mono" title={`訂單預留 ${p.reserved}`}>
              {formatQty(p.current_stock - p.reserved)}
            </span>
          ),
        },
        {
          title: "單位",
          className: "text-sm text-soap-accent",
          cell: (p) => p.unit,
        },
        {
          title: "售價",
          className: "text-right",
          cell: (p) => (p.price === null ? "--" : formatMoney(p.price)),
        },
      ]}
      load={api.listProducts}
      remove={api.removeProduct}
      rowAction={{
        label: "建立配方",
        Icon: BookOpen,
        run: ({ id, name }) =>
          navigate("/recipes", { state: { newForProduct: { id, name } } }),
      }}
      onAdd={() => setAdded(null)}
      renderForm={(item, onFinish) => (
        <ProductForm
          item={item}
          onFinish={(product) => {
            if (product) setAdded(product);
            onFinish();
          }}
        />
      )}
      notice={
        added && (
          <div
            role="status"
            className="bg-white border border-stone-200 rounded-lg p-4 flex items-center justify-between gap-3"
          >
            <span>已新增「{added.name}」。</span>
            <Link
              to="/recipes"
              state={{ newForProduct: added }}
              className="font-bold text-soap-wood underline whitespace-nowrap"
            >
              建立配方
            </Link>
          </div>
        )
      }
    />
  );
}
