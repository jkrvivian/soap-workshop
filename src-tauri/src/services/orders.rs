//! Orders and payments. Delivering takes products out of stock; paying is
//! independent of that, because customers pay later.

use std::collections::HashMap;

use chrono::NaiveDate;
use sqlx::{SqliteConnection, SqlitePool};

use crate::models::movement::NewMovement;
use crate::models::order::{NewPayment, Order, OrderItem, Payment, SaveOrderRequest};
use crate::services::db_error::db_error;
use crate::services::stock::{apply_movement, reverse};

pub async fn list(pool: &SqlitePool) -> Result<Vec<Order>, String> {
    let mut orders: Vec<Order> = sqlx::query_as(
        "WITH amounts AS (
             SELECT o.*, c.name AS customer_name,
                 (SELECT COALESCE(SUM(quantity * unit_price), 0)
                  FROM sales_items WHERE order_id = o.id) AS total,
                 (SELECT COALESCE(SUM(amount), 0)
                  FROM payments WHERE order_id = o.id AND voided_at IS NULL) AS paid
             FROM sales_orders o LEFT JOIN customers c ON c.id = o.customer_id
         )
         SELECT *, CASE status WHEN 'cancelled' THEN -paid ELSE total - paid END AS balance
         FROM amounts ORDER BY order_date DESC, id DESC",
    )
    .fetch_all(pool)
    .await
    .map_err(db_error)?;
    let items: Vec<OrderItem> = sqlx::query_as("SELECT * FROM sales_items ORDER BY id")
        .fetch_all(pool)
        .await
        .map_err(db_error)?;
    let payments: Vec<Payment> =
        sqlx::query_as("SELECT * FROM payments WHERE voided_at IS NULL ORDER BY paid_on, id")
            .fetch_all(pool)
            .await
            .map_err(db_error)?;

    let index: HashMap<i64, usize> = orders.iter().enumerate().map(|(i, o)| (o.id, i)).collect();
    for item in items {
        orders[index[&item.order_id]].items.push(item);
    }
    for payment in payments {
        orders[index[&payment.order_id]].payments.push(payment);
    }
    Ok(orders)
}

fn check_day(day: NaiveDate, today: NaiveDate) -> Result<(), String> {
    (day <= today)
        .then_some(())
        .ok_or_else(|| "日期不可晚於今天".to_string())
}

/// (total, paid)
async fn amounts(conn: &mut SqliteConnection, order_id: i64) -> Result<(i64, i64), String> {
    sqlx::query_as(
        "SELECT
            (SELECT COALESCE(SUM(quantity * unit_price), 0) FROM sales_items WHERE order_id = ?1),
            (SELECT COALESCE(SUM(amount), 0) FROM payments
             WHERE order_id = ?1 AND voided_at IS NULL)",
    )
    .bind(order_id)
    .fetch_one(conn)
    .await
    .map_err(db_error)
}

/// Creates an order, or changes one that is still open. With `delivered_on`
/// it is delivered in the same step.
pub async fn save(
    pool: &SqlitePool,
    id: Option<i64>,
    req: &SaveOrderRequest,
    delivered_on: Option<NaiveDate>,
    today: NaiveDate,
) -> Result<i64, String> {
    check_day(req.order_date, today)?;
    if req.items.is_empty() {
        return Err("請至少加入一種產品".to_string());
    }
    if req.items.iter().any(|i| i.quantity < 1) {
        return Err("產品數量至少為 1".to_string());
    }
    if req.items.iter().any(|i| i.unit_price < 0) {
        return Err("價格不可為負數".to_string());
    }

    let mut tx = pool.begin().await.map_err(db_error)?;
    let result = match id {
        Some(id) => sqlx::query(
            "UPDATE sales_orders SET customer_id = ?, order_date = ?, channel = ?, note = ?
             WHERE id = ? AND status = 'open'",
        )
        .bind(req.customer_id)
        .bind(req.order_date.to_string())
        .bind(&req.channel)
        .bind(&req.note)
        .bind(id),
        None => sqlx::query(
            "INSERT INTO sales_orders (customer_id, order_date, channel, note, status, created_at)
             VALUES (?, ?, ?, ?, 'open', ?)",
        )
        .bind(req.customer_id)
        .bind(req.order_date.to_string())
        .bind(&req.channel)
        .bind(&req.note)
        .bind(chrono::Utc::now().to_rfc3339()),
    }
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    if result.rows_affected() == 0 {
        return Err("只能修改尚未交貨的訂單".to_string());
    }
    let id = id.unwrap_or_else(|| result.last_insert_rowid());

    sqlx::query("DELETE FROM sales_items WHERE order_id = ?")
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    for item in &req.items {
        let added = sqlx::query(
            "INSERT INTO sales_items (order_id, product_id, product_name, quantity, unit_price)
             SELECT ?, id, name, ?, ? FROM products WHERE id = ? AND deleted_at IS NULL",
        )
        .bind(id)
        .bind(item.quantity)
        .bind(item.unit_price)
        .bind(item.product_id)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
        if added.rows_affected() == 0 {
            return Err("查無此產品，可能已被刪除".to_string());
        }
    }
    let (total, paid) = amounts(&mut tx, id).await?;
    if paid > total {
        return Err(format!("已收款 {paid} 元，訂單金額不可低於此數"));
    }
    if let Some(day) = delivered_on {
        deliver_in(&mut tx, id, day, today).await?;
    }
    tx.commit().await.map_err(db_error)?;
    Ok(id)
}

