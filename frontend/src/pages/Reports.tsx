import { ReactNode, useEffect, useState } from "react";
import { api } from "../api";
import { Card, Empty, ErrorBox, PageHeader } from "../components/ui";
import { ProductResult, Report } from "../types/type";
import { formatMoney, formatQty, formatUnitCost } from "../utils/format";
import { formatAmount } from "../utils/units";

const thisYear = new Date().getFullYear();

export default function Reports() {
  const [year, setYear] = useState(thisYear);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isStale = false; // ignore a late reply for the previous year
    api.yearlyReport(year).then(
      (r) => {
        if (isStale) return;
        setReport(r);
        setError(null);
      },
      (e) => !isStale && setError(`無法讀取報表: ${e}`),
    );
    return () => {
      isStale = true;
    };
  }, [year]);

  const firstYear = Math.min(report?.first_year ?? thisYear, year);
  const years = Array.from(
    { length: thisYear - firstYear + 1 },
    (_, i) => thisYear - i,
  );
  const sum = (key: "made" | "sold" | "revenue" | "purchases") =>
    report?.months.reduce((total, m) => total + m[key], 0) ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-end">
        <PageHeader title="報表" subtitle="生產、銷售、毛利與用料" />
        <select
          aria-label="年份"
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          className="px-3 py-2 border border-stone-200 rounded-lg bg-white"
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {y} 年
            </option>
          ))}
        </select>
      </div>
      <ErrorBox error={error} />
      {report && (
        <>
          <Card title="每月生產與銷售">
            <Table
              head={[
                "月份",
                "入庫批次",
                "失敗批次",
                "入庫數量",
                "售出數量",
                "銷售額",
                "進貨金額",
              ]}
              rows={[
                ...report.months.map((m) => [
                  `${m.month} 月`,
                  m.finished || "",
                  m.failed || "",
                  m.made ? formatQty(m.made) : "",
                  m.sold ? formatQty(m.sold) : "",
                  m.revenue ? formatMoney(m.revenue) : "",
                  m.purchases ? formatMoney(m.purchases) : "",
                ]),
                [
                  "全年",
                  report.months.reduce((n, m) => n + m.finished, 0),
                  report.months.reduce((n, m) => n + m.failed, 0),
                  formatQty(sum("made")),
                  formatQty(sum("sold")),
                  formatMoney(sum("revenue")),
                  formatMoney(sum("purchases")),
                ],
              ]}
              boldLast
            />
            <Note>
              銷售額以交貨日計算，包含尚未收款的訂單，不含已取消的訂單。
            </Note>
          </Card>

          <Card title="產品銷售與毛利">
            {report.products.length === 0 ? (
              <Empty>這一年沒有入庫或銷售紀錄</Empty>
            ) : (
              <Table
                head={[
                  "產品",
                  "入庫",
                  "售出",
                  "銷售額",
                  "平均售價",
                  "平均原料成本",
                  "單件毛利",
                ]}
                rows={report.products.map((p) => [
                  p.name,
                  formatQty(p.made),
                  formatQty(p.sold),
                  formatMoney(p.revenue),
                  p.sold ? formatUnitCost(p.revenue / p.sold) : "--",
                  p.unit_cost === null ? "--" : formatUnitCost(p.unit_cost),
                  margin(p),
                ])}
              />
            )}
            <Note>
              依銷售額排序。成本取自所有原料都有進貨金額的已入庫批次，只含原料與包裝，不含工時與其他費用。
            </Note>
          </Card>

          <Card title="原料使用與報廢">
            {report.materials.length === 0 ? (
              <Empty>這一年沒有用料紀錄</Empty>
            ) : (
              <Table
                head={["原料", "生產使用", "報廢", "報廢金額（估計）"]}
                rows={report.materials.map((m) => [
                  m.name,
                  formatAmount(m.used, m),
                  m.wasted ? formatAmount(m.wasted, m) : "",
                  m.wasted && m.avg_unit_cost !== null
                    ? formatMoney(m.wasted * m.avg_unit_cost)
                    : "",
                ])}
              />
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function margin(p: ProductResult): string {
  if (!p.sold || p.unit_cost === null) return "--";
  const price = p.revenue / p.sold;
  const profit = price - p.unit_cost;
  const share = price > 0 ? `（${Math.round((profit / price) * 100)}%）` : "";
  return `${formatUnitCost(profit)}${share}`;
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p className="px-6 py-3 text-xs text-soap-accent border-t border-stone-100">
      {children}
    </p>
  );
}

/** The first column is text, the rest are numbers. */
function Table({
  head,
  rows,
  boldLast = false,
}: {
  head: string[];
  rows: ReactNode[][];
  boldLast?: boolean;
}) {
  const align = (column: number) =>
    column === 0 ? "text-left" : "text-right whitespace-nowrap";
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-stone-200 text-soap-accent">
          {head.map((title, c) => (
            <th key={title} className={`px-4 py-3 ${align(c)}`}>
              {title}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-stone-100">
        {rows.map((row, r) => (
          <tr
            key={r}
            className={
              boldLast && r === rows.length - 1 ? "font-bold bg-stone-50" : ""
            }
          >
            {row.map((cell, c) => (
              <td key={c} className={`px-4 py-2 ${align(c)}`}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
