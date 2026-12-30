use sqlx::SqlitePool;
use tauri::State;

use crate::services::settings;

/// The studio's own picture as a data URL, or `None` for the default.
#[tauri::command]
pub async fn get_logo(pool: State<'_, SqlitePool>) -> Result<Option<String>, String> {
    settings::get(&pool, settings::LOGO).await
}

#[tauri::command]
pub async fn set_logo(pool: State<'_, SqlitePool>, logo: Option<String>) -> Result<(), String> {
    settings::set_logo(&pool, logo.as_deref()).await
}
