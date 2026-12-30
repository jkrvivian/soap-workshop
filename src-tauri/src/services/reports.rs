//! Yearly figures. Sales count from the day of delivery, paid or not.
//! Undone movements and cancelled orders are left out.

use serde::Serialize;
use sqlx::{FromRow, SqlitePool};

use crate::services::db_error::db_error;

#[derive(Debug, Serialize)]
pub struct Report {
    /// The first year with any record, for choosing a year.
    pub first_year: i64,
    pub months: Vec<Month>,
    pub products: Vec<ProductResult>,
    pub materials: Vec<MaterialUse>,
}

#[derive(Debug, PartialEq, Serialize, FromRow)]
pub struct Month {
    pub month: i64,
    pub finished: i64,
    pub failed: i64,
    pub made: i64,
    pub sold: i64,
    pub revenue: i64,
    pub purchases: i64,
}

#[derive(Debug, PartialEq, Serialize, FromRow)]
pub struct ProductResult {
    pub name: String,
    pub unit: String,
    pub made: i64,
    pub sold: i64,
    pub revenue: i64,
    /// Average material cost of all finished batches with complete costs.
    pub unit_cost: Option<f64>,
}

#[derive(Debug, PartialEq, Serialize, FromRow)]
pub struct MaterialUse {
    pub name: String,
    pub unit: String,
    pub display_unit: Option<String>,
    pub used: f64,
    pub wasted: f64,
    pub avg_unit_cost: Option<f64>,
}

