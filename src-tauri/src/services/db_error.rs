//! Database errors in words the user can act on.

/// SQLite reports extended codes; the low byte is the general one.
/// See https://www.sqlite.org/rescode.html
fn primary_code(error: &sqlx::Error) -> Option<i32> {
    let code: i32 = error.as_database_error()?.code()?.parse().ok()?;
    Some(code & 0xff)
}

/// Logs the original error and returns a message for the user.
/// Use it as `.map_err(db_error)`.
pub fn db_error(error: sqlx::Error) -> String {
    log::error!("Database error: {error}");
    if matches!(error, sqlx::Error::PoolTimedOut) {
        return BUSY.to_string();
    }
    match primary_code(&error) {
        Some(5 | 6) => BUSY, // BUSY, LOCKED
        Some(8) => "資料庫是唯讀的，無法儲存。請確認檔案與資料夾的寫入權限",
        Some(13) => "磁碟空間不足，無法儲存。請清出空間後再試",
        // IOERR, CORRUPT, CANTOPEN, NOTADB
        Some(10 | 11 | 14 | 26) => {
            "無法讀寫資料庫檔案，檔案可能已損壞。請重新啟動程式，若仍無法使用請從備份還原"
        }
        Some(19) => "資料與現有紀錄衝突或不完整，沒有儲存。請重新整理後再試", // CONSTRAINT
        _ => "資料庫發生錯誤。詳細內容在記錄檔中，可從「設定」開啟記錄檔資料夾",
    }
    .to_string()
}

const BUSY: &str = "資料庫正在使用中，請稍後再試";

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::connection;
    use crate::db::testing::test_pool;

    #[tokio::test]
    async fn describes_real_errors_without_sqlite_messages() {
        let (dir, pool) = test_pool().await;
        let fail = async |sql: &'static str| {
            db_error(sqlx::raw_sql(sql).execute(&pool).await.unwrap_err())
        };

        // Extended codes: NOT NULL, foreign key and primary key
        for sql in [
            "INSERT INTO suppliers (name) VALUES (NULL)",
            "INSERT INTO lot_usage (log_id, lot_id, quantity) VALUES (999, 999, 1)",
            "INSERT INTO _migrations VALUES (1, 'again', 'now')",
        ] {
            assert!(fail(sql).await.contains("沒有儲存"), "{sql}");
        }
        assert!(fail("SELECT * FROM missing").await.contains("記錄檔"));
        assert!(fail("PRAGMA query_only = 1; DELETE FROM suppliers")
            .await
            .contains("唯讀"));

        let garbage = dir.path().join("garbage.db");
        std::fs::write(&garbage, "not a database ".repeat(100)).unwrap();
        let damaged = connection::open(&garbage).await.unwrap();
        let error = sqlx::raw_sql("SELECT * FROM sqlite_master")
            .execute(&damaged)
            .await
            .unwrap_err();
        assert!(db_error(error).contains("損壞"));

        assert_eq!(db_error(sqlx::Error::PoolTimedOut), BUSY);
    }
}
