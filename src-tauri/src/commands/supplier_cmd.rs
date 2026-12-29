use sqlx::SqlitePool;
use tauri::State;

use crate::models::supplier::{Lot, SaveSupplierRequest, Supplier};
use crate::services::items::{self, DeletedItem};
use crate::services::{lots, suppliers};

#[tauri::command]
pub async fn list_suppliers(pool: State<'_, SqlitePool>) -> Result<Vec<Supplier>, String> {
    suppliers::list(&pool).await
}

#[tauri::command]
pub async fn save_supplier(
    pool: State<'_, SqlitePool>,
    id: Option<i64>,
    req: SaveSupplierRequest,
) -> Result<i64, String> {
    suppliers::save(&pool, id, &req).await
}

#[tauri::command]
pub async fn set_supplier_archived(
    pool: State<'_, SqlitePool>,
    id: i64,
    archived: bool,
) -> Result<(), String> {
    suppliers::set_archived(&pool, id, archived).await
}

#[tauri::command]
pub async fn list_lots(pool: State<'_, SqlitePool>) -> Result<Vec<Lot>, String> {
    lots::list(&pool).await
}

#[tauri::command]
pub async fn discard_lot(pool: State<'_, SqlitePool>, id: i64) -> Result<(), String> {
    lots::discard(&pool, id).await
}

#[tauri::command]
pub async fn list_deleted_items(pool: State<'_, SqlitePool>) -> Result<Vec<DeletedItem>, String> {
    items::list_deleted(&pool).await
}

#[tauri::command]
pub async fn restore_item(
    pool: State<'_, SqlitePool>,
    item_type: String,
    id: i64,
) -> Result<(), String> {
    items::restore(&pool, &item_type, id).await
}
