//! Customers and what they have bought.

use sqlx::SqlitePool;

use crate::models::customer::{Customer, SaveCustomerRequest};
use crate::services::db_error::db_error;
use crate::services::items::check_name;

/// Includes archived customers. Only delivered orders count as owed.
pub async fn list(pool: &SqlitePool) -> Result<Vec<Customer>, String> {
    sqlx::query_as(
        "WITH amounts AS (
             SELECT o.customer_id, o.order_date, o.status,
                 (SELECT COALESCE(SUM(quantity * unit_price), 0)
                  FROM sales_items WHERE order_id = o.id) AS total,
                 (SELECT COALESCE(SUM(amount), 0)
                  FROM payments WHERE order_id = o.id AND voided_at IS NULL) AS paid
             FROM sales_orders o WHERE o.status != 'cancelled'
         )
         SELECT c.*, COUNT(a.customer_id) AS order_count,
             COALESCE(SUM(a.total), 0) AS total,
             COALESCE(SUM(CASE a.status WHEN 'delivered' THEN a.total - a.paid END), 0) AS owed,
             MAX(a.order_date) AS last_order_on
         FROM customers c LEFT JOIN amounts a ON a.customer_id = c.id
         GROUP BY c.id ORDER BY c.name",
    )
    .fetch_all(pool)
    .await
    .map_err(db_error)
}

pub async fn save(
    pool: &SqlitePool,
    id: Option<i64>,
    req: &SaveCustomerRequest,
) -> Result<i64, String> {
    let name = check_name(&req.name)?;
    let result = match id {
        Some(id) => sqlx::query(
            "UPDATE customers SET name = ?, phone = ?, email = ?, note = ? WHERE id = ?",
        )
        .bind(name)
        .bind(&req.phone)
        .bind(&req.email)
        .bind(&req.note)
        .bind(id),
        None => sqlx::query(
            "INSERT INTO customers (name, phone, email, note, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(name)
        .bind(&req.phone)
        .bind(&req.email)
        .bind(&req.note)
        .bind(chrono::Utc::now().to_rfc3339()),
    }
    .execute(pool)
    .await
    .map_err(db_error)?;
    if result.rows_affected() == 0 {
        return Err("查無此客戶".to_string());
    }
    Ok(id.unwrap_or_else(|| result.last_insert_rowid()))
}

/// Hides a customer from the lists, or shows them again. Orders are kept.
pub async fn set_archived(pool: &SqlitePool, id: i64, archived: bool) -> Result<(), String> {
    sqlx::query("UPDATE customers SET archived_at = ? WHERE id = ?")
        .bind(archived.then(|| chrono::Utc::now().to_rfc3339()))
        .bind(id)
        .execute(pool)
        .await
        .map(|_| ())
        .map_err(db_error)
}
