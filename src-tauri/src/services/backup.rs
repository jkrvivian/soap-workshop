//! Backing up and restoring the database file.

use std::path::{Path, PathBuf};

use chrono::{Local, NaiveDate};
use sqlx::SqlitePool;

use crate::db::{connection, migrate};
use crate::services::test_data;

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

/// Makes a new database at `staged`: empty, or with test data that ends today.
pub async fn stage_new(staged: &Path, test_data_for: Option<NaiveDate>) -> Result<(), String> {
    discard_staged(staged)?;
    let pool = connection::create(staged)
        .await
        .map_err(|e| e.to_string())?;
    let result = async {
        migrate::migrate(&pool).await?;
        match test_data_for {
            Some(today) => test_data::fill(&pool, today).await,
            None => Ok(()),
        }
    }
    .await;
    pool.close().await;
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

/// Replaces a database that can't be opened. The damaged file is moved to
/// `folder`. If anything fails, the original file stays in place.
pub async fn recover(source: &Path, live: &Path, folder: &Path) -> Result<(), String> {
    let staged = with_suffix(live, ".restore");
    stage_restore(source, &staged).await?;

    let damaged = set_aside(live, folder)?;
    std::fs::rename(&staged, live).map_err(|e| {
        let _ = move_database(&damaged, live);
        format!("無法取代資料庫：{e}")
    })
}

/// Moves a damaged database into `folder` and returns its new path. The next
/// launch then creates an empty database.
pub fn set_aside(live: &Path, folder: &Path) -> Result<PathBuf, String> {
    std::fs::create_dir_all(folder).map_err(|e| e.to_string())?;
    let damaged = folder.join(format!(
        "damaged_{}.db",
        Local::now().format("%Y%m%d_%H%M%S")
    ));
    move_database(live, &damaged)?;
    Ok(damaged)
}

/// Moves a database with its journal. SQLite would apply a journal left behind
/// to whichever file takes the old name, and damage it.
fn move_database(from: &Path, to: &Path) -> Result<(), String> {
    for suffix in ["-journal", ""] {
        match std::fs::rename(with_suffix(from, suffix), with_suffix(to, suffix)) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
            _ => {}
        }
    }
    Ok(())
}

const AUTO_BACKUPS_KEPT: usize = 14;
const AUTO_BACKUP_NAME: &str = "soap-auto_%Y%m%d.db";

/// Automatic backups in a folder, oldest first. Other files are ignored.
pub fn auto_backups(folder: &Path) -> Result<Vec<(NaiveDate, PathBuf)>, String> {
    let mut found = Vec::new();
    for entry in std::fs::read_dir(folder).map_err(|e| e.to_string())? {
        let path = entry.map_err(|e| e.to_string())?.path();
        let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
        if let Ok(date) = NaiveDate::parse_from_str(name, AUTO_BACKUP_NAME) {
            found.push((date, path));
        }
    }
    found.sort();
    Ok(found)
}

fn remove_old_backups(folder: &Path) -> Result<(), String> {
    let backups = auto_backups(folder)?;
    let excess = backups.len().saturating_sub(AUTO_BACKUPS_KEPT);
    for (_, path) in &backups[..excess] {
        remove_if_exists(path)?;
    }
    Ok(())
}

/// Makes today's backup unless it already exists, and returns its path.
pub async fn auto_backup(
    pool: &SqlitePool,
    folder: &Path,
    today: NaiveDate,
) -> Result<PathBuf, String> {
    let dest = folder.join(today.format(AUTO_BACKUP_NAME).to_string());
    if !dest.exists() {
        backup_to(pool, &dest).await?;
        remove_old_backups(folder)?;
    }
    Ok(dest)
}

/// Copies a finished backup to the second folder. The folder is never created:
/// if it is missing, the drive is probably unplugged.
pub fn mirror(backup: &Path, second: &Path) -> Result<(), String> {
    if !second.is_dir() {
        return Err(format!("找不到備份資料夾：{}", second.display()));
    }
    let dest = second.join(backup.file_name().ok_or("備份檔名稱無效")?);
    if !dest.exists() {
        let partial = with_suffix(&dest, ".partial");
        std::fs::copy(backup, &partial)
            .and_then(|_| std::fs::rename(&partial, &dest))
            .map_err(|e| {
                let _ = std::fs::remove_file(&partial);
                format!("無法寫入備份資料夾：{e}")
            })?;
        remove_old_backups(second)?;
    }
    Ok(())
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
            price: None,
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
    async fn new_data_replaces_the_old_and_keeps_a_copy() {
        for (test_data_for, products) in [(None, 0), (NaiveDate::from_ymd_opt(2026, 6, 1), 5)] {
            let (dir, pool) = test_pool().await;
            add_product(&pool, "真的產品").await;
            let live = dir.path().join("test.db");
            let staged = dir.path().join("staged.db");
            let safety = dir.path().join("safety.db");
            std::fs::write(&staged, "left over").unwrap();

            stage_new(&staged, test_data_for).await.unwrap();
            swap_in(&pool, &staged, &live, &safety).await.unwrap();

            let new = connection::open(&live).await.unwrap();
            assert_eq!(items::list_products(&new).await.unwrap().len(), products);
            new.close().await;
            let old = connection::open(&safety).await.unwrap();
            assert_eq!(
                items::list_products(&old).await.unwrap()[0].name,
                "真的產品"
            );
            old.close().await;
        }
    }

    #[tokio::test]
    async fn keeps_the_newest_automatic_backups_and_other_files() {
        let (dir, pool) = test_pool().await;
        let folder = dir.path().join("backups");
        std::fs::create_dir(&folder).unwrap();
        std::fs::write(folder.join("soap-backup_mine.db"), "mine").unwrap();

        let first = NaiveDate::from_ymd_opt(2026, 1, 1).unwrap();
        for day in first.iter_days().take(16) {
            auto_backup(&pool, &folder, day).await.unwrap();
        }
        let kept = auto_backups(&folder).unwrap();
        assert_eq!(kept.len(), 14);
        assert_eq!(kept[0].0, NaiveDate::from_ymd_opt(2026, 1, 3).unwrap());
        assert!(folder.join("soap-backup_mine.db").exists());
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
