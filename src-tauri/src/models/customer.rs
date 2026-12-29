use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Debug, Serialize, FromRow)]
pub struct Customer {
    pub id: i64,
    pub name: String,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub note: Option<String>,
    pub archived_at: Option<String>,
    // Computed from orders that were not cancelled
    pub order_count: i64,
    pub total: i64,
    pub owed: i64,
    pub last_order_on: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SaveCustomerRequest {
    pub name: String,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub note: Option<String>,
}
