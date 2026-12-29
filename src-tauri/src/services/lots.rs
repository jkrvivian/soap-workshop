//! Purchase lots and average cost. `apply_movement` calls this for every
//! material movement, so lots never add up to more than the stock.

use sqlx::{SqliteConnection, SqlitePool};

use crate::models::movement::{NewMovement, Purchase};
use crate::models::supplier::Lot;
use crate::services::stock::{apply_movement, round};

/// Lots with something left, the first to expire first.
pub async fn list(pool: &SqlitePool) -> Result<Vec<Lot>, String> {
    sqlx::query_as(
        "SELECT l.*, m.name AS material_name, m.unit, s.name AS supplier_name, il.total_cost
         FROM material_lots l
         JOIN materials m ON m.id = l.material_id
         JOIN inventory_logs il ON il.id = l.log_id
         LEFT JOIN suppliers s ON s.id = il.supplier_id
         WHERE l.qty_remaining > 0 AND m.deleted_at IS NULL
         ORDER BY l.expires_on IS NULL, l.expires_on, l.id",
    )
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())
}

/// Throws away what is left of a lot, such as an expired one.
pub async fn discard(pool: &SqlitePool, lot_id: i64) -> Result<(), String> {
    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
    let (material_id, remaining): (i64, f64) = sqlx::query_as(
        "SELECT material_id, qty_remaining FROM material_lots
         WHERE id = ? AND qty_remaining > 0",
    )
    .bind(lot_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|e| e.to_string())?
    .ok_or("這批原料已經用完")?;
    apply_movement(
        &mut tx,
        &NewMovement {
            item_type: "material",
            item_id: material_id,
            action_type: "out",
            amount: remaining,
            reason: Some("waste"),
            lot_id: Some(lot_id),
            ..Default::default()
        },
    )
    .await?;
    tx.commit().await.map_err(|e| e.to_string())
}

/// Keeps lots and the average cost in step with a movement just logged.
pub async fn track(
    conn: &mut SqliteConnection,
    req: &NewMovement<'_>,
    log_id: i64,
    old_stock: f64,
    new_stock: f64,
) -> Result<(), String> {
    let change = round(new_stock - old_stock);
    if let Some(original) = req.reverses_log_id {
        if change > 0.0 {
            give_back(conn, original).await?;
        } else {
            let lot: Option<(i64, f64, f64)> = sqlx::query_as(
                "SELECT id, qty_received, qty_remaining FROM material_lots WHERE log_id = ?",
            )
            .bind(original)
            .fetch_optional(&mut *conn)
            .await
            .map_err(|e| e.to_string())?;
            match lot {
                Some((_, received, remaining)) if remaining < received => {
                    return Err("這批原料已經使用過，無法復原進貨；請改用校準修正數量".to_string())
                }
                Some((lot_id, ..)) => take(conn, log_id, lot_id, -change).await?,
                None => consume(conn, req.item_id, log_id, old_stock, -change).await?,
            }
        }
        return update_average_cost(conn, req.item_id).await;
    }

    if let Some(purchase) = req.purchase {
        add_lot(conn, req.item_id, log_id, change, purchase).await?;
        return update_average_cost(conn, req.item_id).await;
    }
    if change < 0.0 {
        match req.lot_id {
            Some(lot_id) => take(conn, log_id, lot_id, -change).await?,
            None => consume(conn, req.item_id, log_id, old_stock, -change).await?,
        }
    }
    Ok(())
}

async fn add_lot(
    conn: &mut SqliteConnection,
    material_id: i64,
    log_id: i64,
    quantity: f64,
    purchase: &Purchase,
) -> Result<(), String> {
    sqlx::query(
        "INSERT INTO material_lots
         (material_id, log_id, received_on, expires_on, qty_received, qty_remaining)
         VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
    )
    .bind(material_id)
    .bind(log_id)
    .bind(purchase.received_on.to_string())
    .bind(purchase.expires_on.map(|d| d.to_string()))
    .bind(quantity)
    .execute(conn)
    .await
    .map(|_| ())
    .map_err(|e| e.to_string())
}

