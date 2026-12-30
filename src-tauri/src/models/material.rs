use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct Material {
    pub id: i64,
    pub name: String,
    pub category: String,
    pub unit: String,
    pub display_unit: Option<String>, // 'kg' or 'L'; amounts stay in `unit`
    pub current_stock: f64,
    pub low_stock_alert: Option<f64>,
    pub note: Option<String>,
    pub created_at: String,
    pub deleted_at: Option<String>,
    pub avg_unit_cost: Option<f64>,
    pub stock_status: String, // computed: 'out', 'low' or 'ok'
}

#[derive(Debug, Deserialize, Serialize)]
pub struct CreateMaterialRequest {
    pub name: String,
    pub category: String,
    pub unit: String,
    pub display_unit: Option<String>,
    pub current_stock: f64,
    pub low_stock_alert: Option<f64>,
    pub note: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct UpdateMaterialRequest {
    pub name: String,
    pub category: String,
    pub display_unit: Option<String>,
    pub low_stock_alert: Option<f64>,
    pub note: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct RemoveMaterialRequest {
    pub id: i64,
}
