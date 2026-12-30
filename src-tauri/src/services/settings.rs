//! Simple key/value settings stored in the database.

use sqlx::SqlitePool;

use crate::services::db_error::db_error;

/// A second place for automatic backups, such as a USB or OneDrive folder.
pub const BACKUP_FOLDER: &str = "backup_folder";

pub async fn get(pool: &SqlitePool, key: &str) -> Result<Option<String>, String> {
    sqlx::query_scalar("SELECT value FROM app_settings WHERE key = ?")
        .bind(key)
        .fetch_optional(pool)
        .await
        .map_err(db_error)
}

/// `None` removes the setting.
pub async fn set(pool: &SqlitePool, key: &str, value: Option<&str>) -> Result<(), String> {
    match value {
        Some(value) => sqlx::query(
            "INSERT INTO app_settings (key, value) VALUES (?, ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        )
        .bind(key)
        .bind(value),
        None => sqlx::query("DELETE FROM app_settings WHERE key = ?").bind(key),
    }
    .execute(pool)
    .await
    .map(|_| ())
    .map_err(db_error)
}
