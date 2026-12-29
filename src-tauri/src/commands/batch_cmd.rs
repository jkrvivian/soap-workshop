use chrono::{Local, NaiveDate};
use sqlx::SqlitePool;
use tauri::State;

use crate::models::batch::{Batch, CreateBatchRequest};
use crate::models::recipe::Ingredient;
use crate::services::batches;

fn today() -> NaiveDate {
    Local::now().date_naive()
}

#[tauri::command]
pub async fn list_batches(pool: State<'_, SqlitePool>) -> Result<Vec<Batch>, String> {
    batches::list(&pool).await
}

#[tauri::command]
pub async fn create_batch(
    pool: State<'_, SqlitePool>,
    req: CreateBatchRequest,
) -> Result<i64, String> {
    batches::create(&pool, &req, today()).await
}

#[tauri::command]
pub async fn start_batch(
    pool: State<'_, SqlitePool>,
    id: i64,
    started_on: NaiveDate,
    items: Vec<Ingredient>,
) -> Result<(), String> {
    batches::start(&pool, id, started_on, &items, today()).await
}

#[tauri::command]
pub async fn finish_batch(
    pool: State<'_, SqlitePool>,
    id: i64,
    actual_qty: i64,
    items: Vec<Ingredient>,
) -> Result<(), String> {
    batches::finish(&pool, id, actual_qty, &items).await
}

#[tauri::command]
pub async fn fail_batch(
    pool: State<'_, SqlitePool>,
    id: i64,
    reason: String,
) -> Result<(), String> {
    batches::fail(&pool, id, &reason).await
}

#[tauri::command]
pub async fn cancel_batch(pool: State<'_, SqlitePool>, id: i64) -> Result<(), String> {
    batches::cancel(&pool, id).await
}
