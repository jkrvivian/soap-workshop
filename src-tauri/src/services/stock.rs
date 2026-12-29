//! Stock rules. Every stock change goes through `apply_movement`, so
//! `current_stock` always matches the movement history.

use sqlx::{SqliteConnection, SqlitePool};

use crate::models::movement::{Movement, NewMovement};

const REASONS: [&str; 8] = [
    "opening",
    "purchase",
    "production",
    "sale",
    "gift",
    "waste",
    "correction",
    "other",
];

/// Absorbs floating point noise such as 0.1 + 0.2.
pub fn round(value: f64) -> f64 {
    (value * 1_000_000.0).round() / 1_000_000.0
}

/// Applies one movement and returns the new stock.
/// Call it inside a transaction: it updates the item and writes the log.
pub async fn apply_movement(
    conn: &mut SqliteConnection,
    req: &NewMovement<'_>,
) -> Result<f64, String> {
    let (select_stock, update_stock) = match req.item_type {
        "material" => (
            "SELECT name, current_stock FROM materials WHERE id = ? AND deleted_at IS NULL",
            "UPDATE materials SET current_stock = ? WHERE id = ?",
        ),
        "product" => (
            "SELECT name, CAST(current_stock AS REAL) FROM products WHERE id = ? AND deleted_at IS NULL",
            "UPDATE products SET current_stock = ? WHERE id = ?",
        ),
        _ => return Err("不明的項目類型".to_string()),
    };

    if req.reason.is_some_and(|r| !REASONS.contains(&r)) {
        return Err("不明的異動原因".to_string());
    }
    let amount = req.amount;
    if !amount.is_finite() || amount < 0.0 {
        return Err("數量不可為負數".to_string());
    }
    if req.item_type == "product" && amount.fract() != 0.0 {
        return Err("產品數量必須是整數".to_string());
    }

    let (name, old_stock): (String, f64) = sqlx::query_as(select_stock)
        .bind(req.item_id)
        .fetch_optional(&mut *conn)
        .await
        .map_err(|e| e.to_string())?
        .ok_or("查無此項目，可能已被刪除")?;

    let new_stock = match req.action_type {
        "in" | "out" if amount == 0.0 => return Err("數量必須大於 0".to_string()),
        "in" => round(old_stock + amount),
        "out" => round(old_stock - amount),
        "adj" => amount, // adjustment sets the absolute value
        _ => return Err("不明的異動類型".to_string()),
    };
    if new_stock < 0.0 {
        return Err(format!(
            "「{name}」庫存不足：現有 {old_stock}，需要 {amount}"
        ));
    }

    sqlx::query(
        "INSERT INTO inventory_logs
         (item_id, item_type, action_type, change_amount, old_stock, new_stock,
          reason, batch_id, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(req.item_id)
    .bind(req.item_type)
    .bind(req.action_type)
    .bind(amount)
    .bind(old_stock)
    .bind(new_stock)
    .bind(req.reason)
    .bind(req.batch_id)
    .bind(req.note.map(str::trim).filter(|n| !n.is_empty()))
    .bind(chrono::Utc::now().to_rfc3339())
    .execute(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;

    sqlx::query(update_stock)
        .bind(new_stock)
        .bind(req.item_id)
        .execute(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;

    Ok(new_stock)
}

/// Newest first. `None` returns everything.
pub async fn list_movements(
    pool: &SqlitePool,
    limit: Option<i64>,
) -> Result<Vec<Movement>, String> {
    sqlx::query_as(
        "SELECT il.*, b.batch_no,
            COALESCE(m.name, p.name) AS item_name,
            COALESCE(m.unit, p.unit) AS item_unit
         FROM inventory_logs il
         LEFT JOIN materials m ON il.item_type = 'material' AND il.item_id = m.id
         LEFT JOIN products p ON il.item_type = 'product' AND il.item_id = p.id
         LEFT JOIN production_batches b ON b.id = il.batch_id
         ORDER BY il.id DESC
         LIMIT ?",
    )
    .bind(limit.unwrap_or(-1)) // SQLite reads a negative limit as none
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::testing::test_pool;
    use crate::models::material::CreateMaterialRequest;
    use crate::models::movement::CreateMovementRequest;
    use crate::models::product::CreateProductRequest;
    use crate::services::items;

    fn movement(item_type: &str, id: i64, action: &str, amount: f64) -> CreateMovementRequest {
        CreateMovementRequest {
            item_type: item_type.into(),
            item_id: id,
            action_type: action.into(),
            change_amount: amount,
            reason: None,
            note: None,
        }
    }

    async fn apply(pool: &SqlitePool, req: CreateMovementRequest) -> Result<f64, String> {
        let mut tx = pool.begin().await.unwrap();
        let result = apply_movement(&mut tx, &req.as_movement()).await?;
        tx.commit().await.unwrap();
        Ok(result)
    }

    async fn material(pool: &SqlitePool, stock: f64) -> i64 {
        let req = CreateMaterialRequest {
            name: "橄欖油".into(),
            category: "油品".into(),
            unit: "g".into(),
            current_stock: stock,
            low_stock_alert: Some(100.0),
            note: None,
        };
        items::create_material(pool, &req).await.unwrap()
    }

    async fn product(pool: &SqlitePool, stock: i64) -> i64 {
        let req = CreateProductRequest {
            name: "橄欖油皂".into(),
            category: "沐浴".into(),
            unit: "個".into(),
            current_stock: stock,
            low_stock_alert: None,
            note: None,
        };
        items::create_product(pool, &req).await.unwrap()
    }

    async fn log_count(pool: &SqlitePool) -> i64 {
        sqlx::query_scalar("SELECT COUNT(*) FROM inventory_logs")
            .fetch_one(pool)
            .await
            .unwrap()
    }

    #[tokio::test]
    async fn in_out_and_adjust_update_stock_and_history() {
        let (_dir, pool) = test_pool().await;
        let id = material(&pool, 0.1).await;

        assert_eq!(
            apply(&pool, movement("material", id, "in", 0.2)).await,
            Ok(0.3)
        );
        assert_eq!(
            apply(&pool, movement("material", id, "out", 0.3)).await,
            Ok(0.0)
        );
        assert_eq!(
            apply(&pool, movement("material", id, "adj", 750.0)).await,
            Ok(750.0)
        );
        assert_eq!(
            apply(&pool, movement("material", id, "adj", 0.0)).await,
            Ok(0.0)
        );

        assert_eq!(
            items::list_materials(&pool).await.unwrap()[0].current_stock,
            0.0
        );
        assert_eq!(log_count(&pool).await, 5); // opening stock + 4 movements
    }

    #[tokio::test]
    async fn rejects_invalid_movements_without_changing_anything() {
        let (_dir, pool) = test_pool().await;
        let m = material(&pool, 100.0).await;
        let p = product(&pool, 10).await;

        for bad in [
            movement("material", m, "out", 100.5),
            movement("material", m, "in", -5.0),
            movement("material", m, "in", 0.0),
            movement("material", m, "adj", f64::NAN),
            movement("material", m, "steal", 1.0),
            movement("customer", m, "in", 1.0),
            movement("material", 999, "in", 1.0),
            movement("product", p, "in", 1.5),
            movement("product", p, "out", 11.0),
        ] {
            assert!(apply(&pool, bad).await.is_err());
        }

        assert_eq!(
            items::list_materials(&pool).await.unwrap()[0].current_stock,
            100.0
        );
        assert_eq!(
            items::list_products(&pool).await.unwrap()[0].current_stock,
            10
        );
        assert_eq!(log_count(&pool).await, 2); // opening stock only
    }

    #[tokio::test]
    async fn rejects_movements_on_deleted_items() {
        let (_dir, pool) = test_pool().await;
        let id = product(&pool, 10).await;
        items::remove_product(&pool, id).await.unwrap();
        assert!(apply(&pool, movement("product", id, "in", 1.0))
            .await
            .is_err());
    }
}