pub async fn yearly(pool: &SqlitePool, year: i32) -> Result<Report, String> {
    let year = year.to_string();
    let first_year: Option<i64> = sqlx::query_scalar(
        "SELECT CAST(MIN(year) AS INTEGER) FROM (
             SELECT strftime('%Y', MIN(created_at), 'localtime') AS year FROM inventory_logs
             UNION ALL SELECT substr(MIN(delivered_on), 1, 4) FROM sales_orders
         )",
    )
    .fetch_one(pool)
    .await
    .map_err(db_error)?;

    let months = sqlx::query_as(
        "WITH RECURSIVE m(month) AS (SELECT 1 UNION ALL SELECT month + 1 FROM m WHERE month < 12),
         batches AS (
             SELECT CAST(strftime('%m', ended_at, 'localtime') AS INTEGER) AS month,
                 SUM(status = 'finished') AS finished, SUM(status = 'failed') AS failed,
                 SUM(CASE status WHEN 'finished' THEN actual_qty ELSE 0 END) AS made
             FROM production_batches
             WHERE strftime('%Y', ended_at, 'localtime') = ?1 GROUP BY 1
         ),
         sales AS (
             SELECT CAST(substr(o.delivered_on, 6, 2) AS INTEGER) AS month,
                 SUM(i.quantity) AS sold, SUM(i.quantity * i.unit_price) AS revenue
             FROM sales_orders o JOIN sales_items i ON i.order_id = o.id
             WHERE o.status = 'delivered' AND substr(o.delivered_on, 1, 4) = ?1 GROUP BY 1
         ),
         bought AS (
             SELECT CAST(substr(l.received_on, 6, 2) AS INTEGER) AS month,
                 SUM(il.total_cost) AS purchases
             FROM material_lots l JOIN inventory_logs il ON il.id = l.log_id
             WHERE substr(l.received_on, 1, 4) = ?1
               AND NOT EXISTS (SELECT 1 FROM inventory_logs r WHERE r.reverses_log_id = il.id)
             GROUP BY 1
         )
         SELECT m.month, COALESCE(finished, 0) AS finished, COALESCE(failed, 0) AS failed,
             COALESCE(made, 0) AS made, COALESCE(sold, 0) AS sold,
             COALESCE(revenue, 0) AS revenue, COALESCE(purchases, 0) AS purchases
         FROM m LEFT JOIN batches USING (month) LEFT JOIN sales USING (month)
         LEFT JOIN bought USING (month) ORDER BY m.month",
    )
    .bind(&year)
    .fetch_all(pool)
    .await
    .map_err(db_error)?;

    let products = sqlx::query_as(
        "WITH costs AS (
             SELECT b.product_id, b.actual_qty,
                 SUM(i.actual_qty * i.unit_cost) AS cost,
                 SUM(i.unit_cost IS NULL) AS unknown
             FROM production_batches b JOIN batch_materials i ON i.batch_id = b.id
             WHERE b.status = 'finished' AND i.actual_qty > 0 GROUP BY b.id
         ),
         made AS (
             SELECT product_id, SUM(actual_qty) AS made FROM production_batches
             WHERE status = 'finished' AND strftime('%Y', ended_at, 'localtime') = ?1
             GROUP BY product_id
         ),
         sales AS (
             SELECT i.product_id, SUM(i.quantity) AS sold,
                 SUM(i.quantity * i.unit_price) AS revenue
             FROM sales_orders o JOIN sales_items i ON i.order_id = o.id
             WHERE o.status = 'delivered' AND substr(o.delivered_on, 1, 4) = ?1
             GROUP BY i.product_id
         )
         SELECT p.name, p.unit, COALESCE(m.made, 0) AS made, COALESCE(s.sold, 0) AS sold,
             COALESCE(s.revenue, 0) AS revenue,
             (SELECT SUM(cost) / SUM(actual_qty) FROM costs
              WHERE product_id = p.id AND unknown = 0) AS unit_cost
         FROM products p LEFT JOIN made m ON m.product_id = p.id
         LEFT JOIN sales s ON s.product_id = p.id
         WHERE m.made > 0 OR s.sold > 0
         ORDER BY revenue DESC, sold DESC, p.name",
    )
    .bind(&year)
    .fetch_all(pool)
    .await
    .map_err(db_error)?;

    let materials = sqlx::query_as(
        "SELECT m.name, m.unit, m.display_unit, m.avg_unit_cost,
             SUM(CASE il.reason WHEN 'production' THEN il.change_amount ELSE 0.0 END) AS used,
             SUM(CASE il.reason WHEN 'waste' THEN il.change_amount ELSE 0.0 END) AS wasted
         FROM inventory_logs il JOIN materials m ON m.id = il.item_id
         WHERE il.item_type = 'material' AND il.action_type = 'out'
           AND il.reason IN ('production', 'waste')
           AND strftime('%Y', il.created_at, 'localtime') = ?
           AND NOT EXISTS (SELECT 1 FROM inventory_logs r WHERE r.reverses_log_id = il.id)
         GROUP BY m.id ORDER BY m.category, m.name",
    )
    .bind(&year)
    .fetch_all(pool)
    .await
    .map_err(db_error)?;

    Ok(Report {
        first_year: first_year.unwrap_or_else(|| year.parse().unwrap_or(0)),
        months,
        products,
        materials,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::testing::test_pool;
    use crate::services::batches::tests::{material, product};

    #[tokio::test]
    async fn counts_only_what_really_happened() {
        let (_dir, pool) = test_pool().await;
        let oil = material(&pool, "橄欖油", "g", 1000.0).await;
        let soap = product(&pool, "橄欖油皂", 0).await;
        // Midday UTC, so the local day is the same in Taiwan and in CI.
        sqlx::raw_sql(sqlx::AssertSqlSafe(format!(
            "INSERT INTO recipes (id, product_id, name, yield_qty, cure_days, created_at)
             VALUES (1, {soap}, 'r', 10, 0, 'now');
             INSERT INTO production_batches
             (id, recipe_id, product_id, status, planned_qty, actual_qty, cure_days, ended_at, created_at)
             VALUES (1, 1, {soap}, 'finished', 10, 10, 0, '2026-03-05T06:00:00+00:00', 'now'),
                    (2, 1, {soap}, 'finished', 10, 30, 0, '2026-03-06T06:00:00+00:00', 'now'),
                    (3, 1, {soap}, 'finished', 10, 5, 0, '2025-12-05T06:00:00+00:00', 'now'),
                    (4, 1, {soap}, 'failed', 10, NULL, 0, '2026-04-05T06:00:00+00:00', 'now');
             INSERT INTO batch_materials VALUES
                 (1, {oil}, 'start', 1, 100, 1.0), (2, {oil}, 'start', 1, 100, 3.0),
                 (3, {oil}, 'start', 1, 100, NULL), (4, {oil}, 'start', 1, 100, 9.0);
             INSERT INTO sales_orders (id, status, order_date, delivered_on, created_at) VALUES
                 (1, 'delivered', '2026-02-28', '2026-03-01', 'now'),
                 (2, 'cancelled', '2026-03-01', '2026-03-01', 'now'),
                 (3, 'open', '2026-03-01', NULL, 'now'),
                 (4, 'delivered', '2025-12-31', '2025-12-31', 'now');
             INSERT INTO sales_items (order_id, product_id, product_name, quantity, unit_price)
             VALUES (1, {soap}, 's', 2, 150), (1, {soap}, 's', 1, 0), (2, {soap}, 's', 5, 150),
                    (3, {soap}, 's', 7, 150), (4, {soap}, 's', 9, 150);
             INSERT INTO inventory_logs (id, item_type, item_id, change_amount, old_stock, new_stock,
                 action_type, reason, created_at, reverses_log_id) VALUES
                 (101, 'material', {oil}, 100, 0, 0, 'out', 'production', '2026-03-05T06:00:00+00:00', NULL),
                 (102, 'material', {oil}, 7, 0, 0, 'out', 'waste', '2026-03-05T06:00:00+00:00', NULL),
                 (103, 'material', {oil}, 50, 0, 0, 'out', 'waste', '2026-03-05T06:00:00+00:00', NULL),
                 (104, 'material', {oil}, 50, 0, 0, 'in', 'correction', '2026-03-05T06:00:00+00:00', 103),
                 (105, 'material', {oil}, 9, 0, 0, 'out', 'gift', '2026-03-05T06:00:00+00:00', NULL);",
        )))
        .execute(&pool)
        .await
        .unwrap();

        let report = yearly(&pool, 2026).await.unwrap();
        assert_eq!(report.first_year, 2025);
        assert_eq!(report.months.len(), 12);
        let march = Month {
            month: 3,
            finished: 2,
            failed: 0,
            made: 40,
            sold: 3,
            revenue: 300,
            purchases: 0,
        };
        assert_eq!(report.months[2], march);
        assert_eq!(report.months[3].failed, 1);

        let expected = ProductResult {
            name: "橄欖油皂".into(),
            unit: "個".into(),
            made: 40,
            sold: 3,
            revenue: 300,
            unit_cost: Some(10.0), // 400 for 40, without the batch of unknown cost
        };
        assert_eq!(report.products, [expected]);
        assert_eq!(report.materials.len(), 1);
        assert_eq!(
            (report.materials[0].used, report.materials[0].wasted),
            (100.0, 7.0)
        );
    }
}
