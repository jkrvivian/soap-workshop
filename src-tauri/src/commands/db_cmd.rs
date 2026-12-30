use std::path::Path;

use chrono::Local;
use sqlx::SqlitePool;
use tauri::State;
use tauri_plugin_dialog::{DialogExt, FilePath, MessageDialogButtons, MessageDialogKind};

use crate::db::connection;
use crate::services::backup;
use crate::services::excel::{self, local_time};
use crate::startup::{backup_folder, restart, restart_notice};

/// Returns `None` if the user cancels.
#[tauri::command]
pub async fn export_database(
    app: tauri::AppHandle,
    pool: State<'_, SqlitePool>,
) -> Result<Option<String>, String> {
    let backup_path = app
        .dialog()
        .file()
        .add_filter("Database", &["db"])
        .set_file_name(format!(
            "soap-backup_{}.db",
            Local::now().format("%Y%m%d_%H%M%S")
        ))
        .blocking_save_file();

    let Some(FilePath::Path(backup_path)) = backup_path else {
        return Ok(None);
    };

    backup::backup_to(&pool, &backup_path).await?;

    app.dialog()
        .message(format!("{} 資料庫匯出成功!", backup_path.display()))
        .title("匯出成功")
        .blocking_show();

    Ok(Some(backup_path.display().to_string()))
}

/// Checks the chosen file, asks for confirmation, keeps a copy of the current
/// data, then swaps the files and restarts. Returns early if the user cancels.
#[tauri::command]
pub async fn import_database(
    app: tauri::AppHandle,
    pool: State<'_, SqlitePool>,
) -> Result<(), String> {
    let import_path = app
        .dialog()
        .file()
        .add_filter("Database", &["db"])
        .blocking_pick_file();

    let Some(FilePath::Path(import_path)) = import_path else {
        return Ok(());
    };

    let live = connection::database_path(&app).map_err(|e| e.to_string())?;
    let staged = live.with_file_name("soap.db.restore");
    let info = backup::stage_restore(&import_path, &staged).await?;

    let last_movement = info
        .last_movement
        .as_deref()
        .and_then(local_time)
        .map_or("無".to_string(), |t| {
            t.format("%Y-%m-%d %H:%M").to_string()
        });
    let confirmed = app
        .dialog()
        .message(format!(
            "備份檔內容：原料 {} 種、產品 {} 種\n最後異動：{}\n\n\
             匯入後會取代目前的所有資料（目前資料會先自動備份），程式將重新啟動。確定要匯入嗎？",
            info.materials, info.products, last_movement
        ))
        .title("確認匯入")
        .buttons(MessageDialogButtons::OkCancel)
        .blocking_show();
    if !confirmed {
        return backup::discard_staged(&staged);
    }

    replace_and_restart(&app, &pool, &staged, &live, "匯入").await
}

/// For the developer mode: replaces all data with an empty database, or with
/// test data. Keeps a copy first, like an import.
#[tauri::command]
pub async fn reset_database(
    app: tauri::AppHandle,
    pool: State<'_, SqlitePool>,
    with_test_data: bool,
) -> Result<(), String> {
    let (action, result) = if with_test_data {
        ("建立測試資料", "換成測試資料")
    } else {
        ("清空資料庫", "清空")
    };
    let confirmed = app
        .dialog()
        .message(format!(
            "目前的所有資料都會{result}（會先自動備份），程式將重新啟動。\n\
             第二備份資料夾的設定也會清除，需要時請重新選擇。\n\n確定要{action}嗎？"
        ))
        .title(format!("確認{action}"))
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancel)
        .blocking_show();
    if !confirmed {
        return Ok(());
    }

    let live = connection::database_path(&app).map_err(|e| e.to_string())?;
    let staged = live.with_file_name("soap.db.restore");
    let today = Local::now().date_naive();
    backup::stage_new(&staged, with_test_data.then_some(today)).await?;
    replace_and_restart(&app, &pool, &staged, &live, action).await
}

/// Keeps a copy of the current data, puts the staged file in its place and
/// restarts.
async fn replace_and_restart(
    app: &tauri::AppHandle,
    pool: &SqlitePool,
    staged: &Path,
    live: &Path,
    action: &str,
) -> Result<(), String> {
    let backups = backup_folder(live);
    std::fs::create_dir_all(&backups).map_err(|e| e.to_string())?;
    let safety_copy = backups.join(format!(
        "before-restore_{}.db",
        Local::now().format("%Y%m%d_%H%M%S")
    ));

    let (title, message) = match backup::swap_in(pool, staged, live, &safety_copy).await {
        Ok(()) => (
            format!("{action}成功"),
            format!("先前的資料已備份至：\n{}", safety_copy.display()),
        ),
        Err(e) => (
            format!("{action}失敗"),
            format!("{e}\n目前的資料沒有變更。"),
        ),
    };
    app.dialog()
        .message(format!("{message}\n\n{}", restart_notice()))
        .title(title)
        .blocking_show();

    restart(app);
    Ok(())
}

#[tauri::command]
pub async fn export_database_excel(
    app: tauri::AppHandle,
    pool: State<'_, SqlitePool>,
) -> Result<Option<String>, String> {
    let export_file = app
        .dialog()
        .file()
        .add_filter("Excel", &["xlsx"])
        .set_file_name(format!(
            "soap-export_{}.xlsx",
            Local::now().format("%Y%m%d_%H%M%S")
        ))
        .blocking_save_file();

    let export_path = match export_file {
        Some(FilePath::Path(p)) => p.display().to_string(),
        _ => return Ok(None),
    };

    let mut workbook = excel::export(&pool).await?;
    workbook
        .save(&export_path)
        .map_err(|e| format!("Failed to close Excel file: {}", e))?;

    app.dialog()
        .message(format!("資料庫已成功匯出至 Excel 檔案！\n{}", export_path))
        .title("匯出成功")
        .blocking_show();

    Ok(Some(export_path))
}
