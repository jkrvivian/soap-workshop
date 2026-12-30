//! Creating, listing and editing materials and products.

use serde::Serialize;
use sqlx::{FromRow, SqlitePool};

use crate::models::material::{CreateMaterialRequest, Material, UpdateMaterialRequest};
use crate::models::movement::NewMovement;
use crate::models::product::{CreateProductRequest, Product, UpdateProductRequest};
use crate::services::db_error::db_error;
use crate::services::stock::apply_movement;

/// Other names for weight and volume. Amounts in these could not be compared
/// with ones in g or mL. Showing a material in kg or L is its `display_unit`.
const OTHER_MEASURES: [&str; 12] = [
    "g", "kg", "公克", "克", "公斤", "斤", "台斤", "ml", "l", "cc", "毫升", "公升",
];

/// The one definition of "out of stock" and "low stock", for both item types.
macro_rules! select_items {
    ($table:literal, $extra:literal, $filter:literal) => {
        concat!(
            "SELECT *, CASE
                WHEN current_stock <= 0 THEN 'out'
                WHEN low_stock_alert > 0 AND current_stock <= low_stock_alert THEN 'low'
                ELSE 'ok'
             END AS stock_status",
            $extra,
            " FROM ",
            $table,
            $filter
        )
    };
}

macro_rules! select_products {
    ($filter:literal) => {
        select_items!(
            "products",
            ", (SELECT COALESCE(SUM(i.quantity), 0)
                FROM sales_items i JOIN sales_orders o ON o.id = i.order_id
                WHERE i.product_id = products.id AND o.status = 'open') AS reserved",
            $filter
        )
    };
}

pub const SELECT_MATERIALS: &str = select_items!("materials", "", "");
pub const SELECT_PRODUCTS: &str = select_products!("");

pub fn check_name(name: &str) -> Result<&str, String> {
    match name.trim() {
        "" => Err("名稱不可空白".to_string()),
        name => Ok(name),
    }
}

/// Any short name will do, since users can add their own units.
fn check_unit(unit: &str) -> Result<&str, String> {
    match unit.trim() {
        "" => Err("單位不可空白".to_string()),
        unit if unit.chars().count() > 10 => Err("單位最多 10 個字".to_string()),
        unit => Ok(unit),
    }
}

fn check_limit(is_valid: bool) -> Result<(), String> {
    is_valid
        .then_some(())
        .ok_or_else(|| "安全庫存量不可為負數".to_string())
}

fn check_updated(rows: u64) -> Result<(), String> {
    (rows > 0)
        .then_some(())
        .ok_or_else(|| "查無此項目，可能已被刪除".to_string())
}

fn opening_stock(item_type: &str, item_id: i64, amount: f64) -> NewMovement<'_> {
    NewMovement {
        item_type,
        item_id,
        action_type: "in",
        amount,
        reason: Some("opening"),
        ..Default::default()
    }
}

pub async fn list_materials(pool: &SqlitePool) -> Result<Vec<Material>, String> {
    sqlx::query_as(select_items!("materials", "", " WHERE deleted_at IS NULL"))
        .fetch_all(pool)
        .await
        .map_err(db_error)
}

pub async fn list_products(pool: &SqlitePool) -> Result<Vec<Product>, String> {
    sqlx::query_as(select_products!(" WHERE deleted_at IS NULL"))
        .fetch_all(pool)
        .await
        .map_err(db_error)
}

