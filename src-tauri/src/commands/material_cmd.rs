use sqlx::SqlitePool;
use tauri::State;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

use crate::models::material::{
    CreateMaterialRequest, Material, RemoveMaterialRequest, UpdateMaterialRequest,
};
use crate::services::items;

#[tauri::command]
pub async fn list_materials(pool: State<'_, SqlitePool>) -> Result<Vec<Material>, String> {
    items::list_materials(&pool).await
}

#[tauri::command]
pub async fn add_material(
    pool: State<'_, SqlitePool>,
    material: CreateMaterialRequest,
) -> Result<(), String> {
    items::create_material(&pool, &material).await?;
    Ok(())
}

#[tauri::command]
pub async fn update_material(
    pool: State<'_, SqlitePool>,
    id: i64,
    req: UpdateMaterialRequest,
) -> Result<(), String> {
    items::update_material(&pool, id, &req).await
}

#[tauri::command]
pub async fn remove_material(
    app: tauri::AppHandle,
    pool: State<'_, SqlitePool>,
    material: RemoveMaterialRequest,
) -> Result<(), String> {
    let confirmed = app
        .dialog()
        .message("確定要刪除這個原料嗎？")
        .title("確認刪除")
        .buttons(MessageDialogButtons::OkCancel)
        .blocking_show();

    if confirmed {
        items::remove_material(&pool, material.id).await?;
    }
    Ok(())
}
