use std::path::{Path, PathBuf};
use std::sync::Mutex;

use chrono::Local;
use serde::Serialize;
use sqlx::SqlitePool;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::{DialogExt, FilePath};
use tauri_plugin_opener::OpenerExt;

use crate::db::connection::database_path;
use crate::services::{backup, settings};
use crate::startup::backup_folder;

/// Why the last automatic backup failed, if it did.
pub struct BackupWarning(pub Mutex<Option<String>>);

#[derive(Serialize)]
pub struct BackupStatus {
    last_backup: Option<String>, // YYYY-MM-DD
    second_folder: Option<String>,
    warning: Option<String>,
}

fn local_folder(app: &AppHandle) -> Result<PathBuf, String> {
    let folder = backup_folder(&database_path(app).map_err(|e| e.to_string())?);
    std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    Ok(folder)
}

#[tauri::command]
pub async fn get_backup_status(
    app: AppHandle,
    pool: State<'_, SqlitePool>,
    warning: State<'_, BackupWarning>,
) -> Result<BackupStatus, String> {
    let last_backup = backup::auto_backups(&local_folder(&app)?)?
        .last()
        .map(|(date, _)| date.to_string());
    Ok(BackupStatus {
        last_backup,
        second_folder: settings::get(&pool, settings::BACKUP_FOLDER).await?,
        warning: warning.0.lock().unwrap().clone(),
    })
}

/// Lets the user pick the second folder. It is saved only after a backup has
/// been copied there successfully.
#[tauri::command]
pub async fn choose_backup_folder(
    app: AppHandle,
    pool: State<'_, SqlitePool>,
    warning: State<'_, BackupWarning>,
) -> Result<(), String> {
    let Some(FilePath::Path(second)) = app.dialog().file().blocking_pick_folder() else {
        return Ok(());
    };
    let path = second.to_str().ok_or("資料夾路徑含有無法辨識的字元")?;

    let copy = backup::auto_backup(&pool, &local_folder(&app)?, Local::now().date_naive()).await?;
    backup::mirror(&copy, Path::new(path))?;
    settings::set(&pool, settings::BACKUP_FOLDER, Some(path)).await?;
    *warning.0.lock().unwrap() = None;
    Ok(())
}

#[tauri::command]
pub async fn clear_backup_folder(pool: State<'_, SqlitePool>) -> Result<(), String> {
    settings::set(&pool, settings::BACKUP_FOLDER, None).await
}

#[tauri::command]
pub async fn open_backup_folder(app: AppHandle) -> Result<(), String> {
    open_folder(&app, &local_folder(&app)?)
}

#[tauri::command]
pub async fn open_log_folder(app: AppHandle) -> Result<(), String> {
    let folder = app.path().app_log_dir().map_err(|e| e.to_string())?;
    open_folder(&app, &folder)
}

fn open_folder(app: &AppHandle, folder: &Path) -> Result<(), String> {
    app.opener()
        .open_path(folder.to_string_lossy(), None::<&str>)
        .map_err(|e| e.to_string())
}
