use sqlx::SqlitePool;
use tauri::State;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

use crate::models::product::{
    CreateProductRequest, Product, RemoveProductRequest, UpdateProductRequest,
};
use crate::services::items;

#[tauri::command]
pub async fn list_products(pool: State<'_, SqlitePool>) -> Result<Vec<Product>, String> {
    items::list_products(&pool).await
}

#[tauri::command]
pub async fn add_product(
    pool: State<'_, SqlitePool>,
    product: CreateProductRequest,
) -> Result<(), String> {
    items::create_product(&pool, &product).await?;
    Ok(())
}

#[tauri::command]
pub async fn update_product(
    pool: State<'_, SqlitePool>,
    id: i64,
    req: UpdateProductRequest,
) -> Result<(), String> {
    items::update_product(&pool, id, &req).await
}

#[tauri::command]
pub async fn remove_product(
    app: tauri::AppHandle,
    pool: State<'_, SqlitePool>,
    product: RemoveProductRequest,
) -> Result<(), String> {
    let confirmed = app
        .dialog()
        .message("確定要刪除這個產品嗎？")
        .title("確認刪除")
        .buttons(MessageDialogButtons::OkCancel)
        .blocking_show();

    if confirmed {
        items::remove_product(&pool, product.id).await?;
    }
    Ok(())
}