/// Stock without a lot is the oldest, so it goes first. Then the lots, the
/// first to expire first.
async fn consume(
    conn: &mut SqliteConnection,
    material_id: i64,
    log_id: i64,
    old_stock: f64,
    quantity: f64,
) -> Result<(), String> {
    let lots: Vec<(i64, f64)> = sqlx::query_as(
        "SELECT id, qty_remaining FROM material_lots
         WHERE material_id = ? AND qty_remaining > 0
         ORDER BY expires_on IS NULL, expires_on, received_on, id",
    )
    .bind(material_id)
    .fetch_all(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;

    let in_lots: f64 = lots.iter().map(|(_, remaining)| remaining).sum();
    let without_lot = round(old_stock - in_lots).max(0.0);
    let mut left = round(quantity - without_lot);
    for (lot_id, remaining) in lots {
        if left <= 0.0 {
            break;
        }
        let used = left.min(remaining);
        take(conn, log_id, lot_id, used).await?;
        left = round(left - used);
    }
    Ok(())
}

async fn take(
    conn: &mut SqliteConnection,
    log_id: i64,
    lot_id: i64,
    quantity: f64,
) -> Result<(), String> {
    sqlx::query(
        "UPDATE material_lots SET qty_remaining = ROUND(qty_remaining - ?, 6) WHERE id = ?",
    )
    .bind(quantity)
    .bind(lot_id)
    .execute(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    sqlx::query("INSERT INTO lot_usage (log_id, lot_id, quantity) VALUES (?, ?, ?)")
        .bind(log_id)
        .bind(lot_id)
        .bind(quantity)
        .execute(conn)
        .await
        .map(|_| ())
        .map_err(|e| e.to_string())
}

async fn give_back(conn: &mut SqliteConnection, original_log: i64) -> Result<(), String> {
    sqlx::query(
        "UPDATE material_lots SET qty_remaining = ROUND(qty_remaining + u.quantity, 6)
         FROM lot_usage u WHERE u.lot_id = material_lots.id AND u.log_id = ?",
    )
    .bind(original_log)
    .execute(conn)
    .await
    .map(|_| ())
    .map_err(|e| e.to_string())
}

/// Replays the history, leaving out undone movements. Stock of unknown cost
/// takes the cost of the first purchase that has one.
async fn update_average_cost(conn: &mut SqliteConnection, material_id: i64) -> Result<(), String> {
    let history: Vec<(f64, f64, Option<i64>)> = sqlx::query_as(
        "SELECT old_stock, new_stock, total_cost FROM inventory_logs il
         WHERE item_type = 'material' AND item_id = ? AND reverses_log_id IS NULL
           AND NOT EXISTS (SELECT 1 FROM inventory_logs r WHERE r.reverses_log_id = il.id)
         ORDER BY id",
    )
    .bind(material_id)
    .fetch_all(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;

    let mut stock = 0.0_f64;
    let mut average: Option<f64> = None;
    for (before, after, total_cost) in history {
        let change = after - before;
        if let Some(cost) = total_cost {
            let cost = cost as f64;
            average = Some(match average {
                Some(average) => (stock * average + cost) / (stock + change),
                None => cost / change,
            });
        }
        stock = (stock + change).max(0.0);
    }
    sqlx::query("UPDATE materials SET avg_unit_cost = ? WHERE id = ?")
        .bind(average)
        .bind(material_id)
        .execute(conn)
        .await
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::testing::test_pool;
    use crate::models::movement::CreateMovementRequest;
    use crate::services::batches::tests::{day, material, stock_of};
    use crate::services::items;
    use crate::services::stock::{list_movements, undo};

    fn movement(id: i64, action: &str, amount: f64) -> CreateMovementRequest {
        CreateMovementRequest {
            item_type: "material".into(),
            item_id: id,
            action_type: action.into(),
            change_amount: amount,
            reason: None,
            note: None,
            purchase: None,
        }
    }

    fn purchase(id: i64, amount: f64, cost: Option<i64>, expires: &str) -> CreateMovementRequest {
        CreateMovementRequest {
            reason: Some("purchase".into()),
            purchase: Some(Purchase {
                supplier_id: None,
                total_cost: cost,
                received_on: day("2026-01-01"),
                expires_on: (!expires.is_empty()).then(|| day(expires)),
            }),
            ..movement(id, "in", amount)
        }
    }

    async fn apply(pool: &SqlitePool, req: CreateMovementRequest) -> Result<f64, String> {
        let mut tx = pool.begin().await.unwrap();
        let result = apply_movement(&mut tx, &req.as_movement()).await?;
        tx.commit().await.unwrap();
        Ok(result)
    }

    /// What is left in each lot, the first to expire first
    async fn left(pool: &SqlitePool) -> Vec<f64> {
        let lots = list(pool).await.unwrap();
        lots.iter().map(|l| l.qty_remaining).collect()
    }

    async fn average(pool: &SqlitePool) -> Option<f64> {
        items::list_materials(pool).await.unwrap()[0].avg_unit_cost
    }

    #[tokio::test]
    async fn uses_the_oldest_stock_first_and_undo_is_exact() {
        let (_dir, pool) = test_pool().await;
        let oil = material(&pool, "橄欖油", "g", 100.0).await;
        for (amount, expires) in [(300.0, ""), (200.0, "2027-06-01"), (100.0, "2027-01-01")] {
            apply(&pool, purchase(oil, amount, None, expires))
                .await
                .unwrap();
        }
        assert_eq!(left(&pool).await, [100.0, 200.0, 300.0]);

        // 100 without a lot, 100 expiring first, then 50 from the next
        apply(&pool, movement(oil, "out", 250.0)).await.unwrap();
        assert_eq!(left(&pool).await, [150.0, 300.0]);
        let used = list_movements(&pool, Some(1)).await.unwrap()[0].id;
        undo(&pool, used).await.unwrap();
        assert_eq!(left(&pool).await, [100.0, 200.0, 300.0]);

        // Counting less than expected uses up lots as well.
        apply(&pool, movement(oil, "adj", 310.0)).await.unwrap();
        assert_eq!(left(&pool).await, [10.0, 300.0]);
        apply(&pool, movement(oil, "out", 310.0)).await.unwrap();
        assert!(left(&pool).await.is_empty());
    }

    #[tokio::test]
    async fn averages_cost_over_the_stock_on_hand() {
        let (_dir, pool) = test_pool().await;
        let oil = material(&pool, "橄欖油", "g", 100.0).await;
        apply(&pool, purchase(oil, 100.0, None, "")).await.unwrap();
        assert_eq!(average(&pool).await, None);
        apply(&pool, purchase(oil, 200.0, Some(100), ""))
            .await
            .unwrap();
        assert_eq!(average(&pool).await, Some(0.5));

        apply(&pool, movement(oil, "out", 300.0)).await.unwrap(); // 100 left at 0.5
        apply(&pool, purchase(oil, 100.0, Some(100), ""))
            .await
            .unwrap();
        assert_eq!(average(&pool).await, Some(0.75));

        let last = list_movements(&pool, Some(1)).await.unwrap()[0].id;
        undo(&pool, last).await.unwrap();
        assert_eq!(average(&pool).await, Some(0.5));
        assert_eq!(stock_of(&pool, oil).await, 100.0);
    }

    #[tokio::test]
    async fn a_used_purchase_cannot_be_undone() {
        let (_dir, pool) = test_pool().await;
        let oil = material(&pool, "橄欖油", "g", 0.0).await;
        apply(&pool, purchase(oil, 100.0, Some(50), ""))
            .await
            .unwrap();
        let bought = list_movements(&pool, Some(1)).await.unwrap()[0].id;
        apply(&pool, movement(oil, "out", 10.0)).await.unwrap();
        apply(&pool, movement(oil, "in", 50.0)).await.unwrap(); // stock alone would allow it
        assert!(undo(&pool, bought).await.is_err());
        assert_eq!(stock_of(&pool, oil).await, 140.0);
        assert_eq!(left(&pool).await, [90.0]);
    }

    #[tokio::test]
    async fn discards_one_lot() {
        let (_dir, pool) = test_pool().await;
        let oil = material(&pool, "橄欖油", "g", 100.0).await;
        apply(&pool, purchase(oil, 50.0, None, "2026-02-01"))
            .await
            .unwrap();
        apply(&pool, purchase(oil, 70.0, None, "2027-02-01"))
            .await
            .unwrap();
        let expired = list(&pool).await.unwrap()[0].id;
        discard(&pool, expired).await.unwrap();
        assert_eq!(left(&pool).await, [70.0]);
        assert_eq!(stock_of(&pool, oil).await, 170.0);
        assert!(discard(&pool, expired).await.is_err());
    }

    #[tokio::test]
    async fn rejects_impossible_purchases() {
        let (_dir, pool) = test_pool().await;
        let oil = material(&pool, "橄欖油", "g", 0.0).await;
        let mut wrong_action = purchase(oil, 1.0, None, "");
        wrong_action.action_type = "adj".into();
        for bad in [
            purchase(oil, 1.0, Some(-1), ""),
            purchase(oil, 1.0, None, "2025-12-31"), // expired before it arrived
            wrong_action,
        ] {
            assert!(apply(&pool, bad).await.is_err());
        }
        assert_eq!(stock_of(&pool, oil).await, 0.0);
    }
}
