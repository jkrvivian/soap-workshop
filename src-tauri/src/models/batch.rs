use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

use super::recipe::Ingredient;

#[derive(Debug, Serialize, FromRow)]
pub struct Batch {
    pub id: i64,
    pub batch_no: Option<String>,
    pub recipe_name: String,
    pub recipe_version: i64,
    pub product_name: String,
    pub product_unit: String,
    pub status: String,
    pub planned_qty: i64,
    pub actual_qty: Option<i64>,
    pub cure_days: i64,
    pub started_on: Option<String>,
    pub ready_on: Option<String>,
    pub ended_at: Option<String>,
    pub end_reason: Option<String>,
    pub note: Option<String>,
    pub created_at: String,
    /// Material cost so far. Incomplete when some material has no known cost.
    #[sqlx(skip)]
    pub cost: f64,
    #[sqlx(skip)]
    pub is_cost_complete: bool,
    #[sqlx(skip)]
    pub items: Vec<BatchItem>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct BatchItem {
    #[serde(skip)]
    pub batch_id: i64,
    pub material_id: i64,
    pub material_name: String,
    pub unit: String,
    pub current_stock: f64,
    pub stage: String,
    pub planned_qty: f64,
    pub actual_qty: Option<f64>,
    pub unit_cost: Option<f64>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateBatchRequest {
    pub recipe_id: i64,
    pub planned_qty: i64,
    pub items: Vec<Ingredient>,
    pub note: Option<String>,
    /// Starts the batch right away; `None` only plans it.
    pub started_on: Option<NaiveDate>,
}
