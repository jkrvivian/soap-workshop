//! Production batches: planned -> curing -> finished, or cancelled / failed.
//! Each step that changes stock does so completely or not at all.

use chrono::{Days, NaiveDate};
use sqlx::{SqliteConnection, SqlitePool};

use crate::models::batch::{Batch, BatchItem, CreateBatchRequest};
use crate::models::movement::NewMovement;
use crate::models::recipe::Ingredient;
use crate::services::recipes::check_ingredients;
use crate::services::stock::apply_movement;

/// Unfinished batches first, by the day they are ready, then the newest.
pub async fn list(pool: &SqlitePool) -> Result<Vec<Batch>, String> {
    let mut batches: Vec<Batch> = sqlx::query_as(
        "SELECT b.*, r.name AS recipe_name, r.version AS recipe_version,
                p.name AS product_name, p.unit AS product_unit
         FROM production_batches b
         JOIN recipes r ON r.id = b.recipe_id
         JOIN products p ON p.id = b.product_id
         ORDER BY CASE b.status WHEN 'curing' THEN 0 WHEN 'planned' THEN 1 ELSE 2 END,
                  CASE b.status WHEN 'curing' THEN b.ready_on END,
                  b.id DESC",
    )
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())?;
    let items: Vec<BatchItem> = sqlx::query_as(
        "SELECT i.*, m.name AS material_name, m.unit, m.current_stock
         FROM batch_materials i JOIN materials m ON m.id = i.material_id ORDER BY i.rowid",
    )
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())?;

    let mut by_batch = std::collections::HashMap::<i64, Vec<BatchItem>>::new();
    for item in items {
        by_batch.entry(item.batch_id).or_default().push(item);
    }
    for batch in &mut batches {
        batch.items = by_batch.remove(&batch.id).unwrap_or_default();
        let used = || batch.items.iter().filter(|i| i.actual_qty > Some(0.0));
        batch.is_cost_complete = used().count() > 0 && used().all(|i| i.unit_cost.is_some());
        batch.cost = used()
            .map(|i| i.actual_qty.unwrap_or(0.0) * i.unit_cost.unwrap_or(0.0))
            .sum();
    }
    Ok(batches)
}

