use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Debug, Serialize, FromRow)]
pub struct Recipe {
    pub id: i64,
    pub product_id: i64,
    pub product_name: String,
    pub product_unit: String,
    pub name: String,
    pub version: i64,
    pub yield_qty: i64,
    pub cure_days: i64,
    pub note: Option<String>,
    #[sqlx(skip)]
    pub items: Vec<RecipeItem>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct RecipeItem {
    #[serde(skip)]
    pub recipe_id: i64,
    pub material_id: i64,
    pub material_name: String,
    pub category: String,
    pub unit: String,
    pub current_stock: f64,
    pub avg_unit_cost: Option<f64>,
    pub stage: String,
    pub quantity: f64,
}

/// A material and how much of it to use, for recipes and batches.
#[derive(Debug, Clone, Deserialize)]
pub struct Ingredient {
    pub material_id: i64,
    pub stage: String, // 'start' (making the soap) or 'finish' (packing it)
    pub quantity: f64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SaveRecipeRequest {
    pub product_id: i64,
    pub name: String,
    pub yield_qty: i64,
    pub cure_days: i64,
    pub note: Option<String>,
    pub items: Vec<Ingredient>,
}