pub async fn create_material(
    pool: &SqlitePool,
    req: &CreateMaterialRequest,
) -> Result<i64, String> {
    let name = check_name(&req.name)?;
    check_limit(req.low_stock_alert.unwrap_or(0.0) >= 0.0)?;
    let unit = check_unit(&req.unit)?;
    if !["g", "mL"].contains(&unit) && OTHER_MEASURES.contains(&unit.to_lowercase().as_str()) {
        return Err("重量請選 g 或 kg、容量請選 mL 或 L".to_string());
    }
    if req.category == "油品" && unit != "g" {
        return Err("油品以重量計算，單位必須是 g".to_string());
    }

    let mut tx = pool.begin().await.map_err(db_error)?;
    let id = sqlx::query(
        "INSERT INTO materials
         (name, category, unit, display_unit, current_stock, low_stock_alert, note, created_at)
         VALUES (?, ?, ?, ?, 0, ?, ?, ?)",
    )
    .bind(name)
    .bind(&req.category)
    .bind(unit)
    .bind(&req.display_unit)
    .bind(req.low_stock_alert)
    .bind(&req.note)
    .bind(chrono::Utc::now().to_rfc3339())
    .execute(&mut *tx)
    .await
    .map_err(db_error)?
    .last_insert_rowid();

    if req.current_stock != 0.0 {
        apply_movement(&mut tx, &opening_stock("material", id, req.current_stock)).await?;
    }
    tx.commit().await.map_err(db_error)?;
    Ok(id)
}

pub async fn create_product(pool: &SqlitePool, req: &CreateProductRequest) -> Result<i64, String> {
    let name = check_name(&req.name)?;
    check_limit(req.low_stock_alert.unwrap_or(0) >= 0)?;
    let unit = check_unit(&req.unit)?;
    if req.price.is_some_and(|p| p < 0) {
        return Err("價格不可為負數".to_string());
    }

    let mut tx = pool.begin().await.map_err(db_error)?;
    let id = sqlx::query(
        "INSERT INTO products
         (name, category, unit, current_stock, low_stock_alert, price, note, created_at)
         VALUES (?, ?, ?, 0, ?, ?, ?, ?)",
    )
    .bind(name)
    .bind(&req.category)
    .bind(unit)
    .bind(req.low_stock_alert)
    .bind(req.price)
    .bind(&req.note)
    .bind(chrono::Utc::now().to_rfc3339())
    .execute(&mut *tx)
    .await
    .map_err(db_error)?
    .last_insert_rowid();

    if req.current_stock != 0 {
        apply_movement(
            &mut tx,
            &opening_stock("product", id, req.current_stock as f64),
        )
        .await?;
    }
    tx.commit().await.map_err(db_error)?;
    Ok(id)
}

/// The unit is fixed once an item exists, so it is not part of an update. How
/// a material is shown can change.
pub async fn update_material(
    pool: &SqlitePool,
    id: i64,
    req: &UpdateMaterialRequest,
) -> Result<(), String> {
    let name = check_name(&req.name)?;
    check_limit(req.low_stock_alert.unwrap_or(0.0) >= 0.0)?;
    let result = sqlx::query(
        "UPDATE materials SET name = ?, category = ?, display_unit = ?, low_stock_alert = ?, note = ?
         WHERE id = ? AND deleted_at IS NULL",
    )
    .bind(name)
    .bind(&req.category)
    .bind(&req.display_unit)
    .bind(req.low_stock_alert)
    .bind(&req.note)
    .bind(id)
    .execute(pool)
    .await
    .map_err(db_error)?;
    check_updated(result.rows_affected())
}

pub async fn update_product(
    pool: &SqlitePool,
    id: i64,
    req: &UpdateProductRequest,
) -> Result<(), String> {
    let name = check_name(&req.name)?;
    check_limit(req.low_stock_alert.unwrap_or(0) >= 0)?;
    if req.price.is_some_and(|p| p < 0) {
        return Err("價格不可為負數".to_string());
    }
    let result = sqlx::query(
        "UPDATE products SET name = ?, category = ?, low_stock_alert = ?, price = ?, note = ?
         WHERE id = ? AND deleted_at IS NULL",
    )
    .bind(name)
    .bind(&req.category)
    .bind(req.low_stock_alert)
    .bind(req.price)
    .bind(&req.note)
    .bind(id)
    .execute(pool)
    .await
    .map_err(db_error)?;
    check_updated(result.rows_affected())
}

