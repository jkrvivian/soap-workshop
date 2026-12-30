//! Suppliers. What was bought from them is in the movement history.

use sqlx::SqlitePool;

use crate::models::supplier::{SaveSupplierRequest, Supplier};
use crate::services::db_error::db_error;
use crate::services::items::check_name;

pub async fn list(pool: &SqlitePool) -> Result<Vec<Supplier>, String> {
    sqlx::query_as("SELECT * FROM suppliers ORDER BY name")
        .fetch_all(pool)
        .await
        .map_err(db_error)
}

pub async fn save(
    pool: &SqlitePool,
    id: Option<i64>,
    req: &SaveSupplierRequest,
) -> Result<i64, String> {
    let name = check_name(&req.name)?;
    let query = match id {
        Some(_) => sqlx::query(
            "UPDATE suppliers SET name = ?, contact = ?, phone = ?, email = ?, note = ?
             WHERE id = ?",
        ),
        None => sqlx::query(
            "INSERT INTO suppliers (name, contact, phone, email, note) VALUES (?, ?, ?, ?, ?)",
        ),
    }
    .bind(name)
    .bind(&req.contact)
    .bind(&req.phone)
    .bind(&req.email)
    .bind(&req.note);
    let query = match id {
        Some(id) => query.bind(id),
        None => query,
    };
    let result = query.execute(pool).await.map_err(db_error)?;
    if result.rows_affected() == 0 {
        return Err("查無此供應商".to_string());
    }
    Ok(id.unwrap_or_else(|| result.last_insert_rowid()))
}

pub async fn set_archived(pool: &SqlitePool, id: i64, archived: bool) -> Result<(), String> {
    sqlx::query("UPDATE suppliers SET archived_at = ? WHERE id = ?")
        .bind(archived.then(|| chrono::Utc::now().to_rfc3339()))
        .bind(id)
        .execute(pool)
        .await
        .map(|_| ())
        .map_err(db_error)
}
