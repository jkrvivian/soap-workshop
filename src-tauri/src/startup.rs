//! Opening the database at launch, and recovering when that fails.

use std::path::{Path, PathBuf};

use chrono::{Local, NaiveDate};
use sqlx::SqlitePool;

use crate::db::{connection, migrate};
use crate::services::{backup, settings};

/// Why the database could not be opened.
#[derive(Debug, PartialEq)]
pub enum OpenError {
    /// The data is fine, but this version of the app is too old for it.
    NewerVersion,
    /// The file is damaged or can't be read.
    Unusable(String),
}

impl From<String> for OpenError {
    fn from(message: String) -> Self {
        OpenError::Unusable(message)
    }
}

/// Restarts the app after its database was replaced. Under `tauri dev` it only
/// closes: that command stops the page server when the app ends, so a new
/// window would stay blank.
pub fn restart(app: &tauri::AppHandle) {
    if tauri::is_dev() {
        log::info!("Closing: run `npm run dev` again");
        app.exit(0);
    } else {
        app.restart();
    }
}

/// What `restart` will do, for the message shown before it.
pub fn restart_notice() -> &'static str {
    if tauri::is_dev() {
        "按下 OK 後程式會關閉，請再執行一次 npm run dev。"
    } else {
        "按下 OK 後程式將重新啟動。"
    }
}

pub fn backup_folder(live: &Path) -> PathBuf {
    live.with_file_name("backups")
}

/// Opens the database, backs it up and upgrades it. Also returns a warning if
/// a backup failed: that must not stop the user from working.
pub async fn open_database(
    live: &Path,
    today: NaiveDate,
) -> Result<(SqlitePool, Option<String>), OpenError> {
    if let Some(dir) = live.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let pool = connection::create(live).await.map_err(|e| e.to_string())?;
    match prepare(&pool, live, today).await {
        Ok(warning) => Ok((pool, warning)),
        Err(e) => {
            // Windows can't replace a file that is still open.
            pool.close().await;
            Err(e)
        }
    }
}

async fn prepare(
    pool: &SqlitePool,
    live: &Path,
    today: NaiveDate,
) -> Result<Option<String>, OpenError> {
    let mut warning = None;
    if let Some(version) = migrate::applied_version(pool).await? {
        if version > migrate::LATEST_VERSION {
            return Err(OpenError::NewerVersion);
        }
        if let Err(e) = back_up(pool, live, version, today).await {
            log::error!("Backup failed: {e}");
            warning = Some(e);
        }
    }
    migrate::migrate(pool).await?;
    Ok(warning)
}