pub async fn remove_material(pool: &SqlitePool, id: i64) -> Result<(), String> {
    let recipe: Option<String> = sqlx::query_scalar(
        "SELECT r.name FROM recipe_items i JOIN recipes r ON r.id = i.recipe_id
         WHERE i.material_id = ? AND r.archived_at IS NULL LIMIT 1",
    )
    .bind(id)
    .fetch_optional(pool)
    .await
    .map_err(db_error)?;
    if let Some(name) = recipe {
        return Err(format!("配方「{name}」使用這個原料，請先修改或封存配方"));
    }
    let in_batch: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM batch_materials i
         JOIN production_batches b ON b.id = i.batch_id
         WHERE i.material_id = ? AND i.actual_qty IS NULL AND b.status IN ('planned', 'curing'))",
    )
    .bind(id)
    .fetch_one(pool)
    .await
    .map_err(db_error)?;
    if in_batch {
        return Err("尚未完成的批次需要這個原料，無法刪除".to_string());
    }
    soft_delete(pool, "UPDATE materials SET deleted_at = ? WHERE id = ?", id).await
}

pub async fn remove_product(pool: &SqlitePool, id: i64) -> Result<(), String> {
    let recipe: Option<String> = sqlx::query_scalar(
        "SELECT name FROM recipes WHERE product_id = ? AND archived_at IS NULL LIMIT 1",
    )
    .bind(id)
    .fetch_optional(pool)
    .await
    .map_err(db_error)?;
    if let Some(name) = recipe {
        return Err(format!("配方「{name}」製作這個產品，請先封存配方"));
    }
    let in_batch: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM production_batches
         WHERE product_id = ? AND status IN ('planned', 'curing'))",
    )
    .bind(id)
    .fetch_one(pool)
    .await
    .map_err(db_error)?;
    if in_batch {
        return Err("這個產品還有未完成的批次，無法刪除".to_string());
    }
    let in_order: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM sales_items i JOIN sales_orders o ON o.id = i.order_id
         WHERE i.product_id = ? AND o.status = 'open')",
    )
    .bind(id)
    .fetch_one(pool)
    .await
    .map_err(db_error)?;
    if in_order {
        return Err("這個產品還有未交貨的訂單，無法刪除".to_string());
    }
    soft_delete(pool, "UPDATE products SET deleted_at = ? WHERE id = ?", id).await
}

/// A material or product that was deleted and can be brought back.
#[derive(Debug, Serialize, FromRow)]
pub struct DeletedItem {
    pub item_type: String,
    pub id: i64,
    pub name: String,
    pub unit: String,
    pub display_unit: Option<String>,
    pub current_stock: f64,
    pub deleted_at: String,
}

pub async fn list_deleted(pool: &SqlitePool) -> Result<Vec<DeletedItem>, String> {
    sqlx::query_as(
        "SELECT 'material' AS item_type, id, name, unit, display_unit, current_stock, deleted_at
         FROM materials WHERE deleted_at IS NOT NULL
         UNION ALL
         SELECT 'product', id, name, unit, NULL, CAST(current_stock AS REAL), deleted_at
         FROM products WHERE deleted_at IS NOT NULL
         ORDER BY deleted_at DESC",
    )
    .fetch_all(pool)
    .await
    .map_err(db_error)
}

pub async fn restore(pool: &SqlitePool, item_type: &str, id: i64) -> Result<(), String> {
    let sql = match item_type {
        "material" => "UPDATE materials SET deleted_at = NULL WHERE id = ?",
        "product" => "UPDATE products SET deleted_at = NULL WHERE id = ?",
        _ => return Err("不明的項目類型".to_string()),
    };
    let result = sqlx::query(sql)
        .bind(id)
        .execute(pool)
        .await
        .map_err(db_error)?;
    check_updated(result.rows_affected())
}

