use sqlx::SqlitePool;
use tauri::State;

use crate::models::movement::{CreateMovementRequest, Movement};
use crate::services::db_error::db_error;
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
pub async fn list_purchases(pool: State<'_, SqlitePool>) -> Result<Vec<Movement>, String> {
    stock::list_purchases(&pool).await
}

#[tauri::command]
pub async fn add_inventory(
    pool: State<'_, SqlitePool>,
    req: CreateMovementRequest,
) -> Result<(), String> {
    let mut tx = pool.begin().await.map_err(db_error)?;
    apply_movement(&mut tx, &req.as_movement()).await?;
    tx.commit().await.map_err(db_error)
}

#[tauri::command]
pub async fn undo_movement(pool: State<'_, SqlitePool>, id: i64) -> Result<(), String> {
    stock::undo(&pool, id).await
}
