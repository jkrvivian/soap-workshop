use chrono::{Local, NaiveDate};
use sqlx::SqlitePool;
use tauri::State;

use crate::models::customer::{Customer, SaveCustomerRequest};
use crate::models::order::{NewPayment, Order, SaveOrderRequest};
use crate::services::{customers, orders};

fn today() -> NaiveDate {
    Local::now().date_naive()
}

#[tauri::command]
pub async fn list_customers(pool: State<'_, SqlitePool>) -> Result<Vec<Customer>, String> {
    customers::list(&pool).await
}

#[tauri::command]
pub async fn save_customer(
    pool: State<'_, SqlitePool>,
    id: Option<i64>,
    req: SaveCustomerRequest,
) -> Result<i64, String> {
    customers::save(&pool, id, &req).await
}

#[tauri::command]
pub async fn set_customer_archived(
    pool: State<'_, SqlitePool>,
    id: i64,
    archived: bool,
) -> Result<(), String> {
    customers::set_archived(&pool, id, archived).await
}

#[tauri::command]
pub async fn list_orders(pool: State<'_, SqlitePool>) -> Result<Vec<Order>, String> {
    orders::list(&pool).await
}

#[tauri::command]
pub async fn save_order(
    pool: State<'_, SqlitePool>,
    id: Option<i64>,
    req: SaveOrderRequest,
    delivered_on: Option<NaiveDate>,
) -> Result<i64, String> {
    orders::save(&pool, id, &req, delivered_on, today()).await
}

#[tauri::command]
pub async fn deliver_order(
    pool: State<'_, SqlitePool>,
    id: i64,
    delivered_on: NaiveDate,
) -> Result<(), String> {
    orders::deliver(&pool, id, delivered_on, today()).await
}

#[tauri::command]
pub async fn cancel_order(pool: State<'_, SqlitePool>, id: i64) -> Result<(), String> {
    orders::cancel(&pool, id).await
}

#[tauri::command]
pub async fn add_payment(pool: State<'_, SqlitePool>, req: NewPayment) -> Result<(), String> {
    orders::add_payment(&pool, &req, today()).await
}

#[tauri::command]
pub async fn void_payment(pool: State<'_, SqlitePool>, id: i64) -> Result<(), String> {
    orders::void_payment(&pool, id).await
}
