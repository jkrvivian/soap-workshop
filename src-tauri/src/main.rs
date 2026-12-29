// Hide the console window that Windows would open next to a release build.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod db;
mod models;
mod services;
mod startup;

use std::path::Path;
use std::sync::Mutex;

use chrono::Local;
use tauri::Manager;
use tauri_plugin_dialog::{DialogExt, FilePath, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_log::{RotationStrategy, Target, TargetKind, TimezoneStrategy};

use commands::backup_cmd::BackupWarning;

fn main() {
    let log = tauri_plugin_log::Builder::new()
        .targets([
            Target::new(TargetKind::Stdout),
            Target::new(TargetKind::LogDir {
                file_name: Some("soap-workshop".to_string()),
            }),
        ])
        .level(log::LevelFilter::Info)
        .level_for("sqlx", log::LevelFilter::Warn)
        .max_file_size(1_000_000)
        .rotation_strategy(RotationStrategy::KeepSome(5))
        .timezone_strategy(TimezoneStrategy::UseLocal)
        .build();

    tauri::Builder::default()
        .plugin(log)
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let live = db::connection::database_path(app.handle())?;
            log::info!(
                "Version {}, database {}",
                app.package_info().version,
                live.display()
            );

            let opened = tauri::async_runtime::block_on(startup::open_database(
                &live,
                Local::now().date_naive(),
            ));
            match opened {
                Ok((pool, warning)) => {
                    #[cfg(debug_assertions)]
                    tauri::async_runtime::block_on(db::migrate::seed_sample_data(&pool))?;
                    app.manage(pool);
                    app.manage(BackupWarning(Mutex::new(warning)));
                }
                Err(e) => {
                    log::error!("Failed to open the database: {e}");
                    if let Some(window) = app.get_webview_window("main") {
                        window.hide()?;
                    }
                    // Blocking dialogs would freeze the main thread.
                    let handle = app.handle().clone();
                    std::thread::spawn(move || offer_recovery(&handle, &live, &e));
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::backup_cmd::get_backup_status,
            commands::backup_cmd::choose_backup_folder,
            commands::backup_cmd::clear_backup_folder,
            commands::backup_cmd::open_backup_folder,
            commands::backup_cmd::open_log_folder,
            commands::db_cmd::export_database,
            commands::db_cmd::export_database_excel,
            commands::db_cmd::import_database,
            commands::material_cmd::list_materials,
            commands::material_cmd::add_material,
            commands::material_cmd::update_material,
            commands::material_cmd::remove_material,
            commands::product_cmd::list_products,
            commands::product_cmd::add_product,
            commands::product_cmd::update_product,
            commands::product_cmd::remove_product,
            commands::movement_cmd::list_movements,
            commands::movement_cmd::add_inventory,
            commands::movement_cmd::list_recent_movements,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

/// The database can't be opened: offer a backup until one works or the user
/// gives up. The damaged file is kept.
fn offer_recovery(app: &tauri::AppHandle, live: &Path, error: &str) {
    let folder = startup::backup_folder(live);
    let mut message = format!("無法開啟資料庫：{error}\n\n要從備份檔還原嗎？");
    loop {
        let restore = app
            .dialog()
            .message(&message)
            .title("無法啟動")
            .kind(MessageDialogKind::Error)
            .buttons(MessageDialogButtons::OkCancelCustom(
                "選擇備份檔".to_string(),
                "結束程式".to_string(),
            ))
            .blocking_show();
        if !restore {
            app.exit(1);
            return;
        }

        let mut picker = app.dialog().file().add_filter("Database", &["db"]);
        if folder.is_dir() {
            picker = picker.set_directory(&folder);
        }
        let Some(FilePath::Path(source)) = picker.blocking_pick_file() else {
            continue;
        };
        match tauri::async_runtime::block_on(services::backup::recover(&source, live, &folder)) {
            Ok(()) => {
                log::info!("Recovered from {}", source.display());
                app.restart();
            }
            Err(e) => {
                log::error!("Recovery failed: {e}");
                message = format!("還原失敗：{e}\n\n要選擇其他備份檔嗎？");
            }
        }
    }
}
