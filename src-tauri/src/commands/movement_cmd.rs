use sqlx::SqlitePool;
use tauri::State;

use crate::models::movement::{CreateMovementRequest, Movement};
use crate::services::stock::{self, apply_movement};

#[tauri::command]
pub async fn list_movements(pool: State<'_, SqlitePool>) -> Result<Vec<Movement>, String> {
    stock::list_movements(&pool, None).await
}

#[tauri::command]
pub async fn list_recent_movements(pool: State<'_, SqlitePool>) -> Result<Vec<Movement>, String> {
    stock::list_movements(&pool, Some(10)).await
}

#[tauri::command]
pub async fn add_inventory(
    pool: State<'_, SqlitePool>,
    req: CreateMovementRequest,
) -> Result<(), String> {
    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
    apply_movement(&mut tx, &req.as_movement()).await?;
    tx.commit().await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn undo_movement(pool: State<'_, SqlitePool>, id: i64) -> Result<(), String> {
    stock::undo(&pool, id).await
}
