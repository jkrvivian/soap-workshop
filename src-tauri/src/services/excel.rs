//! The Excel export: one sheet per kind of record, for reading rather than restoring.

use chrono::{DateTime, Local};
use rust_xlsxwriter::{ExcelDateTime, Format, Workbook};
use sqlx::SqlitePool;

use crate::models::material::Material;
use crate::models::product::Product;
use crate::services::db_error::db_error;
use crate::services::{batches, items, lots, orders, stock};

enum Cell {
    Text(String),
    Number(f64),
    Time(String),
    Empty,
}

impl From<&str> for Cell {
    fn from(value: &str) -> Self {
        Cell::Text(value.to_string())
    }
}
impl From<String> for Cell {
    fn from(value: String) -> Self {
        Cell::Text(value)
    }
}
impl From<f64> for Cell {
    fn from(value: f64) -> Self {
        Cell::Number(value)
    }
}
impl From<i64> for Cell {
    fn from(value: i64) -> Self {
        Cell::Number(value as f64)
    }
}
impl<T: Into<Cell>> From<Option<T>> for Cell {
    fn from(value: Option<T>) -> Self {
        value.map_or(Cell::Empty, Into::into)
    }
}

/// Shows a time from the database in the computer's time zone.
pub fn local_time(value: &str) -> Option<DateTime<Local>> {
    DateTime::parse_from_rfc3339(value)
        .ok()
        .map(|t| t.with_timezone(&Local))
}