/// Takes every product out of stock, or none if any is short.
pub async fn deliver(
    pool: &SqlitePool,
    id: i64,
    delivered_on: NaiveDate,
    today: NaiveDate,
) -> Result<(), String> {
    let mut tx = pool.begin().await.map_err(db_error)?;
    deliver_in(&mut tx, id, delivered_on, today).await?;
    tx.commit().await.map_err(db_error)
}

async fn deliver_in(
    conn: &mut SqliteConnection,
    id: i64,
    delivered_on: NaiveDate,
    today: NaiveDate,
) -> Result<(), String> {
    check_day(delivered_on, today)?;
    let result = sqlx::query(
        "UPDATE sales_orders SET status = 'delivered', delivered_on = ?
         WHERE id = ? AND status = 'open'",
    )
    .bind(delivered_on.to_string())
    .bind(id)
    .execute(&mut *conn)
    .await
    .map_err(db_error)?;
    if result.rows_affected() == 0 {
        return Err("訂單已交貨或取消，請重新整理".to_string());
    }
    let items: Vec<(i64, i64)> =
        sqlx::query_as("SELECT product_id, quantity FROM sales_items WHERE order_id = ?")
            .bind(id)
            .fetch_all(&mut *conn)
            .await
            .map_err(db_error)?;
    for (product_id, quantity) in items {
        apply_movement(
            conn,
            &NewMovement {
                item_type: "product",
                item_id: product_id,
                action_type: "out",
                amount: quantity as f64,
                reason: Some("sale"),
                order_id: Some(id),
                ..Default::default()
            },
        )
        .await?;
    }
    Ok(())
}