async fn back_up(
    pool: &SqlitePool,
    live: &Path,
    version: i64,
    today: NaiveDate,
) -> Result<(), String> {
    let folder = backup_folder(live);
    std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    if version < migrate::LATEST_VERSION {
        let name = format!(
            "before-upgrade_v{version}_{}.db",
            Local::now().format("%Y%m%d_%H%M%S")
        );
        backup::backup_to(pool, &folder.join(name)).await?;
    }
    let copy = backup::auto_backup(pool, &folder, today).await?;
    if let Some(second) = settings::get(pool, settings::BACKUP_FOLDER).await? {
        backup::mirror(&copy, Path::new(&second))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::testing::test_pool;

    fn day(d: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(2026, 1, d).unwrap()
    }

    fn files(folder: &Path) -> Vec<String> {
        let mut names: Vec<_> = std::fs::read_dir(folder)
            .unwrap()
            .map(|f| f.unwrap().file_name().into_string().unwrap())
            .collect();
        names.sort();
        names
    }

    #[tokio::test]
    async fn backs_up_once_a_day_and_copies_to_the_second_folder() {
        let dir = tempfile::tempdir().unwrap();
        let live = dir.path().join("資料").join("soap.db");
        let second = dir.path().join("usb");
        std::fs::create_dir(&second).unwrap();

        // A new database has nothing to back up.
        let (pool, warning) = open_database(&live, day(1)).await.unwrap();
        assert_eq!(warning, None);
        assert!(!backup_folder(&live).exists());
        settings::set(&pool, settings::BACKUP_FOLDER, second.to_str())
            .await
            .unwrap();
        pool.close().await;

        for d in [2, 2, 3] {
            let (pool, warning) = open_database(&live, day(d)).await.unwrap();
            assert_eq!(warning, None);
            pool.close().await;
        }
        let expected = ["soap-auto_20260102.db", "soap-auto_20260103.db"];
        assert_eq!(files(&backup_folder(&live)), expected);
        assert_eq!(files(&second), expected);

        // An unplugged drive gives a warning, but the app still opens.
        std::fs::remove_dir_all(&second).unwrap();
        let (pool, warning) = open_database(&live, day(4)).await.unwrap();
        assert!(warning.is_some());
        pool.close().await;
    }

    #[tokio::test]
    async fn backs_up_before_an_upgrade() {
        let dir = tempfile::tempdir().unwrap();
        let live = dir.path().join("test.db");
        let pool = connection::create(&live).await.unwrap();
        sqlx::raw_sql(include_str!("db/migrations/001_initial_schema.sql"))
            .execute(&pool)
            .await
            .unwrap();
        sqlx::raw_sql(
            "CREATE TABLE _migrations (version INTEGER PRIMARY KEY, name TEXT, applied_at TEXT);
             INSERT INTO _migrations VALUES (1, '001_initial_schema', 'now');
             INSERT INTO materials (name, category, unit, current_stock, low_stock_alert, created_at)
             VALUES ('橄欖油', '油品', 'kg', 2.5, 1, 'now'),
                    ('精油', '精油 / 香精', 'ml', 7, 1, 'now');",
        )
        .execute(&pool)
        .await
        .unwrap();
        pool.close().await;

        let (pool, _) = open_database(&live, day(1)).await.unwrap();
        assert_eq!(
            migrate::applied_version(&pool).await,
            Ok(Some(migrate::LATEST_VERSION))
        );
        let materials = crate::services::items::list_materials(&pool).await.unwrap();
        let stock: Vec<_> = materials
            .iter()
            .map(|m| (m.unit.as_str(), m.current_stock))
            .collect();
        assert_eq!(stock, [("g", 2500.0), ("mL", 7.0)]);
        pool.close().await;
        assert!(files(&backup_folder(&live))[0].starts_with("before-upgrade_v1_"));
    }

    #[tokio::test]
    async fn data_from_a_newer_version_is_not_treated_as_damaged() {
        let (dir, pool) = test_pool().await;
        sqlx::raw_sql("INSERT INTO _migrations VALUES (9999, 'future', 'now')")
            .execute(&pool)
            .await
            .unwrap();
        pool.close().await;
        let result = open_database(&dir.path().join("test.db"), day(1)).await;
        assert_eq!(result.unwrap_err(), OpenError::NewerVersion);
    }

    #[tokio::test]
    async fn without_a_backup_the_user_can_start_fresh() {
        let dir = tempfile::tempdir().unwrap();
        let live = dir.path().join("soap.db");
        std::fs::write(&live, "damaged ".repeat(1000)).unwrap();
        let result = open_database(&live, day(1)).await;
        assert!(matches!(result, Err(OpenError::Unusable(_))));

        backup::set_aside(&live, &backup_folder(&live)).unwrap();
        let (pool, _) = open_database(&live, day(1)).await.unwrap();
        pool.close().await;
        assert!(files(&backup_folder(&live))[0].starts_with("damaged_"));
    }

    #[tokio::test]
    async fn a_damaged_database_can_be_recovered() {
        let (dir, pool) = test_pool().await;
        let good = dir.path().join("good.db");
        backup::backup_to(&pool, &good).await.unwrap();
        pool.close().await;

        let live = dir.path().join("test.db");
        std::fs::write(&live, "damaged ".repeat(1000)).unwrap();
        // A leftover journal must not be applied to the restored file.
        let journal = dir.path().join("test.db-journal");
        std::fs::write(&journal, "old journal").unwrap();
        assert!(open_database(&live, day(1)).await.is_err());

        // A bad choice leaves everything as it was.
        assert!(backup::recover(&live, &live, &backup_folder(&live))
            .await
            .is_err());
        assert!(live.exists());

        backup::recover(&good, &live, &backup_folder(&live))
            .await
            .unwrap();
        assert!(!journal.exists());
        let (pool, _) = open_database(&live, day(1)).await.unwrap();
        pool.close().await;
        assert!(files(&backup_folder(&live))
            .iter()
            .any(|f| f.starts_with("damaged_")));
    }
}