/// Column titles with their widths, then the rows.
fn add_sheet(
    workbook: &mut Workbook,
    name: &str,
    columns: &[(&str, f64)],
    rows: Vec<Vec<Cell>>,
) -> Result<(), String> {
    let sheet = workbook
        .add_worksheet()
        .set_name(name)
        .map_err(|e| e.to_string())?;
    let bold = Format::new().set_bold();
    let time_format = Format::new().set_num_format("yyyy-mm-dd hh:mm:ss");
    for (col, (title, width)) in columns.iter().enumerate() {
        sheet
            .write_with_format(0, col as u16, *title, &bold)
            .and_then(|s| s.set_column_width(col as u16, *width))
            .map_err(|e| e.to_string())?;
    }
    for (row, cells) in rows.into_iter().enumerate() {
        for (col, cell) in cells.into_iter().enumerate() {
            let (row, col) = (row as u32 + 1, col as u16);
            match cell {
                Cell::Empty => Ok(&mut *sheet),
                Cell::Number(n) => sheet.write_number(row, col, n),
                Cell::Text(text) => sheet.write_string(row, col, text),
                Cell::Time(value) => {
                    // Excel dates carry no zone, so write the local time.
                    let date = local_time(&value).and_then(|t| {
                        ExcelDateTime::from_timestamp(t.naive_local().and_utc().timestamp()).ok()
                    });
                    match date {
                        Some(date) => sheet.write_with_format(row, col, date, &time_format),
                        None => sheet.write_string(row, col, value),
                    }
                }
            }
            .map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

pub fn action_label(action: &str) -> &str {
    match action {
        "in" => "入庫",
        "out" => "出庫",
        "adj" => "校準",
        other => other,
    }
}

fn reason_label(reason: &str) -> &str {
    match reason {
        "opening" => "初始庫存",
        "purchase" => "進貨",
        "production" => "生產",
        "sale" => "銷售",
        "gift" => "贈送",
        "waste" => "報廢",
        "correction" => "盤點修正",
        "other" => "其他",
        other => other,
    }
}

fn batch_status_label(status: &str) -> &str {
    match status {
        "planned" => "計畫中",
        "curing" => "熟成中",
        "finished" => "已入庫",
        "failed" => "失敗",
        "cancelled" => "已取消",
        other => other,
    }
}

fn order_status_label(status: &str) -> &str {
    match status {
        "open" => "未交貨",
        "delivered" => "已交貨",
        "cancelled" => "已取消",
        other => other,
    }
}

pub async fn export(pool: &SqlitePool) -> Result<Workbook, String> {
    let mut workbook = Workbook::new();

    let materials: Vec<Material> = sqlx::query_as(items::SELECT_MATERIALS)
        .fetch_all(pool)
        .await
        .map_err(db_error)?;
    add_sheet(
        &mut workbook,
        "原料",
        &[
            ("ID", 6.0),
            ("名稱", 20.0),
            ("分類", 14.0),
            ("單位", 6.0),
            ("目前庫存", 10.0),
            ("低庫存警告", 12.0),
            ("平均單位成本", 14.0),
            ("備註", 24.0),
            ("建立時間", 20.0),
            ("刪除時間", 20.0),
        ],
        materials
            .into_iter()
            .map(|m| {
                vec![
                    m.id.into(),
                    m.name.into(),
                    m.category.into(),
                    m.unit.into(),
                    m.current_stock.into(),
                    m.low_stock_alert.into(),
                    m.avg_unit_cost.into(),
                    m.note.into(),
                    Cell::Time(m.created_at),
                    m.deleted_at.map_or(Cell::Empty, Cell::Time),
                ]
            })
            .collect(),
    )?;

    let products: Vec<Product> = sqlx::query_as(items::SELECT_PRODUCTS)
        .fetch_all(pool)
        .await
        .map_err(db_error)?;
    add_sheet(
        &mut workbook,
        "產品",
        &[
            ("ID", 6.0),
            ("名稱", 20.0),
            ("分類", 14.0),
            ("單位", 6.0),
            ("目前庫存", 10.0),
            ("低庫存警告", 12.0),
            ("售價", 10.0),
            ("備註", 24.0),
            ("建立時間", 20.0),
            ("刪除時間", 20.0),
        ],
        products
            .into_iter()
            .map(|p| {
                vec![
                    p.id.into(),
                    p.name.into(),
                    p.category.into(),
                    p.unit.into(),
                    p.current_stock.into(),
                    p.low_stock_alert.into(),
                    p.price.into(),
                    p.note.into(),
                    Cell::Time(p.created_at),
                    p.deleted_at.map_or(Cell::Empty, Cell::Time),
                ]
            })
            .collect(),
    )?;

    add_sheet(
        &mut workbook,
        "庫存異動",
        &[
            ("ID", 6.0),
            ("紀錄時間", 20.0),
            ("進貨／交貨／製作日", 20.0),
            ("項目類型", 10.0),
            ("項目名稱", 20.0),
            ("操作類型", 10.0),
            ("數量", 10.0),
            ("單位", 6.0),
            ("舊庫存", 10.0),
            ("新庫存", 10.0),
            ("原因", 12.0),
            ("批號", 14.0),
            ("訂單", 8.0),
            ("供應商", 16.0),
            ("進貨金額", 10.0),
            ("備註", 24.0),
        ],
        stock::list_movements(pool, None)
            .await?
            .into_iter()
            .map(|m| {
                vec![
                    m.id.into(),
                    Cell::Time(m.created_at),
                    m.happened_on.into(),
                    if m.item_type == "material" {
                        "原料"
                    } else {
                        "產品"
                    }
                    .into(),
                    m.item_name.into(),
                    action_label(&m.action_type).into(),
                    m.change_amount.into(),
                    m.item_unit.into(),
                    m.old_stock.into(),
                    m.new_stock.into(),
                    m.reason.as_deref().map(reason_label).into(),
                    m.batch_no.into(),
                    m.order_id.into(),
                    m.supplier_name.into(),
                    m.total_cost.into(),
                    m.note.into(),
                ]
            })
            .collect(),
    )?;

    add_sheet(
        &mut workbook,
        "生產批次",
        &[
            ("批號", 14.0),
            ("產品", 20.0),
            ("配方", 20.0),
            ("版本", 6.0),
            ("狀態", 10.0),
            ("預計數量", 10.0),
            ("實際數量", 10.0),
            ("製作日期", 12.0),
            ("熟成日期", 12.0),
            ("已知原料成本", 14.0),
            ("成本完整", 10.0),
            ("失敗原因", 20.0),
            ("備註", 24.0),
        ],
        batches::list(pool)
            .await?
            .into_iter()
            .map(|b| {
                vec![
                    b.batch_no.into(),
                    b.product_name.into(),
                    b.recipe_name.into(),
                    b.recipe_version.into(),
                    batch_status_label(&b.status).into(),
                    b.planned_qty.into(),
                    b.actual_qty.into(),
                    b.started_on.into(),
                    b.ready_on.into(),
                    b.cost.into(),
                    if b.is_cost_complete { "是" } else { "否" }.into(),
                    b.end_reason.into(),
                    b.note.into(),
                ]
            })
            .collect(),
    )?;

    add_sheet(
        &mut workbook,
        "在庫批次",
        &[
            ("原料", 20.0),
            ("供應商", 16.0),
            ("進貨日期", 12.0),
            ("有效期限", 12.0),
            ("進貨數量", 10.0),
            ("剩餘數量", 10.0),
            ("單位", 6.0),
            ("進貨金額", 10.0),
        ],
        lots::list(pool)
            .await?
            .into_iter()
            .map(|l| {
                vec![
                    l.material_name.into(),
                    l.supplier_name.into(),
                    l.received_on.into(),
                    l.expires_on.into(),
                    l.qty_received.into(),
                    l.qty_remaining.into(),
                    l.unit.into(),
                    l.total_cost.into(),
                ]
            })
            .collect(),
    )?;

    // Contact details are left out: this file is likely to be shared.
    let orders = orders::list(pool).await?;
    let mut order_rows = Vec::new();
    let mut payment_rows = Vec::new();
    for order in orders {
        let customer = order.customer_name.unwrap_or("現場客人".to_string());
        for item in order.items {
            order_rows.push(vec![
                order.id.into(),
                order.order_date.clone().into(),
                customer.clone().into(),
                order.channel.clone().into(),
                order_status_label(&order.status).into(),
                order.delivered_on.clone().into(),
                item.product_name.into(),
                item.quantity.into(),
                item.unit_price.into(),
                (item.quantity * item.unit_price).into(),
            ]);
        }
        for payment in order.payments {
            payment_rows.push(vec![
                order.id.into(),
                customer.clone().into(),
                payment.paid_on.into(),
                payment.amount.into(),
                payment.method.into(),
                payment.note.into(),
            ]);
        }
    }
    add_sheet(
        &mut workbook,
        "訂單",
        &[
            ("訂單", 8.0),
            ("日期", 12.0),
            ("客戶", 16.0),
            ("通路", 12.0),
            ("狀態", 10.0),
            ("交貨日期", 12.0),
            ("產品", 20.0),
            ("數量", 8.0),
            ("單價", 10.0),
            ("小計", 10.0),
        ],
        order_rows,
    )?;
    add_sheet(
        &mut workbook,
        "收款",
        &[
            ("訂單", 8.0),
            ("客戶", 16.0),
            ("日期", 12.0),
            ("金額", 10.0),
            ("方式", 12.0),
            ("備註", 24.0),
        ],
        payment_rows,
    )?;

    Ok(workbook)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::testing::test_pool;

    #[tokio::test]
    async fn exports_real_records() {
        let (_dir, pool) = test_pool().await;
        let today = Local::now().date_naive();
        crate::services::test_data::fill(&pool, today)
            .await
            .unwrap();
        let file = export(&pool).await.unwrap().save_to_buffer().unwrap();
        assert!(file.starts_with(b"PK"));
    }
}
