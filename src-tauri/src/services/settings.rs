//! Simple key/value settings stored in the database.

use sqlx::SqlitePool;

use crate::services::db_error::db_error;

/// A second place for automatic backups, such as a USB or OneDrive folder.
pub const BACKUP_FOLDER: &str = "backup_folder";
/// The studio's picture. Kept here, so backups include it.
pub const LOGO: &str = "logo";

/// The app sends a small square; this is far more than one needs.
const MAX_LOGO_LENGTH: usize = 1_000_000;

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

/// Saves a PNG data URL. `None` goes back to the default picture.
pub async fn set_logo(pool: &SqlitePool, logo: Option<&str>) -> Result<(), String> {
    if let Some(logo) = logo {
        if !logo.starts_with("data:image/png;base64,") {
            return Err("圖片格式不正確".to_string());
        }
        if logo.len() > MAX_LOGO_LENGTH {
            return Err("圖片太大".to_string());
        }
    }
    set(pool, LOGO, logo).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::testing::test_pool;

    #[tokio::test]
    async fn only_small_png_logos_are_saved() {
        const PNG: &str = "data:image/png;base64,iVBORw0KGgo=";
        let (_dir, pool) = test_pool().await;
        set_logo(&pool, Some(PNG)).await.unwrap();

        let too_large = format!("{PNG}{}", "A".repeat(MAX_LOGO_LENGTH));
        for wrong in ["data:image/svg+xml;base64,PHN2Zz4=", &too_large] {
            assert!(set_logo(&pool, Some(wrong)).await.is_err());
        }
        assert_eq!(get(&pool, LOGO).await.unwrap().as_deref(), Some(PNG));

        set_logo(&pool, None).await.unwrap();
        assert_eq!(get(&pool, LOGO).await.unwrap(), None);
    }
}
