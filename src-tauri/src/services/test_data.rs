//! Made-up records for trying out and debugging the app. They cover every
//! page, including unusual cases such as failed batches and refunds.

use std::collections::HashMap;

use chrono::{Duration, NaiveDate};
use sqlx::SqlitePool;

use crate::models::batch::CreateBatchRequest;
use crate::models::customer::SaveCustomerRequest;
use crate::models::material::CreateMaterialRequest;
use crate::models::movement::{CreateMovementRequest, Purchase};
use crate::models::order::{NewOrderItem, NewPayment, SaveOrderRequest};
use crate::models::product::CreateProductRequest;
use crate::models::recipe::{Ingredient, SaveRecipeRequest};
use crate::models::supplier::SaveSupplierRequest;
use crate::services::db_error::db_error;
use crate::services::stock::{self, apply_movement};
use crate::services::{batches, customers, items, orders, recipes, suppliers};

const LAVENDER: &str = "薰衣草手工皂";
const OLIVE: &str = "橄欖油手工皂";
const OAT: &str = "蜜糖燕麥皂";
const CHARCOAL: &str = "活性炭皂";

const OIL_SHOP: &str = "好油行（範例）";
const HERB_SHOP: &str = "香草原料坊（範例）";
const PAPER_SHOP: &str = "包材小舖（範例）";

const WANG: &str = "王小姐（範例）";
const CHEN: &str = "陳先生（範例）";
const LIN: &str = "林太太（範例）";
const CHANG: &str = "張小姐（範例）";
const STORE: &str = "好日子選物店（範例）";

