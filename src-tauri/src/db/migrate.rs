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
