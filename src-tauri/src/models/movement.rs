use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct Movement {
    pub id: i64,
    pub item_id: i64,
    pub item_name: String,
    pub item_type: String,
    pub item_unit: String,
    pub change_amount: f64,
    pub old_stock: f64,
    pub new_stock: f64,
    pub action_type: String,
    pub reason: Option<String>,
    pub batch_no: Option<String>,
    pub order_id: Option<i64>,
    pub reverses_log_id: Option<i64>,
    pub can_undo: bool, // computed
    pub note: Option<String>,
    pub created_at: String,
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
            ..Default::default()
        }
    }
}
