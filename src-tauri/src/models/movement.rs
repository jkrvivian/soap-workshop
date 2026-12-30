use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct Movement {
    pub id: i64,
    pub item_id: i64,
    pub item_name: String,
    pub item_type: String,
    pub item_unit: String,
    pub item_display_unit: Option<String>,
    pub change_amount: f64,
    pub old_stock: f64,
    pub new_stock: f64,
    pub action_type: String,
    pub reason: Option<String>,
    pub batch_no: Option<String>,
    pub order_id: Option<i64>,
    pub reverses_log_id: Option<i64>,
    pub supplier_id: Option<i64>,
    pub supplier_name: Option<String>,
    pub total_cost: Option<i64>,
    /// The day given for a purchase, a delivery or the start of a batch. It can
    /// be earlier than `created_at`, when the movement was typed in.
    pub happened_on: Option<String>,
    pub is_undone: bool, // computed
    pub can_undo: bool,  // computed
    pub note: Option<String>,
    pub created_at: String,
}

/// Details of a material purchase. Each one becomes a lot.
#[derive(Debug, Clone, Deserialize)]
pub struct Purchase {
    pub supplier_id: Option<i64>,
    pub total_cost: Option<i64>,
    pub received_on: NaiveDate,
    pub expires_on: Option<NaiveDate>,
}

/// A movement typed in by hand.
#[derive(Debug, Deserialize)]
pub struct CreateMovementRequest {
    pub item_type: String,
    pub item_id: i64,
    pub action_type: String,
    pub change_amount: f64,
    pub reason: Option<String>,
    pub note: Option<String>,
    pub purchase: Option<Purchase>,
}

/// Any stock change, with what caused it.
#[derive(Debug, Default, Clone)]
pub struct NewMovement<'a> {
    pub item_type: &'a str,
    pub item_id: i64,
    pub action_type: &'a str,
    pub amount: f64,
    pub reason: Option<&'a str>,
    pub note: Option<&'a str>,
    pub batch_id: Option<i64>,
    pub order_id: Option<i64>,
    pub reverses_log_id: Option<i64>,
    pub purchase: Option<&'a Purchase>,
    /// Takes from this lot instead of the oldest stock.
    pub lot_id: Option<i64>,
}

impl CreateMovementRequest {
    pub fn as_movement(&self) -> NewMovement<'_> {
        NewMovement {
            item_type: &self.item_type,
            item_id: self.item_id,
            action_type: &self.action_type,
            amount: self.change_amount,
            reason: self.reason.as_deref(),
            note: self.note.as_deref(),
            purchase: self.purchase.as_ref(),
            ..Default::default()
        }
    }
}
