use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Debug, Serialize, FromRow)]
pub struct Supplier {
    pub id: i64,
    pub name: String,
    pub contact: Option<String>,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub note: Option<String>,
    pub archived_at: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SaveSupplierRequest {
    pub name: String,
    pub contact: Option<String>,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub note: Option<String>,
}

/// What is left of one purchase.
#[derive(Debug, Serialize, FromRow)]
pub struct Lot {
    pub id: i64,
    pub material_id: i64,
    pub material_name: String,
    pub unit: String,
    pub display_unit: Option<String>,
    pub supplier_name: Option<String>,
    pub received_on: String,
    pub expires_on: Option<String>,
    pub qty_received: f64,
    pub qty_remaining: f64,
    pub total_cost: Option<i64>,
}
