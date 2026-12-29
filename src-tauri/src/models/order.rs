use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Debug, Serialize, FromRow)]
pub struct Order {
    pub id: i64,
    pub customer_id: Option<i64>,
    pub customer_name: Option<String>,
    pub status: String, // 'open', 'delivered' or 'cancelled'
    pub order_date: String,
    pub delivered_on: Option<String>,
    pub channel: Option<String>,
    pub note: Option<String>,
    pub total: i64,
    pub paid: i64,
    /// Still to be paid. Negative when a cancelled order needs a refund.
    pub balance: i64,
    #[sqlx(skip)]
    pub items: Vec<OrderItem>,
    #[sqlx(skip)]
    pub payments: Vec<Payment>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct OrderItem {
    #[serde(skip)]
    pub order_id: i64,
    pub id: i64,
    pub product_id: i64,
    pub product_name: String,
    pub quantity: i64,
    pub unit_price: i64,
}

#[derive(Debug, Serialize, FromRow)]
pub struct Payment {
    #[serde(skip)]
    pub order_id: i64,
    pub id: i64,
    pub paid_on: String,
    pub amount: i64,
    pub method: Option<String>,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct NewOrderItem {
    pub product_id: i64,
    pub quantity: i64,
    pub unit_price: i64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SaveOrderRequest {
    pub customer_id: Option<i64>,
    pub order_date: NaiveDate,
    pub channel: Option<String>,
    pub note: Option<String>,
    pub items: Vec<NewOrderItem>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct NewPayment {
    pub order_id: i64,
    pub paid_on: NaiveDate,
    pub amount: i64,
    pub method: Option<String>,
    pub note: Option<String>,
}
