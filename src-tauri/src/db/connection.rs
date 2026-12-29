use std::path::{Path, PathBuf};

use sqlx::{
    sqlite::{SqliteConnectOptions, SqlitePoolOptions},
    SqlitePool,
};
use tauri::Manager;

pub fn database_path(app: &tauri::AppHandle) -> anyhow::Result<PathBuf> {
    Ok(app.path().app_data_dir()?.join("soap.db"))
}

pub async fn connect(app: &tauri::AppHandle) -> anyhow::Result<SqlitePool> {
    let path = database_path(app)?;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    println!("Database path: {}", path.display());
    Ok(create(&path).await?)
}

/// Opens the database, creating it if needed.
pub async fn create(path: &Path) -> sqlx::Result<SqlitePool> {
    open_with(path, true).await
}

/// Opens an existing database.
pub async fn open(path: &Path) -> sqlx::Result<SqlitePool> {
    open_with(path, false).await
}

async fn open_with(path: &Path, create: bool) -> sqlx::Result<SqlitePool> {
    // Pass the path directly: in a URL, characters like % and ? are special.
    let options = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(create);
    SqlitePoolOptions::new()
        .max_connections(5)
        .connect_with(options)
        .await
}
