use sqlx::SqlitePool;
use tauri::State;

use crate::services::reports::{self, Report};

#[tauri::command]
pub async fn yearly_report(pool: State<'_, SqlitePool>, year: i32) -> Result<Report, String> {
    reports::yearly(&pool, year).await
}