pub async fn create(
    pool: &SqlitePool,
    req: &CreateBatchRequest,
    today: NaiveDate,
) -> Result<i64, String> {
    if req.planned_qty < 1 {
        return Err("預計產量至少為 1".to_string());
    }
    check_ingredients(&req.items, true)?;

    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
    let id = sqlx::query(
        "INSERT INTO production_batches
         (recipe_id, product_id, status, planned_qty, cure_days, note, created_at)
         SELECT id, product_id, 'planned', ?, cure_days, ?, ?
         FROM recipes r WHERE id = ? AND archived_at IS NULL
         AND EXISTS(SELECT 1 FROM recipe_items WHERE recipe_id = r.id)",
    )
    .bind(req.planned_qty)
    .bind(&req.note)
    .bind(chrono::Utc::now().to_rfc3339())
    .bind(req.recipe_id)
    .execute(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;
    if id.rows_affected() == 0 {
        return Err("無法使用此配方，可能已有新版本或尚未填寫用料，請重新選擇".to_string());
    }
    let id = id.last_insert_rowid();

    for item in req.items.iter().filter(|i| i.quantity > 0.0) {
        sqlx::query(
            "INSERT INTO batch_materials (batch_id, material_id, stage, planned_qty)
             VALUES (?, ?, ?, ?)",
        )
        .bind(id)
        .bind(item.material_id)
        .bind(&item.stage)
        .bind(item.quantity)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
    }
    if let Some(day) = req.started_on {
        start_in(&mut tx, id, day, &req.items, today).await?;
    }
    tx.commit().await.map_err(|e| e.to_string())?;
    Ok(id)
}

/// Deducts the ingredients and starts curing. `items` holds the actual amounts.
pub async fn start(
    pool: &SqlitePool,
    id: i64,
    started_on: NaiveDate,
    items: &[Ingredient],
    today: NaiveDate,
) -> Result<(), String> {
    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
    start_in(&mut tx, id, started_on, items, today).await?;
    tx.commit().await.map_err(|e| e.to_string())
}

async fn start_in(
    conn: &mut SqliteConnection,
    id: i64,
    started_on: NaiveDate,
    items: &[Ingredient],
    today: NaiveDate,
) -> Result<(), String> {
    if started_on > today {
        return Err("製作日期不可晚於今天".to_string());
    }
    let prefix = started_on.format("%Y%m%d").to_string();
    let same_day: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM production_batches WHERE batch_no LIKE ? || '-%'")
            .bind(&prefix)
            .fetch_one(&mut *conn)
            .await
            .map_err(|e| e.to_string())?;
    let cure_days: i64 = sqlx::query_scalar(
        "UPDATE production_batches SET status = 'curing', batch_no = ?, started_on = ?
         WHERE id = ? AND status = 'planned' RETURNING cure_days",
    )
    .bind(format!("{prefix}-{}", letters(same_day)))
    .bind(started_on.to_string())
    .bind(id)
    .fetch_optional(&mut *conn)
    .await
    .map_err(|e| e.to_string())?
    .ok_or("這個批次不是計畫中，無法開始")?;
    sqlx::query("UPDATE production_batches SET ready_on = ? WHERE id = ?")
        .bind((started_on + Days::new(cure_days as u64)).to_string())
        .bind(id)
        .execute(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    deduct(conn, id, "start", items).await
}

/// Deducts the packaging and adds the usable products to stock.
pub async fn finish(
    pool: &SqlitePool,
    id: i64,
    actual_qty: i64,
    items: &[Ingredient],
) -> Result<(), String> {
    if actual_qty < 1 {
        return Err("可用數量至少為 1；若全部不可用，請記錄為失敗".to_string());
    }
    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
    end(&mut tx, id, "curing", "finished", None).await?;
    let product_id: i64 = sqlx::query_scalar(
        "UPDATE production_batches SET actual_qty = ? WHERE id = ? RETURNING product_id",
    )
    .bind(actual_qty)
    .bind(id)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| e.to_string())?;
    deduct(&mut tx, id, "finish", items).await?;
    apply_movement(
        &mut tx,
        &NewMovement {
            item_type: "product",
            item_id: product_id,
            action_type: "in",
            amount: actual_qty as f64,
            reason: Some("production"),
            batch_id: Some(id),
            ..Default::default()
        },
    )
    .await?;
    tx.commit().await.map_err(|e| e.to_string())
}

/// The ingredients stay deducted: they were used.
pub async fn fail(pool: &SqlitePool, id: i64, reason: &str) -> Result<(), String> {
    let reason = reason.trim();
    if reason.is_empty() {
        return Err("請填寫失敗原因".to_string());
    }
    let mut conn = pool.acquire().await.map_err(|e| e.to_string())?;
    end(&mut conn, id, "curing", "failed", Some(reason)).await
}

/// Only before the start, so there is no stock to give back.
pub async fn cancel(pool: &SqlitePool, id: i64) -> Result<(), String> {
    let mut conn = pool.acquire().await.map_err(|e| e.to_string())?;
    end(&mut conn, id, "planned", "cancelled", None).await
}

async fn end(
    conn: &mut SqliteConnection,
    id: i64,
    from: &str,
    to: &str,
    reason: Option<&str>,
) -> Result<(), String> {
    let result = sqlx::query(
        "UPDATE production_batches SET status = ?, end_reason = ?, ended_at = ?
         WHERE id = ? AND status = ?",
    )
    .bind(to)
    .bind(reason)
    .bind(chrono::Utc::now().to_rfc3339())
    .bind(id)
    .bind(from)
    .execute(conn)
    .await
    .map_err(|e| e.to_string())?;
    if result.rows_affected() == 0 {
        return Err("批次狀態已改變，請重新整理".to_string());
    }
    Ok(())
}

/// Takes the amounts for one stage out of stock and records them on the batch.
async fn deduct(
    conn: &mut SqliteConnection,
    batch_id: i64,
    stage: &str,
    items: &[Ingredient],
) -> Result<(), String> {
    check_ingredients(items, true)?;
    // Whatever is not listed was not used.
    sqlx::query("UPDATE batch_materials SET actual_qty = 0 WHERE batch_id = ? AND stage = ?")
        .bind(batch_id)
        .bind(stage)
        .execute(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    for item in items
        .iter()
        .filter(|i| i.stage == stage && i.quantity > 0.0)
    {
        apply_movement(
            conn,
            &NewMovement {
                item_type: "material",
                item_id: item.material_id,
                action_type: "out",
                amount: item.quantity,
                reason: Some("production"),
                batch_id: Some(batch_id),
                ..Default::default()
            },
        )
        .await?;
        sqlx::query(
            "INSERT INTO batch_materials
             (batch_id, material_id, stage, planned_qty, actual_qty, unit_cost)
             VALUES (?1, ?2, ?3, 0, ?4, (SELECT avg_unit_cost FROM materials WHERE id = ?2))
             ON CONFLICT DO UPDATE
             SET actual_qty = excluded.actual_qty, unit_cost = excluded.unit_cost",
        )
        .bind(batch_id)
        .bind(item.material_id)
        .bind(stage)
        .bind(item.quantity)
        .execute(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// 0 -> A, 25 -> Z, 26 -> AA
fn letters(mut n: i64) -> String {
    let mut result = String::new();
    loop {
        result.insert(0, (b'A' + (n % 26) as u8) as char);
        n = n / 26 - 1;
        if n < 0 {
            return result;
        }
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::db::testing::test_pool;
    use crate::models::material::CreateMaterialRequest;
    use crate::models::product::CreateProductRequest;
    use crate::models::recipe::SaveRecipeRequest;
    use crate::services::{items, recipes};

    pub fn day(value: &str) -> NaiveDate {
        value.parse().unwrap()
    }

    pub async fn material(pool: &SqlitePool, name: &str, unit: &str, stock: f64) -> i64 {
        let req = CreateMaterialRequest {
            name: name.into(),
            category: "添加物".into(),
            unit: unit.into(),
            current_stock: stock,
            low_stock_alert: None,
            note: None,
        };
        items::create_material(pool, &req).await.unwrap()
    }

    pub async fn product(pool: &SqlitePool, name: &str, stock: i64) -> i64 {
        let req = CreateProductRequest {
            name: name.into(),
            category: "沐浴".into(),
            unit: "個".into(),
            current_stock: stock,
            low_stock_alert: None,
            price: None,
            note: None,
        };
        items::create_product(pool, &req).await.unwrap()
    }

    pub fn use_of(material_id: i64, stage: &str, quantity: f64) -> Ingredient {
        Ingredient {
            material_id,
            stage: stage.into(),
            quantity,
        }
    }

    pub async fn stock_of(pool: &SqlitePool, material_id: i64) -> f64 {
        sqlx::query_scalar("SELECT current_stock FROM materials WHERE id = ?")
            .bind(material_id)
            .fetch_one(pool)
            .await
            .unwrap()
    }

    struct Studio {
        oil: i64,
        lye: i64,
        paper: i64,
        product: i64,
        recipe: i64,
        request: SaveRecipeRequest,
    }

    async fn studio(pool: &SqlitePool) -> Studio {
        let oil = material(pool, "橄欖油", "g", 1000.0).await;
        let lye = material(pool, "氫氧化鈉", "g", 100.0).await;
        let paper = material(pool, "包裝紙", "張", 30.0).await;
        let product = product(pool, "橄欖油皂", 0).await;
        let request = SaveRecipeRequest {
            product_id: product,
            name: "經典橄欖".into(),
            yield_qty: 10,
            cure_days: 30,
            note: None,
            items: vec![
                use_of(oil, "start", 700.0),
                use_of(lye, "start", 90.0),
                use_of(paper, "finish", 10.0),
            ],
        };
        let recipe = recipes::save(pool, None, &request).await.unwrap();
        Studio {
            oil,
            lye,
            paper,
            product,
            recipe,
            request,
        }
    }

    fn batch_of(s: &Studio, started_on: Option<&str>) -> CreateBatchRequest {
        CreateBatchRequest {
            recipe_id: s.recipe,
            planned_qty: 10,
            items: s.request.items.clone(),
            note: None,
            started_on: started_on.map(day),
        }
    }

    #[tokio::test]
    async fn a_batch_goes_from_recipe_to_stock() {
        let (_dir, pool) = test_pool().await;
        let s = studio(&pool).await;
        let today = day("2026-12-29");

        let id = create(&pool, &batch_of(&s, None), today).await.unwrap();
        assert_eq!(stock_of(&pool, s.oil).await, 1000.0); // planning changes nothing

        let actual = [use_of(s.oil, "start", 710.0), use_of(s.lye, "start", 90.0)];
        start(&pool, id, today, &actual, today).await.unwrap();
        let batch = &list(&pool).await.unwrap()[0];
        assert_eq!(batch.batch_no.as_deref(), Some("20261229-A"));
        assert_eq!(batch.ready_on.as_deref(), Some("2027-01-28"));
        assert_eq!(stock_of(&pool, s.oil).await, 290.0);
        assert_eq!(stock_of(&pool, s.paper).await, 30.0);
        // Curing bars are not stock yet.
        assert_eq!(
            items::list_products(&pool).await.unwrap()[0].current_stock,
            0
        );
        assert!(start(&pool, id, today, &actual, today).await.is_err());

        finish(&pool, id, 9, &[use_of(s.paper, "finish", 9.0)])
            .await
            .unwrap();
        assert_eq!(
            items::list_products(&pool).await.unwrap()[0].current_stock,
            9
        );
        assert_eq!(stock_of(&pool, s.paper).await, 21.0);
        assert!(finish(&pool, id, 9, &[]).await.is_err());
        assert_eq!(
            items::list_products(&pool).await.unwrap()[0].current_stock,
            9
        );

        let batch = &list(&pool).await.unwrap()[0];
        assert_eq!(batch.status, "finished");
        assert_eq!(batch.items[0].planned_qty, 700.0);
        assert_eq!(batch.items[0].actual_qty, Some(710.0));
    }

    #[tokio::test]
    async fn a_shortage_changes_nothing() {
        let (_dir, pool) = test_pool().await;
        let s = studio(&pool).await;
        let today = day("2026-12-29");

        // Oil is enough, lye is not: the oil must come back.
        let mut req = batch_of(&s, Some("2026-12-29"));
        req.items[1].quantity = 101.0;
        let error = create(&pool, &req, today).await.unwrap_err();
        assert!(error.contains("氫氧化鈉"), "{error}");
        assert_eq!(stock_of(&pool, s.oil).await, 1000.0);
        assert!(list(&pool).await.unwrap().is_empty());

        let id = create(&pool, &batch_of(&s, Some("2026-12-29")), today)
            .await
            .unwrap();
        let too_much_paper = [use_of(s.paper, "finish", 31.0)];
        assert!(finish(&pool, id, 10, &too_much_paper).await.is_err());
        assert_eq!(list(&pool).await.unwrap()[0].status, "curing");
        assert_eq!(
            items::list_products(&pool).await.unwrap()[0].current_stock,
            0
        );

        let tomorrow = batch_of(&s, Some("2026-12-30"));
        assert!(create(&pool, &tomorrow, today).await.is_err());
    }

    #[tokio::test]
    async fn failing_keeps_materials_used_and_cancelling_is_only_for_plans() {
        let (_dir, pool) = test_pool().await;
        let s = studio(&pool).await;
        let today = day("2026-12-29");

        let plan = create(&pool, &batch_of(&s, None), today).await.unwrap();
        cancel(&pool, plan).await.unwrap();
        assert!(start(&pool, plan, today, &[], today).await.is_err());

        let id = create(&pool, &batch_of(&s, Some("2026-12-29")), today)
            .await
            .unwrap();
        assert!(cancel(&pool, id).await.is_err());
        assert!(fail(&pool, id, " ").await.is_err());
        fail(&pool, id, "酸敗").await.unwrap();
        assert_eq!(stock_of(&pool, s.oil).await, 300.0);
        assert!(finish(&pool, id, 1, &[]).await.is_err());

        // A failed batch keeps its number.
        let mut next = batch_of(&s, Some("2026-12-29"));
        next.items = vec![use_of(s.oil, "start", 1.0)];
        create(&pool, &next, today).await.unwrap();
        assert_eq!(
            list(&pool).await.unwrap()[0].batch_no.as_deref(),
            Some("20261229-B")
        );
    }

    #[tokio::test]
    async fn used_recipes_get_a_new_version() {
        let (_dir, pool) = test_pool().await;
        let mut s = studio(&pool).await;
        let today = day("2026-12-29");

        s.request.items[0].quantity = 650.0;
        let same = recipes::save(&pool, Some(s.recipe), &s.request).await;
        assert_eq!(same, Ok(s.recipe)); // no batch has used it yet

        create(&pool, &batch_of(&s, None), today).await.unwrap();
        s.request.items[0].quantity = 600.0;
        let next = recipes::save(&pool, Some(s.recipe), &s.request)
            .await
            .unwrap();
        assert_ne!(next, s.recipe);

        let active = recipes::list(&pool).await.unwrap();
        assert_eq!(active.len(), 1);
        assert_eq!((active[0].id, active[0].version), (next, 2));
        assert_eq!(active[0].items[0].quantity, 600.0);
        assert_eq!(list(&pool).await.unwrap()[0].items[0].planned_qty, 650.0);
        // The old version can't start new batches.
        assert!(create(&pool, &batch_of(&s, None), today).await.is_err());
    }

    #[tokio::test]
    async fn a_new_product_gets_a_recipe_to_fill_in() {
        let (_dir, pool) = test_pool().await;
        let soap = product(&pool, "玫瑰皂", 0).await;
        let blank = recipes::list(&pool).await.unwrap().remove(0);
        assert_eq!((blank.product_id, blank.name.as_str()), (soap, "玫瑰皂"));
        assert_eq!((blank.yield_qty, blank.cure_days), (10, 42));
        assert!(blank.items.is_empty());

        // It can't be made yet, and doesn't stop the product being deleted.
        let mut batch = CreateBatchRequest {
            recipe_id: blank.id,
            planned_qty: 10,
            items: vec![],
            note: None,
            started_on: None,
        };
        let today = day("2026-12-30");
        assert!(create(&pool, &batch, today).await.is_err());
        items::remove_product(&pool, soap).await.unwrap();
        assert!(recipes::list(&pool).await.unwrap().is_empty());
        items::restore(&pool, "product", soap).await.unwrap();

        // Adding a recipe for the product fills in the blank one.
        let oil = material(&pool, "橄欖油", "g", 1000.0).await;
        let request = SaveRecipeRequest {
            product_id: soap,
            name: "玫瑰皂".into(),
            yield_qty: 8,
            cure_days: 30,
            note: None,
            items: vec![use_of(oil, "start", 500.0)],
        };
        assert_eq!(recipes::save(&pool, None, &request).await, Ok(blank.id));
        batch.items = request.items.clone();
        create(&pool, &batch, today).await.unwrap();
        // A second recipe for the same product stays possible.
        let second = recipes::save(&pool, None, &request).await.unwrap();
        assert_ne!(second, blank.id);
        assert_eq!(recipes::list(&pool).await.unwrap().len(), 2);
    }

    #[tokio::test]
    async fn recipes_and_items_in_use_are_protected() {
        let (_dir, pool) = test_pool().await;
        let mut s = studio(&pool).await;
        assert!(items::remove_material(&pool, s.oil).await.is_err());
        assert!(items::remove_product(&pool, s.product).await.is_err());

        create(&pool, &batch_of(&s, None), day("2026-12-29"))
            .await
            .unwrap();
        recipes::archive(&pool, s.recipe).await.unwrap();
        assert!(items::remove_material(&pool, s.oil).await.is_err());
        assert!(items::remove_product(&pool, s.product).await.is_err());

        s.request.items.push(use_of(s.oil, "start", 1.0));
        assert!(recipes::save(&pool, None, &s.request).await.is_err());
        s.request.items = vec![use_of(s.paper, "finish", 1.0)];
        assert!(recipes::save(&pool, None, &s.request).await.is_err());
    }

    #[tokio::test]
    async fn a_batch_keeps_the_cost_of_its_day() {
        let (_dir, pool) = test_pool().await;
        let s = studio(&pool).await;
        let today = day("2026-12-29");
        let set_costs = |oil: f64, lye: Option<f64>| {
            sqlx::query(
                "UPDATE materials SET avg_unit_cost = CASE id WHEN ? THEN ? WHEN ? THEN ? END",
            )
            .bind(s.oil)
            .bind(oil)
            .bind(s.lye)
            .bind(lye)
            .execute(&pool)
        };
        set_costs(0.5, None).await.unwrap();
        let mut req = batch_of(&s, Some("2026-12-29"));
        req.items = vec![use_of(s.oil, "start", 100.0), use_of(s.lye, "start", 10.0)];
        create(&pool, &req, today).await.unwrap();
        set_costs(9.0, Some(1.0)).await.unwrap();
        create(&pool, &req, today).await.unwrap();

        let all = list(&pool).await.unwrap();
        let costs: Vec<_> = all.iter().map(|b| (b.cost, b.is_cost_complete)).collect();
        assert_eq!(costs, [(910.0, true), (50.0, false)]); // newest first
    }

    #[test]
    fn batch_letters() {
        assert_eq!([0, 25, 26, 27].map(letters), ["A", "Z", "AA", "AB"]);
    }
}
