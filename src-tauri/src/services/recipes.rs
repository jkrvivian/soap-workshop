//! Recipes. A recipe that a batch has used is never changed: saving it again
//! archives it and creates the next version.
//!
//! Every new product gets a blank recipe: one without ingredients, which can't
//! be made until it is filled in.

use sqlx::{SqliteConnection, SqlitePool};

use crate::models::recipe::{Ingredient, Recipe, RecipeItem, SaveRecipeRequest};
use crate::services::items::check_name;

pub async fn list(pool: &SqlitePool) -> Result<Vec<Recipe>, String> {
    let mut recipes: Vec<Recipe> = sqlx::query_as(
        "SELECT r.*, p.name AS product_name, p.unit AS product_unit
         FROM recipes r JOIN products p ON p.id = r.product_id
         WHERE r.archived_at IS NULL AND p.deleted_at IS NULL ORDER BY r.name",
    )
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())?;
    let items: Vec<RecipeItem> = sqlx::query_as(
        "SELECT i.*, m.name AS material_name, m.category, m.unit, m.current_stock, m.avg_unit_cost
         FROM recipe_items i
         JOIN materials m ON m.id = i.material_id
         JOIN recipes r ON r.id = i.recipe_id
         WHERE r.archived_at IS NULL ORDER BY i.rowid",
    )
    .fetch_all(pool)
    .await
    .map_err(|e| e.to_string())?;
    for item in items {
        if let Some(recipe) = recipes.iter_mut().find(|r| r.id == item.recipe_id) {
            recipe.items.push(item);
        }
    }
    Ok(recipes)
}

/// The recipe a new product starts with. The amounts are left for the user:
/// made-up ones, above all for the lye, would be dangerous to follow.
pub async fn create_blank(
    conn: &mut SqliteConnection,
    product_id: i64,
    name: &str,
) -> Result<(), String> {
    sqlx::query(
        "INSERT INTO recipes (product_id, name, version, yield_qty, cure_days, created_at)
         VALUES (?, ?, 1, 10, 42, ?)",
    )
    .bind(product_id)
    .bind(name)
    .bind(chrono::Utc::now().to_rfc3339())
    .execute(conn)
    .await
    .map(|_| ())
    .map_err(|e| e.to_string())
}

/// Shared by recipes and batches. Zero is allowed only where a batch may skip
/// an ingredient.
pub fn check_ingredients(items: &[Ingredient], allow_zero: bool) -> Result<(), String> {
    for (i, item) in items.iter().enumerate() {
        let is_positive = item.quantity > 0.0 || (allow_zero && item.quantity == 0.0);
        if !item.quantity.is_finite() || !is_positive {
            return Err("原料用量必須大於 0".to_string());
        }
        if !["start", "finish"].contains(&item.stage.as_str()) {
            return Err("不明的使用時機".to_string());
        }
        if items[..i]
            .iter()
            .any(|other| other.material_id == item.material_id && other.stage == item.stage)
        {
            return Err("同一個原料重複出現，請合併用量".to_string());
        }
    }
    Ok(())
}

/// Creates a recipe, or changes the one with this `id`. Returns the ID to use
/// from now on, which differs when a new version was needed. A new recipe takes
/// the place of the product's blank one.
pub async fn save(
    pool: &SqlitePool,
    id: Option<i64>,
    req: &SaveRecipeRequest,
) -> Result<i64, String> {
    let name = check_name(&req.name)?;
    if req.yield_qty < 1 {
        return Err("預計產量至少為 1".to_string());
    }
    if !(0..=730).contains(&req.cure_days) {
        return Err("熟成天數必須在 0 到 730 之間".to_string());
    }
    check_ingredients(&req.items, false)?;
    if !req.items.iter().any(|i| i.stage == "start") {
        return Err("請至少加入一種製作原料".to_string());
    }

    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
    let mut version = 1;
    let id = match id {
        Some(id) => Some(id),
        None => sqlx::query_scalar(
            "SELECT id FROM recipes r WHERE product_id = ? AND archived_at IS NULL
             AND NOT EXISTS(SELECT 1 FROM recipe_items WHERE recipe_id = r.id) LIMIT 1",
        )
        .bind(req.product_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|e| e.to_string())?,
    };
    if let Some(id) = id {
        let (current, used): (i64, bool) = sqlx::query_as(
            "SELECT version, EXISTS(SELECT 1 FROM production_batches WHERE recipe_id = r.id)
             FROM recipes r WHERE id = ? AND archived_at IS NULL",
        )
        .bind(id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|e| e.to_string())?
        .ok_or("查無此配方，可能已被封存")?;

        if !used {
            sqlx::query(
                "UPDATE recipes SET product_id = ?, name = ?, yield_qty = ?, cure_days = ?, note = ?
                 WHERE id = ?",
            )
            .bind(req.product_id)
            .bind(name)
            .bind(req.yield_qty)
            .bind(req.cure_days)
            .bind(&req.note)
            .bind(id)
            .execute(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;
            sqlx::query("DELETE FROM recipe_items WHERE recipe_id = ?")
                .bind(id)
                .execute(&mut *tx)
                .await
                .map_err(|e| e.to_string())?;
            insert_items(&mut tx, id, req).await?;
            tx.commit().await.map_err(|e| e.to_string())?;
            return Ok(id);
        }
        set_archived(&mut tx, id).await?;
        version = current + 1;
    }

    let id = sqlx::query(
        "INSERT INTO recipes (product_id, name, version, yield_qty, cure_days, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(req.product_id)
    .bind(name)
    .bind(version)
    .bind(req.yield_qty)
    .bind(req.cure_days)
    .bind(&req.note)
    .bind(chrono::Utc::now().to_rfc3339())
    .execute(&mut *tx)
    .await
    .map_err(|e| e.to_string())?
    .last_insert_rowid();
    insert_items(&mut tx, id, req).await?;
    tx.commit().await.map_err(|e| e.to_string())?;
    Ok(id)
}

async fn insert_items(
    conn: &mut SqliteConnection,
    recipe_id: i64,
    req: &SaveRecipeRequest,
) -> Result<(), String> {
    let product_exists: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM products WHERE id = ? AND deleted_at IS NULL)",
    )
    .bind(req.product_id)
    .fetch_one(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    if !product_exists {
        return Err("查無此產品，可能已被刪除".to_string());
    }
    for item in &req.items {
        let added = sqlx::query(
            "INSERT INTO recipe_items (recipe_id, material_id, stage, quantity)
             SELECT ?, id, ?, ? FROM materials WHERE id = ? AND deleted_at IS NULL",
        )
        .bind(recipe_id)
        .bind(&item.stage)
        .bind(item.quantity)
        .bind(item.material_id)
        .execute(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
        if added.rows_affected() == 0 {
            return Err("查無此原料，可能已被刪除".to_string());
        }
    }
    Ok(())
}

pub async fn archive(pool: &SqlitePool, id: i64) -> Result<(), String> {
    let mut conn = pool.acquire().await.map_err(|e| e.to_string())?;
    set_archived(&mut conn, id).await
}

async fn set_archived(conn: &mut SqliteConnection, id: i64) -> Result<(), String> {
    sqlx::query("UPDATE recipes SET archived_at = ? WHERE id = ? AND archived_at IS NULL")
        .bind(chrono::Utc::now().to_rfc3339())
        .bind(id)
        .execute(conn)
        .await
        .map(|_| ())
        .map_err(|e| e.to_string())
}
