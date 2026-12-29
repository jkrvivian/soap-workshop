use sqlx::SqlitePool;
use tauri::State;

use crate::models::recipe::{Recipe, SaveRecipeRequest};
use crate::services::recipes;

#[tauri::command]
pub async fn list_recipes(pool: State<'_, SqlitePool>) -> Result<Vec<Recipe>, String> {
    recipes::list(&pool).await
}

#[tauri::command]
pub async fn save_recipe(
    pool: State<'_, SqlitePool>,
    id: Option<i64>,
    req: SaveRecipeRequest,
) -> Result<i64, String> {
    recipes::save(&pool, id, &req).await
}

#[tauri::command]
pub async fn archive_recipe(pool: State<'_, SqlitePool>, id: i64) -> Result<(), String> {
    recipes::archive(&pool, id).await
}