/// Puts delivered products back with reversing movements. The order stays
/// visible, and money already received shows as a refund to make.
pub async fn cancel(pool: &SqlitePool, id: i64) -> Result<(), String> {
    let mut tx = pool.begin().await.map_err(db_error)?;
    let result = sqlx::query(
        "UPDATE sales_orders SET status = 'cancelled', cancelled_at = ?
         WHERE id = ? AND status != 'cancelled'",
    )
    .bind(chrono::Utc::now().to_rfc3339())
    .bind(id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    if result.rows_affected() == 0 {
        return Err("訂單已取消，請重新整理".to_string());
    }
    let movements: Vec<i64> = sqlx::query_scalar(
        "SELECT id FROM inventory_logs WHERE order_id = ? AND reverses_log_id IS NULL",
    )
    .bind(id)
    .fetch_all(&mut *tx)
    .await
    .map_err(db_error)?;
    for movement in movements {
        reverse(&mut tx, movement, "取消訂單").await?;
    }
    tx.commit().await.map_err(db_error)
}

/// Records a payment, or a refund when the order is cancelled. The amount is
/// always given as a positive number.
pub async fn add_payment(
    pool: &SqlitePool,
    req: &NewPayment,
    today: NaiveDate,
) -> Result<(), String> {
    check_day(req.paid_on, today)?;
    if req.amount < 1 {
        return Err("金額必須大於 0".to_string());
    }
    let mut tx = pool.begin().await.map_err(db_error)?;
    let id = sqlx::query(
        "INSERT INTO payments (order_id, paid_on, amount, method, note, created_at)
         SELECT id, ?, CASE status WHEN 'cancelled' THEN -1 ELSE 1 END * ?, ?, ?, ?
         FROM sales_orders WHERE id = ?",
    )
    .bind(req.paid_on.to_string())
    .bind(req.amount)
    .bind(&req.method)
    .bind(&req.note)
    .bind(chrono::Utc::now().to_rfc3339())
    .bind(req.order_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    if id.rows_affected() == 0 {
        return Err("查無此訂單".to_string());
    }
    check_paid(&mut tx, req.order_id).await?;
    tx.commit().await.map_err(db_error)
}

/// Takes back a payment that was entered by mistake.
pub async fn void_payment(pool: &SqlitePool, id: i64) -> Result<(), String> {
    let mut tx = pool.begin().await.map_err(db_error)?;
    let order_id: i64 = sqlx::query_scalar(
        "UPDATE payments SET voided_at = ? WHERE id = ? AND voided_at IS NULL RETURNING order_id",
    )
    .bind(chrono::Utc::now().to_rfc3339())
    .bind(id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(db_error)?
    .ok_or("這筆收款已刪除，請重新整理")?;
    check_paid(&mut tx, order_id).await?;
    tx.commit().await.map_err(db_error)
}

async fn check_paid(conn: &mut SqliteConnection, order_id: i64) -> Result<(), String> {
    let (total, paid) = amounts(conn, order_id).await?;
    if paid > total {
        return Err("收款超過訂單金額".to_string());
    }
    if paid < 0 {
        return Err("退款超過已收金額".to_string());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::testing::test_pool;
    use crate::models::customer::SaveCustomerRequest;
    use crate::models::order::NewOrderItem;
    use crate::services::batches::tests::{day, product};
    use crate::services::stock::list_movements;
    use crate::services::{customers, items};

    const TODAY: &str = "2026-12-29";

    async fn customer(pool: &SqlitePool, name: &str) -> i64 {
        let req = SaveCustomerRequest {
            name: name.into(),
            phone: Some("0912-345-678".into()),
            email: None,
            note: None,
        };
        customers::save(pool, None, &req).await.unwrap()
    }

    fn order(customer_id: Option<i64>, items: &[(i64, i64, i64)]) -> SaveOrderRequest {
        SaveOrderRequest {
            customer_id,
            order_date: day("2026-12-20"),
            channel: None,
            note: None,
            items: items
                .iter()
                .map(|&(product_id, quantity, unit_price)| NewOrderItem {
                    product_id,
                    quantity,
                    unit_price,
                })
                .collect(),
        }
    }

    fn payment(order_id: i64, amount: i64) -> NewPayment {
        NewPayment {
            order_id,
            paid_on: day(TODAY),
            amount,
            method: None,
            note: None,
        }
    }

    /// (on hand, reserved) for each product, by ID
    async fn stock(pool: &SqlitePool) -> Vec<(i64, i64)> {
        let mut all = items::list_products(pool).await.unwrap();
        all.sort_by_key(|p| p.id);
        all.iter().map(|p| (p.current_stock, p.reserved)).collect()
    }

    #[tokio::test]
    async fn delivery_and_payment_are_separate() {
        let (_dir, pool) = test_pool().await;
        let olive = product(&pool, "橄欖油皂", 10).await;
        let wang = customer(&pool, "王小姐").await;
        let today = day(TODAY);

        let req = order(Some(wang), &[(olive, 4, 150)]);
        let id = save(&pool, None, &req, None, today).await.unwrap();
        assert_eq!(stock(&pool).await, [(10, 4)]);
        assert_eq!(customers::list(&pool).await.unwrap()[0].owed, 0);

        deliver(&pool, id, today, today).await.unwrap();
        assert_eq!(stock(&pool).await, [(6, 0)]);
        assert!(deliver(&pool, id, today, today).await.is_err());
        assert!(save(&pool, Some(id), &req, None, today).await.is_err());

        add_payment(&pool, &payment(id, 200), today).await.unwrap();
        let saved = &list(&pool).await.unwrap()[0];
        assert_eq!((saved.total, saved.paid, saved.balance), (600, 200, 400));
        assert_eq!(customers::list(&pool).await.unwrap()[0].owed, 400);

        assert!(add_payment(&pool, &payment(id, 401), today).await.is_err());
        add_payment(&pool, &payment(id, 400), today).await.unwrap();
        let saved = &list(&pool).await.unwrap()[0];
        assert_eq!((saved.balance, saved.payments.len()), (0, 2));

        void_payment(&pool, saved.payments[1].id).await.unwrap();
        assert!(void_payment(&pool, saved.payments[1].id).await.is_err());
        let summary = &customers::list(&pool).await.unwrap()[0];
        assert_eq!((summary.owed, summary.total), (400, 600));
        assert_eq!(summary.last_order_on.as_deref(), Some("2026-12-20"));
    }

    #[tokio::test]
    async fn a_short_delivery_changes_nothing() {
        let (_dir, pool) = test_pool().await;
        let olive = product(&pool, "橄欖油皂", 10).await;
        let lavender = product(&pool, "薰衣草皂", 1).await;
        let today = day(TODAY);

        // Orders may exceed stock while a batch is curing.
        let req = order(None, &[(olive, 4, 150), (lavender, 2, 150)]);
        let id = save(&pool, None, &req, None, today).await.unwrap();
        let error = deliver(&pool, id, today, today).await.unwrap_err();
        assert!(error.contains("薰衣草皂"), "{error}");
        assert_eq!(stock(&pool).await, [(10, 4), (1, 2)]);
        assert_eq!(list(&pool).await.unwrap()[0].status, "open");

        // The same in one step leaves no order behind.
        assert!(save(&pool, None, &req, Some(today), today).await.is_err());
        assert_eq!(list(&pool).await.unwrap().len(), 1);
    }

    #[tokio::test]
    async fn cancelling_returns_products_and_asks_for_a_refund() {
        let (_dir, pool) = test_pool().await;
        let olive = product(&pool, "橄欖油皂", 10).await;
        let today = day(TODAY);
        let req = order(None, &[(olive, 4, 150), (olive, 1, 0)]);
        let id = save(&pool, None, &req, Some(today), today).await.unwrap();
        add_payment(&pool, &payment(id, 600), today).await.unwrap();
        // Even a product that is no longer made must come back.
        items::remove_product(&pool, olive).await.unwrap();

        cancel(&pool, id).await.unwrap();
        assert!(cancel(&pool, id).await.is_err());
        let on_hand: i64 = sqlx::query_scalar("SELECT current_stock FROM products")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(on_hand, 10);
        assert_eq!(list(&pool).await.unwrap()[0].balance, -600);
        // Only the delivery happened on that day, not its return.
        let movements = list_movements(&pool, Some(4)).await.unwrap();
        let days: Vec<_> = movements.iter().map(|m| m.happened_on.as_deref()).collect();
        assert_eq!(days, [None, None, Some(TODAY), Some(TODAY)]);

        assert!(add_payment(&pool, &payment(id, 601), today).await.is_err());
        add_payment(&pool, &payment(id, 600), today).await.unwrap();
        let saved = &list(&pool).await.unwrap()[0];
        assert_eq!((saved.balance, saved.payments[1].amount), (0, -600));
        // Taking back the payment would leave only the refund.
        assert!(void_payment(&pool, saved.payments[0].id).await.is_err());
    }

    #[tokio::test]
    async fn open_orders_can_change_but_not_below_what_was_paid() {
        let (_dir, pool) = test_pool().await;
        let olive = product(&pool, "橄欖油皂", 10).await;
        let today = day(TODAY);
        let id = save(&pool, None, &order(None, &[(olive, 4, 150)]), None, today)
            .await
            .unwrap();
        add_payment(&pool, &payment(id, 300), today).await.unwrap();
        assert!(items::remove_product(&pool, olive).await.is_err());

        let less = order(None, &[(olive, 1, 150)]);
        assert!(save(&pool, Some(id), &less, None, today).await.is_err());
        let fewer = order(None, &[(olive, 2, 150)]);
        save(&pool, Some(id), &fewer, None, today).await.unwrap();
        assert_eq!(stock(&pool).await, [(10, 2)]);

        for bad in [
            order(None, &[]),
            order(None, &[(olive, 0, 150)]),
            order(None, &[(olive, 1, -1)]),
            order(None, &[(999, 1, 150)]),
        ] {
            assert!(save(&pool, None, &bad, None, today).await.is_err());
        }
        assert_eq!(list(&pool).await.unwrap().len(), 1);
    }

    #[tokio::test]
    async fn past_orders_keep_their_names_and_prices() {
        let (_dir, pool) = test_pool().await;
        let olive = product(&pool, "橄欖油皂", 10).await;
        let wang = customer(&pool, "王小姐").await;
        let today = day(TODAY);
        let req = order(Some(wang), &[(olive, 1, 150)]);
        save(&pool, None, &req, Some(today), today).await.unwrap();

        let update = crate::models::product::UpdateProductRequest {
            name: "馬賽皂".into(),
            category: "沐浴".into(),
            low_stock_alert: None,
            price: Some(200),
            note: None,
        };
        items::update_product(&pool, olive, &update).await.unwrap();
        customers::set_archived(&pool, wang, true).await.unwrap();

        let saved = &list(&pool).await.unwrap()[0];
        assert_eq!(saved.items[0].product_name, "橄欖油皂");
        assert_eq!(saved.items[0].unit_price, 150);
        assert_eq!(saved.customer_name.as_deref(), Some("王小姐"));
        assert_eq!(customers::list(&pool).await.unwrap()[0].owed, 150);
    }
}
