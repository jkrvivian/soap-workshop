import { useCallback, useState } from "react";
import { api } from "../api";
import { ItemPage } from "../components/ItemPage";
import { LotTable } from "../components/LotTable";
import { MaterialForm } from "../components/MaterialForm";
import { MATERIAL_CATEGORIES } from "../types/filters";
import { Lot } from "../types/type";
import { formatUnitCost } from "../utils/format";
import { shownUnit, unitSize } from "../utils/units";

export default function Materials() {
  const [lots, setLots] = useState<Lot[]>([]);
  const load = useCallback(async () => {
    const [materials, newLots] = await Promise.all([
      api.listMaterials(),
      api.listLots(),
    ]);
    setLots(newLots);
    return materials;
  }, []);

  return (
    <ItemPage
      itemType="material"
      itemLabel="原料"
      title="原料庫存管理"
      subtitle="管理油脂、精油與添加物"
      addTitle="新增原料項目"
      categories={MATERIAL_CATEGORIES}
      columns={[
        {
          title: "單位",
          className: "text-sm text-soap-accent",
          cell: (m) => shownUnit(m),
        },
        {
          title: "平均成本",
          className: "text-right text-sm",
          cell: (m) =>
            m.avg_unit_cost === null
              ? "--"
              : `${formatUnitCost(m.avg_unit_cost * unitSize(m))} / ${shownUnit(m)}`,
        },
      ]}
      load={load}
      remove={api.removeMaterial}
      renderForm={(item, onFinish) => (
        <MaterialForm item={item} onFinish={() => onFinish()} />
      )}
      renderFooter={(reload) => <LotTable lots={lots} onChange={reload} />}
    />
  );
}
