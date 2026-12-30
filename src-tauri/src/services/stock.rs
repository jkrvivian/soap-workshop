//! Stock rules. Every stock change goes through `apply_movement`, so
//! `current_stock` always matches the movement history.

use sqlx::{SqliteConnection, SqlitePool};

use crate::models::movement::{Movement, NewMovement};
use crate::services::db_error::db_error;
use crate::services::lots;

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
            "SELECT name, current_stock FROM materials WHERE id = ? AND (deleted_at IS NULL OR ?)",
            "UPDATE materials SET current_stock = ? WHERE id = ?",
        ),
        "product" => (
            "SELECT name, CAST(current_stock AS REAL) FROM products WHERE id = ? AND (deleted_at IS NULL OR ?)",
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

    if let Some(purchase) = req.purchase {
        if req.item_type != "material" || req.action_type != "in" {
            return Err("只有原料入庫可以記錄進貨資料".to_string());
        }
        if purchase.total_cost.is_some_and(|c| c < 0) {
            return Err("進貨金額不可為負數".to_string());
        }
        if purchase
            .expires_on
            .is_some_and(|d| d < purchase.received_on)
        {
            return Err("有效期限不可早於進貨日期".to_string());
        }
    }

    let (name, old_stock): (String, f64) = sqlx::query_as(select_stock)
        .bind(req.item_id)
        .bind(req.reverses_log_id.is_some()) // undoing works on deleted items too
        .fetch_optional(&mut *conn)
        .await
        .map_err(db_error)?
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

    let log_id = sqlx::query(
        "INSERT INTO inventory_logs
         (item_id, item_type, action_type, change_amount, old_stock, new_stock,
          reason, batch_id, order_id, reverses_log_id, supplier_id, total_cost, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(req.item_id)
    .bind(req.item_type)
    .bind(req.action_type)
    .bind(amount)
    .bind(old_stock)
    .bind(new_stock)
    .bind(req.reason)
    .bind(req.batch_id)
    .bind(req.order_id)
    .bind(req.reverses_log_id)
    .bind(req.purchase.and_then(|p| p.supplier_id))
    .bind(req.purchase.and_then(|p| p.total_cost))
    .bind(req.note.map(str::trim).filter(|n| !n.is_empty()))
    .bind(chrono::Utc::now().to_rfc3339())
    .execute(&mut *conn)
    .await
    .map_err(db_error)?
    .last_insert_rowid();

    sqlx::query(update_stock)
        .bind(new_stock)
        .bind(req.item_id)
        .execute(&mut *conn)
        .await
        .map_err(db_error)?;

    if req.item_type == "material" {
        lots::track(conn, req, log_id, old_stock, new_stock).await?;
    }
    Ok(new_stock)
}

/// Adds the opposite movement, linked to the original. History is never edited.
pub async fn reverse(conn: &mut SqliteConnection, log_id: i64, note: &str) -> Result<(), String> {
    let (item_type, item_id, effect, order_id): (String, i64, f64, Option<i64>) = sqlx::query_as(
        "SELECT item_type, item_id, new_stock - old_stock, order_id FROM inventory_logs
         WHERE id = ?1 AND reverses_log_id IS NULL
           AND NOT EXISTS (SELECT 1 FROM inventory_logs WHERE reverses_log_id = ?1)",
    )
    .bind(log_id)
    .fetch_optional(&mut *conn)
    .await
    .map_err(db_error)?
    .ok_or("這筆異動無法復原，可能已經復原過")?;
    let amount = round(effect.abs());
    if amount == 0.0 {
        return Err("這筆異動沒有改變庫存".to_string());
    }
    apply_movement(
        conn,
        &NewMovement {
            item_type: &item_type,
            item_id,
            action_type: if effect > 0.0 { "out" } else { "in" },
            amount,
            reason: Some("correction"),
            note: Some(note),
            order_id,
            reverses_log_id: Some(log_id),
            ..Default::default()
        },
    )
    .await?;
    Ok(())
}

/// Undoes a movement typed in by hand. Batches and orders have their own steps.
pub async fn undo(pool: &SqlitePool, log_id: i64) -> Result<(), String> {
    let mut tx = pool.begin().await.map_err(db_error)?;
    let is_manual: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM inventory_logs
         WHERE id = ? AND batch_id IS NULL AND order_id IS NULL)",
    )
    .bind(log_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(db_error)?;
    if !is_manual {
        return Err("批次與訂單的異動請從該批次或訂單處理".to_string());
    }
    reverse(&mut tx, log_id, "復原異動").await?;
    tx.commit().await.map_err(db_error)
}

macro_rules! select_movements {
    ($tail:literal) => {
        concat!(
            "SELECT il.*, b.batch_no, s.name AS supplier_name,
                CASE
                    WHEN il.reverses_log_id IS NOT NULL THEN NULL
                    WHEN il.order_id IS NOT NULL THEN o.delivered_on
                    -- Later ones are for packing, which has no day of its own.
                    WHEN il.batch_id IS NOT NULL THEN
                        CASE WHEN b.ended_at IS NULL OR il.created_at < b.ended_at
                             THEN b.started_on END
                    ELSE l.received_on
                END AS happened_on,
                COALESCE(m.name, p.name) AS item_name,
                COALESCE(m.unit, p.unit) AS item_unit,
                m.display_unit AS item_display_unit,
                EXISTS (SELECT 1 FROM inventory_logs r WHERE r.reverses_log_id = il.id) AS is_undone,
                il.batch_id IS NULL AND il.order_id IS NULL AND il.reverses_log_id IS NULL
                    AND il.new_stock != il.old_stock
                    AND NOT EXISTS (SELECT 1 FROM inventory_logs r WHERE r.reverses_log_id = il.id)
                    AS can_undo
             FROM inventory_logs il
             LEFT JOIN materials m ON il.item_type = 'material' AND il.item_id = m.id
             LEFT JOIN products p ON il.item_type = 'product' AND il.item_id = p.id
             LEFT JOIN production_batches b ON b.id = il.batch_id
             LEFT JOIN suppliers s ON s.id = il.supplier_id
             LEFT JOIN sales_orders o ON o.id = il.order_id
             LEFT JOIN material_lots l ON l.log_id = il.id ",
            $tail
        )
    };
}

/// Newest first. `None` returns everything.
pub async fn list_movements(
    pool: &SqlitePool,
    limit: Option<i64>,
) -> Result<Vec<Movement>, String> {
    sqlx::query_as(select_movements!("ORDER BY il.id DESC LIMIT ?"))
        .bind(limit.unwrap_or(-1)) // SQLite reads a negative limit as none
        .fetch_all(pool)
        .await
        .map_err(db_error)
}

/// What was bought from suppliers, newest first. Undone purchases are left out.
pub async fn list_purchases(pool: &SqlitePool) -> Result<Vec<Movement>, String> {
    sqlx::query_as(select_movements!(
        "WHERE il.supplier_id IS NOT NULL AND NOT is_undone ORDER BY il.id DESC"
    ))
    .fetch_all(pool)
    .await
    .map_err(db_error)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::testing::test_pool;
    use crate::models::material::CreateMaterialRequest;
    use crate::models::movement::{CreateMovementRequest, Purchase};
    use crate::models::product::CreateProductRequest;
    use crate::models::supplier::SaveSupplierRequest;
    use crate::services::{items, suppliers};

    fn movement(item_type: &str, id: i64, action: &str, amount: f64) -> CreateMovementRequest {
        CreateMovementRequest {
            item_type: item_type.into(),
            item_id: id,
            action_type: action.into(),
            change_amount: amount,
            reason: None,
            note: None,
            purchase: None,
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
            display_unit: None,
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
            price: None,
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
    async fn undo_adds_a_linked_movement_once() {
        let (_dir, pool) = test_pool().await;
        let id = material(&pool, 100.0).await;
        apply(&pool, movement("material", id, "out", 30.0))
            .await
            .unwrap();
        apply(&pool, movement("material", id, "adj", 50.0))
            .await
            .unwrap();

        // Newest first: adjust, out, opening stock
        let logs = list_movements(&pool, None).await.unwrap();
        assert!(undo(&pool, logs[2].id).await.is_err()); // only 50 of the 100 are left
        undo(&pool, logs[0].id).await.unwrap();
        undo(&pool, logs[1].id).await.unwrap();
        assert!(undo(&pool, logs[1].id).await.is_err());

        let logs = list_movements(&pool, None).await.unwrap();
        assert_eq!(logs[0].new_stock, 100.0);
        assert!(undo(&pool, logs[0].id).await.is_err()); // an undo can't be undone
        assert_eq!(logs.iter().filter(|l| l.can_undo).count(), 1);
        assert_eq!(logs.len(), 5);
    }

    #[tokio::test]
    async fn lists_purchases_from_suppliers_that_were_not_undone() {
        let (_dir, pool) = test_pool().await;
        let id = material(&pool, 100.0).await;
        let supplier = SaveSupplierRequest {
            name: "油行".into(),
            contact: None,
            phone: None,
            email: None,
            note: None,
        };
        let supplier = suppliers::save(&pool, None, &supplier).await.unwrap();
        for (amount, supplier_id) in [
            (1.0, Some(supplier)),
            (2.0, None),
            (3.0, Some(supplier)),
            (4.0, Some(supplier)),
        ] {
            let purchase = CreateMovementRequest {
                purchase: Some(Purchase {
                    supplier_id,
                    total_cost: Some(50),
                    received_on: "2026-01-01".parse().unwrap(),
                    expires_on: None,
                }),
                ..movement("material", id, "in", amount)
            };
            apply(&pool, purchase).await.unwrap();
        }
        let bought = list_movements(&pool, Some(2)).await.unwrap()[1].id;
        undo(&pool, bought).await.unwrap();

        let purchases = list_purchases(&pool).await.unwrap();
        let amounts: Vec<_> = purchases.iter().map(|p| p.change_amount).collect();
        assert_eq!(amounts, [4.0, 1.0]);
        assert_eq!(purchases[0].supplier_name.as_deref(), Some("油行"));
        // The day it arrived, not the day it was typed in
        assert_eq!(purchases[0].happened_on.as_deref(), Some("2026-01-01"));

        // The same as filtering the whole history
        let mut all = list_movements(&pool, None).await.unwrap();
        all.retain(|m| m.supplier_id.is_some() && !m.is_undone);
        assert_eq!(format!("{purchases:?}"), format!("{all:?}"));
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
