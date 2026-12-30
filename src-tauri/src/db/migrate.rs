use sqlx::{SqlitePool, Transaction};

/// Update this when adding a migration. Newer backups are refused on restore.
pub const LATEST_VERSION: i64 = 7;

/// The newest applied migration, or `None` for a new database.
pub async fn applied_version(pool: &SqlitePool) -> Result<Option<i64>, String> {
    let has_table: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '_migrations')",
    )
    .fetch_one(pool)
    .await
    .map_err(|e| e.to_string())?;
    if !has_table {
        return Ok(None);
    }
    sqlx::query_scalar("SELECT MAX(version) FROM _migrations")
        .fetch_one(pool)
        .await
        .map_err(|e| e.to_string())
}

/// Migration system that tracks applied migrations and runs them incrementally
pub async fn migrate(pool: &SqlitePool) -> Result<(), String> {
    // Create migrations tracking table if it doesn't exist
    sqlx::query(
        r#"
        CREATE TABLE IF NOT EXISTS _migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TEXT NOT NULL
        )
        "#,
    )
    .execute(pool)
    .await
    .map_err(|e| e.to_string())?;

    // Run all migrations in order
    run_migration(
        pool,
        1,
        "001_initial_schema",
        include_str!("migrations/001_initial_schema.sql"),
    )
    .await?;
    // Version 2 is skipped: some development databases already used it for an
    // unreleased alerts table.
    run_migration(
        pool,
        3,
        "003_add_low_stock_alert_to_products",
        include_str!("migrations/003_add_low_stock_alert_to_products.sql"),
    )
    .await?;
    run_migration(
        pool,
        4,
        "004_add_recipes_and_batches",
        include_str!("migrations/004_add_recipes_and_batches.sql"),
    )
    .await?;
    run_migration(
        pool,
        5,
        "005_add_customers_and_orders",
        include_str!("migrations/005_add_customers_and_orders.sql"),
    )
    .await?;
    run_migration(
        pool,
        6,
        "006_add_costs_and_lots",
        include_str!("migrations/006_add_costs_and_lots.sql"),
    )
    .await?;
    run_migration(
        pool,
        7,
        "007_add_display_unit",
        include_str!("migrations/007_add_display_unit.sql"),
    )
    .await?;

    Ok(())
}

/// Runs a migration if it hasn't been applied yet
async fn run_migration(
    pool: &SqlitePool,
    version: i64,
    name: &str,
    sql: &'static str,
) -> Result<(), String> {
    // Check if this migration has already been applied
    let applied: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM _migrations WHERE version = ?)")
            .bind(version)
            .fetch_one(pool)
            .await
            .map_err(|e| e.to_string())?;

    if !applied {
        let mut tx: Transaction<'_, sqlx::Sqlite> =
            pool.begin().await.map_err(|e| e.to_string())?;

        log::info!("Running migration {}: {}", version, name);

        // Execute the migration SQL
        sqlx::query(sql)
            .execute(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;

        // Record that this migration has been applied
        sqlx::query(
            "INSERT INTO _migrations (version, name, applied_at) VALUES (?, ?, datetime('now'))",
        )
        .bind(version)
        .bind(name)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;

        tx.commit().await.map_err(|e| e.to_string())?;
        log::info!("Migration {} completed successfully", version);
    } else {
        log::info!("Migration {} already applied, skipping", version);
    }

    Ok(())
}

/// Sample data for development. Never called in release builds.
/// Only runs if the database is empty (no materials and no products).
#[cfg(debug_assertions)]
pub async fn seed_sample_data(pool: &SqlitePool) -> Result<(), String> {
    use crate::models::recipe::{Ingredient, SaveRecipeRequest};
    use crate::models::{material::CreateMaterialRequest, product::CreateProductRequest};
    use crate::services::items::{create_material, create_product};

    let has_items: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM materials) OR EXISTS(SELECT 1 FROM products)",
    )
    .fetch_one(pool)
    .await
    .map_err(|e| e.to_string())?;
    if has_items {
        return Ok(());
    }

    let mut materials = Vec::new();
    for (name, category, stock, limit) in [
        ("橄欖油", "油品", 5000.0, 1000.0),
        ("椰子油", "油品", 3000.0, 500.0),
        ("氫氧化鈉", "添加物", 2000.0, 200.0),
        ("薰衣草精油", "精油 / 香精", 200.0, 50.0),
    ] {
        let material = CreateMaterialRequest {
            name: name.into(),
            category: category.into(),
            unit: "g".into(),
            display_unit: None,
            current_stock: stock,
            low_stock_alert: Some(limit),
            note: None,
        };
        materials.push(create_material(pool, &material).await?);
    }

    let mut products = Vec::new();
    for (name, stock) in [
        ("薰衣草手工皂", 50),
        ("橄欖油手工皂", 30),
        ("蜜糖燕麥皂", 45),
        ("活性炭皂", 25),
    ] {
        let product = CreateProductRequest {
            name: name.into(),
            category: "沐浴".into(),
            unit: "個".into(),
            current_stock: stock,
            low_stock_alert: Some(10),
            price: Some(150),
            note: Some("100g 手工皂".into()),
        };
        products.push(create_product(pool, &product).await?);
    }

    let recipe = SaveRecipeRequest {
        product_id: products[0],
        name: "薰衣草手工皂".into(),
        yield_qty: 12,
        cure_days: 42,
        note: Some("開發用範例，用量未經驗證".into()),
        items: materials
            .iter()
            .zip([700.0, 300.0, 135.0, 20.0])
            .map(|(&material_id, quantity)| Ingredient {
                material_id,
                stage: "start".into(),
                quantity,
            })
            .collect(),
    };
    crate::services::recipes::save(pool, None, &recipe).await?;
    Ok(())
}
