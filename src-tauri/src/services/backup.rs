//! Backing up and restoring the database file.

use std::path::{Path, PathBuf};

use sqlx::SqlitePool;

use crate::db::{connection, migrate};

#[derive(Debug, PartialEq)]
pub struct BackupInfo {
    pub materials: i64,
    pub products: i64,
    pub last_movement: Option<String>,
}

fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(suffix);
    PathBuf::from(name)
}

fn remove_if_exists(path: &Path) -> Result<(), String> {
    match std::fs::remove_file(path) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

/// Writes a clean copy to `dest`. An existing file is replaced only after the
/// new copy is complete.
pub async fn backup_to(pool: &SqlitePool, dest: &Path) -> Result<(), String> {
    let partial = with_suffix(dest, ".partial");
    remove_if_exists(&partial)?;
    let path = partial.to_str().ok_or("檔案路徑含有無法辨識的字元")?;

    sqlx::query("VACUUM INTO ?")
        .bind(path)
        .execute(pool)
        .await
        .map_err(|e| e.to_string())?;
    std::fs::rename(&partial, dest).map_err(|e| {
        let _ = std::fs::remove_file(&partial);
        e.to_string()
    })
}

/// Copies `source` to `staged`, checks that it is a usable database from this
/// app and upgrades the copy. The source and the live database are untouched.
pub async fn stage_restore(source: &Path, staged: &Path) -> Result<BackupInfo, String> {
    discard_staged(staged)?;
    std::fs::copy(source, staged).map_err(|e| format!("無法讀取備份檔：{e}"))?;

    let result = check_staged(staged).await;
    if result.is_err() {
        let _ = discard_staged(staged);
    }
    result
}

pub fn discard_staged(staged: &Path) -> Result<(), String> {
    remove_if_exists(staged)?;
    remove_if_exists(&with_suffix(staged, "-journal"))
}

async fn check_staged(staged: &Path) -> Result<BackupInfo, String> {
    let pool = connection::open(staged)
        .await
        .map_err(|_| "這不是有效的資料庫檔案".to_string())?;
    let result = check_and_upgrade(&pool).await;
    pool.close().await;
    result
}

async fn check_and_upgrade(pool: &SqlitePool) -> Result<BackupInfo, String> {
    let integrity: String = sqlx::query_scalar("PRAGMA integrity_check")
        .fetch_one(pool)
        .await
        .map_err(|_| "這不是有效的資料庫檔案".to_string())?;
    if integrity != "ok" {
        return Err("備份檔已損壞".to_string());
    }

    let version: Option<i64> = sqlx::query_scalar(
        "SELECT MAX(version) FROM _migrations
         WHERE EXISTS (SELECT 1 FROM _migrations WHERE name = '001_initial_schema')",
    )
    .fetch_one(pool)
    .await
    .map_err(|_| "這不是本程式的備份檔".to_string())?;
    match version {
        None => return Err("這不是本程式的備份檔".to_string()),
        Some(v) if v > migrate::LATEST_VERSION => {
            return Err("備份檔來自較新的版本，請先更新程式".to_string())
        }
        _ => {}
    }

    migrate::migrate(pool).await?;

    let (materials, products, last_movement) = sqlx::query_as(
        "SELECT (SELECT COUNT(*) FROM materials WHERE deleted_at IS NULL),
                (SELECT COUNT(*) FROM products WHERE deleted_at IS NULL),
                (SELECT MAX(created_at) FROM inventory_logs)",
    )
    .fetch_one(pool)
    .await
    .map_err(|e| e.to_string())?;
    Ok(BackupInfo {
        materials,
        products,
        last_movement,
    })
}

/// Saves the live database to `safety_copy`, then puts the staged file in its
/// place. Closes the pool, so the app must restart afterwards even on error.
pub async fn swap_in(
    pool: &SqlitePool,
    staged: &Path,
    live: &Path,
    safety_copy: &Path,
) -> Result<(), String> {
    backup_to(pool, safety_copy).await?;
    pool.close().await;
    std::fs::rename(staged, live).map_err(|e| format!("無法取代資料庫：{e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::testing::test_pool;
    use crate::models::product::CreateProductRequest;
    use crate::services::items;

    async fn add_product(pool: &SqlitePool, name: &str) {
        let req = CreateProductRequest {
            name: name.into(),
            category: "沐浴".into(),
            unit: "個".into(),
            current_stock: 5,
            low_stock_alert: None,
            note: None,
        };
        items::create_product(pool, &req).await.unwrap();
    }

    #[tokio::test]
    async fn round_trip_overwrites_and_handles_awkward_paths() {
        let (dir, pool) = test_pool().await;
        let folder = dir.path().join("Winnie's 備份 #1%20");
        std::fs::create_dir(&folder).unwrap();
        let backup = folder.join("備份.db");

        add_product(&pool, "舊").await;
        backup_to(&pool, &backup).await.unwrap();
        backup_to(&pool, &backup).await.unwrap(); // replaces the existing file
        add_product(&pool, "新").await;

        let staged = folder.join("staged.db");
        let info = stage_restore(&backup, &staged).await.unwrap();
        assert_eq!((info.materials, info.products), (0, 1));
        assert!(info.last_movement.is_some());

        let live = dir.path().join("test.db");
        let safety = folder.join("safety.db");
        swap_in(&pool, &staged, &live, &safety).await.unwrap();

        let restored = connection::open(&live).await.unwrap();
        assert_eq!(items::list_products(&restored).await.unwrap().len(), 1);
        restored.close().await;
        let previous = connection::open(&safety).await.unwrap();
        assert_eq!(items::list_products(&previous).await.unwrap().len(), 2);
        previous.close().await;
    }

    #[tokio::test]
    async fn rejects_files_that_would_break_the_app() {
        let (dir, pool) = test_pool().await;
        let staged = dir.path().join("staged.db");

        let garbage = dir.path().join("garbage.db");
        std::fs::write(&garbage, "not a database, just some text".repeat(100)).unwrap();
        assert!(stage_restore(&garbage, &staged).await.is_err());

        let empty = dir.path().join("empty.db");
        std::fs::write(&empty, "").unwrap();
        assert!(stage_restore(&empty, &staged).await.is_err());

        let newer = dir.path().join("newer.db");
        sqlx::query("INSERT INTO _migrations VALUES (9999, 'future', 'now')")
            .execute(&pool)
            .await
            .unwrap();
        backup_to(&pool, &newer).await.unwrap();
        assert!(stage_restore(&newer, &staged)
            .await
            .unwrap_err()
            .contains("較新的版本"));

        assert!(!staged.exists());
    }
}