type Amounts<'a> = &'a [(&'a str, f64)];

/// Fills an empty database. The story below is written for 2026 and moved so
/// that it ends yesterday.
pub async fn fill(pool: &SqlitePool, today: NaiveDate) -> Result<(), String> {
    let mut b = Builder {
        pool,
        today,
        last_log: 0,
        ids: HashMap::new(),
    };

    b.add_items().await?;
    b.add_contacts().await?;

    let lavender: Amounts = &[
        ("橄欖油", 700.0),
        ("椰子油", 300.0),
        ("氫氧化鈉", 135.0),
        ("薰衣草精油", 20.0),
    ];
    let olive: Amounts = &[("橄欖油", 1000.0), ("氫氧化鈉", 128.0)];
    let charcoal: Amounts = &[
        ("橄欖油", 500.0),
        ("椰子油", 300.0),
        ("棕櫚油", 200.0),
        ("氫氧化鈉", 145.0),
        ("活性碳粉", 15.0),
    ];
    let oat: Amounts = &[
        ("橄欖油", 600.0),
        ("椰子油", 200.0),
        ("乳木果脂", 200.0),
        ("氫氧化鈉", 132.0),
        ("燕麥粉", 30.0),
    ];
    let lavender_soap = b.recipe(None, LAVENDER, LAVENDER, 42, lavender).await?;
    let olive_soap = b.recipe(None, OLIVE, "經典橄欖皂", 60, olive).await?;
    let charcoal_soap = b
        .recipe(None, CHARCOAL, "活性炭潔淨皂", 42, charcoal)
        .await?;
    let oat_soap = b.recipe(None, OAT, OAT, 42, oat).await?;

    // August and September
    let id = b
        .order(
            (8, 15),
            Some((8, 16)),
            WANG,
            "私訊",
            &[(OLIVE, 4, 150), (LAVENDER, 2, 150)],
        )
        .await?;
    b.pay((8, 25), id, 900, "轉帳").await?;
    b.buy((9, 1), "橄欖油", 5000.0, 2600, OIL_SHOP, Some(365))
        .await?;
    b.buy((9, 1), "椰子油", 1000.0, 380, OIL_SHOP, Some(395))
        .await?;
    b.buy((9, 1), "氫氧化鈉", 1000.0, 120, HERB_SHOP, None)
        .await?;
    b.buy((9, 1), "薰衣草精油", 100.0, 900, HERB_SHOP, Some(547))
        .await?;
    b.buy((9, 2), "包裝紙", 100.0, 300, PAPER_SHOP, None)
        .await?;
    b.buy((9, 2), "貼紙", 200.0, 400, PAPER_SHOP, None).await?;
    b.buy((9, 2), "麻繩", 80.0, 160, PAPER_SHOP, None).await?;
    b.buy((9, 2), "棕櫚油", 2000.0, 500, OIL_SHOP, Some(333))
        .await?;
    b.buy((9, 2), "活性碳粉", 50.0, 150, HERB_SHOP, Some(730))
        .await?;
    let first = b
        .batch(Some((9, 5)), lavender_soap, lavender, 24, None)
        .await?;
    let id = b
        .order(
            (9, 13),
            Some((9, 13)),
            "",
            "市集",
            &[(LAVENDER, 5, 150), (OAT, 3, 160)],
        )
        .await?;
    b.pay((9, 13), id, 1230, "現金").await?;
    let second = b.batch(Some((9, 20)), olive_soap, olive, 12, None).await?;

    // October
    let id = b
        .order(
            (10, 3),
            Some((10, 5)),
            STORE,
            "寄售",
            &[(OAT, 20, 110), (CHARCOAL, 10, 110)],
        )
        .await?;
    b.pay((10, 31), id, 3300, "轉帳").await?;
    let spoiled = b
        .batch(Some((10, 10)), charcoal_soap, charcoal, 12, None)
        .await?;
    b.finish((10, 17), first, 23).await?;
    let note = Some("攪拌時間縮短到 20 分鐘");
    let third = b
        .batch(Some((10, 24)), charcoal_soap, charcoal, 12, note)
        .await?;

    // November: lots that have expired and that expire soon
    b.buy((11, 1), "橄欖油", 3000.0, 1650, OIL_SHOP, Some(365))
        .await?;
    b.buy((11, 1), "乳木果脂", 500.0, 450, HERB_SHOP, Some(49))
        .await?;
    b.buy((11, 1), "茶樹精油", 60.0, 480, HERB_SHOP, Some(75))
        .await?;
    b.buy((11, 1), "燕麥粉", 30.0, 45, HERB_SHOP, Some(181))
        .await?;
    batches::fail(pool, spoiled, "表面出現黃斑，疑似酸敗").await?;
    b.date_batch((11, 2), spoiled).await?;
    b.batch(Some((11, 5)), olive_soap, olive, 12, None).await?; // still curing
    let note = Some("加入乾燥花");
    b.batch(Some((11, 10)), lavender_soap, lavender, 12, note)
        .await?; // ready to pack
    b.change((11, 12), "product", OAT, "out", 2.0, "gift", "送給鄰居試用")
        .await?;
    b.order(
        (11, 14),
        Some((11, 15)),
        CHEN,
        "私訊",
        &[(LAVENDER, 6, 150), (CHARCOAL, 2, 150)],
    )
    .await?; // unpaid
    b.finish((11, 19), second, 12).await?;
    let olive: Amounts = &[("橄欖油", 980.0), ("氫氧化鈉", 125.0)];
    b.recipe(Some(olive_soap), OLIVE, "經典橄欖皂", 60, olive)
        .await?; // second version
    b.change(
        (11, 25),
        "material",
        "茶樹精油",
        "out",
        5.0,
        "waste",
        "瓶子打翻",
    )
    .await?;
    let id = b
        .order((11, 28), Some((11, 28)), CHANG, "", &[(OLIVE, 3, 150)])
        .await?;
    b.pay((11, 28), id, 450, "現金").await?;
    customers::set_archived(pool, b.id(CHANG)?, true).await?;

    // December
    b.finish((12, 5), third, 11).await?;
    let id = b
        .order(
            (12, 8),
            Some((12, 10)),
            STORE,
            "寄售",
            &[(OAT, 13, 110), (LAVENDER, 10, 110)],
        )
        .await?;
    b.pay((12, 20), id, 1000, "轉帳").await?; // paid in part
    let id = b
        .order((12, 12), Some((12, 13)), LIN, "LINE", &[(LAVENDER, 4, 150)])
        .await?;
    b.pay((12, 13), id, 600, "LINE Pay").await?;
    orders::cancel(pool, id).await?; // needs a refund
    b.date_movements((12, 16)).await?;
    b.change(
        (12, 18),
        "material",
        "棕櫚油",
        "in",
        5000.0,
        "other",
        "數量打錯",
    )
    .await?;
    stock::undo(pool, b.last_log).await?;
    b.date_movements((12, 18)).await?;
    b.batch(Some((12, 20)), charcoal_soap, charcoal, 12, None)
        .await?;
    b.order(
        (12, 22),
        Some((12, 23)),
        WANG,
        "私訊",
        &[(OLIVE, 4, 150), (LAVENDER, 2, 150)],
    )
    .await?;
    b.order(
        (12, 27),
        None,
        LIN,
        "LINE",
        &[(OAT, 12, 160), (LAVENDER, 3, 150)],
    )
    .await?; // more than in stock
    b.batch(None, oat_soap, oat, 24, Some("年後製作，先補燕麥粉"))
        .await?;
    let id = b.batch(None, lavender_soap, lavender, 12, None).await?;
    batches::cancel(pool, id).await?;
    b.change(
        (12, 28),
        "material",
        "橄欖油",
        "adj",
        7350.0,
        "correction",
        "年底盤點",
    )
    .await?;
    items::remove_material(pool, b.id("玫瑰精油")?).await
}

/// Month and day in the story.
type Day = (u32, u32);

struct Builder<'a> {
    pool: &'a SqlitePool,
    today: NaiveDate,
    /// The newest movement that already has its date.
    last_log: i64,
    ids: HashMap<&'static str, i64>,
}

impl Builder<'_> {
    fn id(&self, name: &str) -> Result<i64, String> {
        self.ids
            .get(name)
            .copied()
            .ok_or_else(|| format!("測試資料沒有「{name}」"))
    }

    fn date(&self, (month, day): Day) -> Result<NaiveDate, String> {
        let date = |m, d| NaiveDate::from_ymd_opt(2026, m, d).ok_or("測試資料的日期無效");
        Ok(date(month, day)? + (self.today - date(12, 29)?))
    }

    fn time(&self, day: Day) -> Result<String, String> {
        Ok(format!("{}T02:30:00+00:00", self.date(day)?))
    }

    /// Moves the newest movements to `day`: they are always saved as of now.
    async fn date_movements(&mut self, day: Day) -> Result<(), String> {
        sqlx::query("UPDATE inventory_logs SET created_at = ? WHERE id > ?")
            .bind(self.time(day)?)
            .bind(self.last_log)
            .execute(self.pool)
            .await
            .map_err(db_error)?;
        self.last_log = sqlx::query_scalar("SELECT COALESCE(MAX(id), 0) FROM inventory_logs")
            .fetch_one(self.pool)
            .await
            .map_err(db_error)?;
        Ok(())
    }

    async fn date_batch(&self, day: Day, id: i64) -> Result<(), String> {
        sqlx::query("UPDATE production_batches SET ended_at = ? WHERE id = ?")
            .bind(self.time(day)?)
            .bind(id)
            .execute(self.pool)
            .await
            .map(|_| ())
            .map_err(db_error)
    }

    async fn add_items(&mut self) -> Result<(), String> {
        for (name, category, unit, display_unit, stock, limit) in [
            ("橄欖油", "油品", "g", Some("kg"), 5000.0, 1000.0),
            ("椰子油", "油品", "g", Some("kg"), 3000.0, 500.0),
            ("棕櫚油", "油品", "g", Some("kg"), 0.0, 1000.0),
            ("乳木果脂", "油品", "g", None, 0.0, 300.0),
            ("氫氧化鈉", "添加物", "g", None, 2000.0, 200.0),
            ("活性碳粉", "添加物", "g", None, 0.0, 20.0),
            ("燕麥粉", "添加物", "g", None, 0.0, 50.0),
            ("薰衣草精油", "精油 / 香精", "g", None, 200.0, 50.0),
            ("茶樹精油", "精油 / 香精", "g", None, 0.0, 30.0),
            ("玫瑰精油", "精油 / 香精", "g", None, 0.0, 10.0),
            ("包裝紙", "包裝材料", "張", None, 0.0, 30.0),
            ("貼紙", "包裝材料", "張", None, 0.0, 50.0),
            ("緞帶", "包裝材料", "捲", None, 0.0, 1.0),
            ("麻繩", "包裝材料", "條", None, 0.0, 20.0),
        ] {
            let req = CreateMaterialRequest {
                name: name.into(),
                category: category.into(),
                unit: unit.into(),
                display_unit: display_unit.map(Into::into),
                current_stock: stock,
                low_stock_alert: Some(limit),
                note: None,
            };
            let id = items::create_material(self.pool, &req).await?;
            self.ids.insert(name, id);
        }
        for (name, category, stock, limit, price) in [
            (LAVENDER, "沐浴", 50, 10, 150),
            (OLIVE, "沐浴", 30, 10, 150),
            (OAT, "沐浴", 45, 10, 150),
            (CHARCOAL, "沐浴", 25, 10, 150),
            ("玫瑰皂", "洗顏", 0, 5, 220),
        ] {
            let req = CreateProductRequest {
                name: name.into(),
                category: category.into(),
                unit: "個".into(),
                current_stock: stock,
                low_stock_alert: Some(limit),
                price: Some(price),
                note: None,
            };
            let id = items::create_product(self.pool, &req).await?;
            self.ids.insert(name, id);
        }
        self.date_movements((8, 1)).await
    }

    async fn add_contacts(&mut self) -> Result<(), String> {
        for (name, contact, note) in [
            (OIL_SHOP, Some("陳先生"), Some("滿 3000 元免運")),
            (HERB_SHOP, None, None),
            (PAPER_SHOP, None, Some("紙類一次買 100 張較便宜")),
        ] {
            let req = SaveSupplierRequest {
                name: name.into(),
                contact: contact.map(Into::into),
                phone: Some("02-0000-0001".into()),
                email: None,
                note: note.map(Into::into),
            };
            let id = suppliers::save(self.pool, None, &req).await?;
            self.ids.insert(name, id);
        }
        for (name, note) in [
            (WANG, Some("敏感肌，偏好無香")),
            (CHEN, None),
            (LIN, Some("喜歡薰衣草")),
            (CHANG, Some("已搬家")),
            (STORE, Some("每月底對帳")),
        ] {
            let req = SaveCustomerRequest {
                name: name.into(),
                phone: Some("0900-000-001".into()),
                email: None,
                note: note.map(Into::into),
            };
            let id = customers::save(self.pool, None, &req).await?;
            self.ids.insert(name, id);
        }
        Ok(())
    }

    fn ingredients(&self, stage: &str, amounts: Amounts<'_>) -> Result<Vec<Ingredient>, String> {
        amounts
            .iter()
            .map(|&(name, quantity)| {
                Ok(Ingredient {
                    material_id: self.id(name)?,
                    stage: stage.into(),
                    quantity,
                })
            })
            .collect()
    }

    fn packaging(&self, qty: i64) -> Result<Vec<Ingredient>, String> {
        self.ingredients("finish", &[("包裝紙", qty as f64), ("貼紙", qty as f64)])
    }

    /// Every recipe makes 12.
    async fn recipe(
        &self,
        id: Option<i64>,
        product: &str,
        name: &str,
        cure_days: i64,
        amounts: Amounts<'_>,
    ) -> Result<i64, String> {
        let mut items = self.ingredients("start", amounts)?;
        items.extend(self.packaging(12)?);
        let req = SaveRecipeRequest {
            product_id: self.id(product)?,
            name: name.into(),
            yield_qty: 12,
            cure_days,
            note: Some("範例資料，用量未經驗證，請勿照做".into()),
            items,
        };
        recipes::save(self.pool, id, &req).await
    }

    /// Without a day, the batch is only planned.
    async fn batch(
        &mut self,
        day: Option<Day>,
        recipe_id: i64,
        amounts: Amounts<'_>,
        qty: i64,
        note: Option<&str>,
    ) -> Result<i64, String> {
        let mut items = self.ingredients("start", amounts)?;
        for item in &mut items {
            item.quantity *= qty as f64 / 12.0;
        }
        items.extend(self.packaging(qty)?);
        let req = CreateBatchRequest {
            recipe_id,
            planned_qty: qty,
            items,
            note: note.map(Into::into),
            started_on: day.map(|d| self.date(d)).transpose()?,
        };
        let id = batches::create(self.pool, &req, self.today).await?;
        if let Some(day) = day {
            self.date_movements(day).await?;
        }
        Ok(id)
    }

    async fn finish(&mut self, day: Day, id: i64, qty: i64) -> Result<(), String> {
        batches::finish(self.pool, id, qty, &self.packaging(qty)?).await?;
        self.date_batch(day, id).await?;
        self.date_movements(day).await
    }

    /// An empty customer or channel is left out.
    async fn order(
        &mut self,
        day: Day,
        delivered: Option<Day>,
        customer: &str,
        channel: &str,
        lines: &[(&str, i64, i64)],
    ) -> Result<i64, String> {
        let items = lines
            .iter()
            .map(|&(name, quantity, unit_price)| {
                Ok(NewOrderItem {
                    product_id: self.id(name)?,
                    quantity,
                    unit_price,
                })
            })
            .collect::<Result<_, String>>()?;
        let req = SaveOrderRequest {
            customer_id: match customer {
                "" => None,
                name => Some(self.id(name)?),
            },
            order_date: self.date(day)?,
            channel: Some(channel.to_string()).filter(|c| !c.is_empty()),
            note: None,
            items,
        };
        let delivered_on = delivered.map(|d| self.date(d)).transpose()?;
        let id = orders::save(self.pool, None, &req, delivered_on, self.today).await?;
        self.date_movements(delivered.unwrap_or(day)).await?;
        Ok(id)
    }

    async fn pay(&self, day: Day, order_id: i64, amount: i64, method: &str) -> Result<(), String> {
        let req = NewPayment {
            order_id,
            paid_on: self.date(day)?,
            amount,
            method: Some(method.into()),
            note: None,
        };
        orders::add_payment(self.pool, &req, self.today).await
    }

    async fn buy(
        &mut self,
        day: Day,
        material: &str,
        amount: f64,
        cost: i64,
        supplier: &str,
        days_to_expiry: Option<i64>,
    ) -> Result<(), String> {
        let received_on = self.date(day)?;
        let req = CreateMovementRequest {
            item_type: "material".into(),
            item_id: self.id(material)?,
            action_type: "in".into(),
            change_amount: amount,
            reason: Some("purchase".into()),
            note: None,
            purchase: Some(Purchase {
                supplier_id: Some(self.id(supplier)?),
                total_cost: Some(cost),
                received_on,
                expires_on: days_to_expiry.map(|d| received_on + Duration::days(d)),
            }),
        };
        self.apply(day, &req).await
    }

    #[allow(clippy::too_many_arguments)] // one line per change is easier to read
    async fn change(
        &mut self,
        day: Day,
        item_type: &str,
        name: &str,
        action_type: &str,
        amount: f64,
        reason: &str,
        note: &str,
    ) -> Result<(), String> {
        let req = CreateMovementRequest {
            item_type: item_type.into(),
            item_id: self.id(name)?,
            action_type: action_type.into(),
            change_amount: amount,
            reason: Some(reason.into()),
            note: Some(note.into()),
            purchase: None,
        };
        self.apply(day, &req).await
    }

    async fn apply(&mut self, day: Day, req: &CreateMovementRequest) -> Result<(), String> {
        let mut tx = self.pool.begin().await.map_err(db_error)?;
        apply_movement(&mut tx, &req.as_movement()).await?;
        tx.commit().await.map_err(db_error)?;
        self.date_movements(day).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::testing::test_pool;

    #[tokio::test]
    async fn fills_every_page_on_any_day() {
        // A leap day and a new year must not break the dates.
        for (y, m, d) in [(2026, 12, 30), (2028, 2, 29), (2027, 1, 1)] {
            let today = NaiveDate::from_ymd_opt(y, m, d).unwrap();
            let (_dir, pool) = test_pool().await;
            fill(&pool, today).await.unwrap();

            // The stock of every item matches its history and its lots.
            let wrong: i64 = sqlx::query_scalar(
                "SELECT (SELECT COUNT(*) FROM materials m WHERE current_stock != COALESCE(
                            (SELECT new_stock FROM inventory_logs WHERE item_type = 'material'
                             AND item_id = m.id ORDER BY id DESC LIMIT 1), 0))
                      + (SELECT COUNT(*) FROM products p WHERE current_stock != COALESCE(
                            (SELECT new_stock FROM inventory_logs WHERE item_type = 'product'
                             AND item_id = p.id ORDER BY id DESC LIMIT 1), 0))
                      + (SELECT COUNT(*) FROM materials m WHERE current_stock <
                            (SELECT COALESCE(SUM(qty_remaining), 0) FROM material_lots
                             WHERE material_id = m.id))",
            )
            .fetch_one(&pool)
            .await
            .unwrap();
            assert_eq!(wrong, 0);

            let (newest, unordered): (String, i64) = sqlx::query_as(
                "SELECT MAX(created_at), (SELECT COUNT(*) FROM inventory_logs a
                    JOIN inventory_logs b ON b.id = a.id + 1 AND b.created_at < a.created_at)
                 FROM inventory_logs",
            )
            .fetch_one(&pool)
            .await
            .unwrap();
            assert!(newest < today.to_string());
            assert_eq!(unordered, 0);

            let batches = batches::list(&pool).await.unwrap();
            for status in ["planned", "curing", "finished", "failed", "cancelled"] {
                assert!(batches.iter().any(|b| b.status == status), "{status}");
            }
            let orders = orders::list(&pool).await.unwrap();
            for status in ["open", "delivered", "cancelled"] {
                assert!(orders.iter().any(|o| o.status == status), "{status}");
            }
        }
    }
}