async fn soft_delete(pool: &SqlitePool, sql: &'static str, id: i64) -> Result<(), String> {
    sqlx::query(sql)
        .bind(chrono::Utc::now().to_rfc3339())
        .bind(id)
        .execute(pool)
        .await
        .map_err(db_error)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::testing::test_pool;

    #[tokio::test]
    async fn materials_can_be_edited() {
        let (_dir, pool) = test_pool().await;
        let mut req = CreateMaterialRequest {
            name: " 椰子油 ".into(),
            category: "油品".into(),
            unit: "g".into(),
            display_unit: None,
            current_stock: 0.0,
            low_stock_alert: None,
            note: None,
        };
        let id = create_material(&pool, &req).await.unwrap();
        let update = UpdateMaterialRequest {
            name: "初榨椰子油".into(),
            category: "油品".into(),
            display_unit: Some("kg".into()),
            low_stock_alert: Some(500.0),
            note: Some("有機".into()),
        };
        update_material(&pool, id, &update).await.unwrap();

        let saved = &list_materials(&pool).await.unwrap()[0];
        assert_eq!(saved.name, "初榨椰子油");
        assert_eq!(saved.unit, "g");
        assert_eq!(saved.display_unit.as_deref(), Some("kg"));
        assert_eq!(saved.low_stock_alert, Some(500.0));

        assert!(update_material(&pool, 999, &update).await.is_err());
        let wrong = UpdateMaterialRequest {
            display_unit: Some("L".into()), // not for something weighed
            ..update
        };
        assert!(update_material(&pool, id, &wrong).await.is_err());
        req.name = "  ".into();
        assert!(create_material(&pool, &req).await.is_err());
    }

    #[tokio::test]
    async fn users_can_add_units() {
        let (_dir, pool) = test_pool().await;
        let add = async |category: &str, unit: &str| {
            let req = CreateMaterialRequest {
                name: "原料".into(),
                category: category.into(),
                unit: unit.into(),
                display_unit: None,
                current_stock: 0.0,
                low_stock_alert: None,
                note: None,
            };
            create_material(&pool, &req).await
        };
        add("包裝材料", " 條 ").await.unwrap();
        add("添加物", "mL").await.unwrap();
        let mut units: Vec<_> = list_materials(&pool).await.unwrap();
        units.sort_by_key(|m| m.id);
        assert_eq!(units[0].unit, "條");
        assert_eq!(units.len(), 2);

        for bad in [" ", "kg", "KG", "ml", "G", "公斤", "一二三四五六七八九十多"] {
            assert!(add("添加物", bad).await.is_err(), "{bad}");
        }
        assert!(add("油品", "桶").await.is_err());
    }

    #[tokio::test]
    async fn deleted_items_can_be_brought_back() {
        let (_dir, pool) = test_pool().await;
        let oil = crate::services::batches::tests::material(&pool, "橄欖油", "g", 5.0).await;
        let soap = crate::services::batches::tests::product(&pool, "皂", 3).await;
        remove_material(&pool, oil).await.unwrap();
        remove_product(&pool, soap).await.unwrap();
        assert_eq!(list_deleted(&pool).await.unwrap().len(), 2);

        restore(&pool, "material", oil).await.unwrap();
        restore(&pool, "product", soap).await.unwrap();
        assert!(list_deleted(&pool).await.unwrap().is_empty());
        assert_eq!(list_materials(&pool).await.unwrap()[0].current_stock, 5.0);
        assert_eq!(list_products(&pool).await.unwrap()[0].current_stock, 3);
    }

    #[tokio::test]
    async fn stock_status_uses_one_rule() {
        let (_dir, pool) = test_pool().await;
        for (stock, limit, expected) in [
            (0, None, "out"),
            (5, Some(5), "low"),
            (6, Some(5), "ok"),
            (1, None, "ok"),
            (1, Some(0), "ok"),
        ] {
            let req = CreateProductRequest {
                name: "皂".into(),
                category: "沐浴".into(),
                unit: "個".into(),
                current_stock: stock,
                low_stock_alert: limit,
                price: None,
                note: None,
            };
            let id = create_product(&pool, &req).await.unwrap();
            let products = list_products(&pool).await.unwrap();
            let saved = products.iter().find(|p| p.id == id).unwrap();
            assert_eq!(saved.stock_status, expected);
        }
    }

    #[tokio::test]
    async fn invalid_opening_stock_creates_nothing() {
        let (_dir, pool) = test_pool().await;
        let req = CreateProductRequest {
            name: "皂".into(),
            category: "沐浴".into(),
            unit: "個".into(),
            current_stock: -1,
            low_stock_alert: None,
            price: None,
            note: None,
        };
        assert!(create_product(&pool, &req).await.is_err());
        assert!(list_products(&pool).await.unwrap().is_empty());
    }
}
