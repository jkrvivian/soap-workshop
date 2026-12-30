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
use tauri_plugin_dialog::{
    DialogExt, FilePath, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
};
use tauri_plugin_log::{RotationStrategy, Target, TargetKind, TimezoneStrategy};

use commands::backup_cmd::BackupWarning;
use startup::OpenError;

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

            #[cfg(debug_assertions)]
            let is_new = !live.exists();
            let opened = tauri::async_runtime::block_on(startup::open_database(
                &live,
                Local::now().date_naive(),
            ));
            match opened {
                Ok((pool, warning)) => {
                    // Not when it is empty: it may have been cleared on purpose.
                    #[cfg(debug_assertions)]
                    if is_new {
                        tauri::async_runtime::block_on(services::test_data::fill(
                            &pool,
                            Local::now().date_naive(),
                        ))?;
                    }
                    app.manage(pool);
                    app.manage(BackupWarning(Mutex::new(warning)));
                }
                Err(e) => {
                    log::error!("Failed to open the database: {e:?}");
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
            commands::db_cmd::reset_database,
            commands::logo_cmd::get_logo,
            commands::logo_cmd::set_logo,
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
            commands::movement_cmd::list_purchases,
            commands::movement_cmd::undo_movement,
            commands::recipe_cmd::list_recipes,
            commands::recipe_cmd::save_recipe,
            commands::recipe_cmd::archive_recipe,
            commands::batch_cmd::list_batches,
            commands::batch_cmd::create_batch,
            commands::batch_cmd::start_batch,
            commands::batch_cmd::finish_batch,
            commands::batch_cmd::fail_batch,
            commands::batch_cmd::cancel_batch,
            commands::order_cmd::list_customers,
            commands::order_cmd::save_customer,
            commands::order_cmd::set_customer_archived,
            commands::order_cmd::list_orders,
            commands::order_cmd::save_order,
            commands::order_cmd::deliver_order,
            commands::order_cmd::cancel_order,
            commands::order_cmd::add_payment,
            commands::order_cmd::void_payment,
            commands::report_cmd::yearly_report,
            commands::supplier_cmd::list_suppliers,
            commands::supplier_cmd::save_supplier,
            commands::supplier_cmd::set_supplier_archived,
            commands::supplier_cmd::list_lots,
            commands::supplier_cmd::discard_lot,
            commands::supplier_cmd::list_deleted_items,
            commands::supplier_cmd::restore_item,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

/// The database can't be opened: let the user restore a backup, start with an
/// empty database or quit. The unusable file is always kept.
fn offer_recovery(app: &tauri::AppHandle, live: &Path, error: &OpenError) {
    const RESTORE: &str = "從備份還原";
    const START_NEW: &str = "重新開始";
    const QUIT: &str = "結束程式";

    if *error == OpenError::NewerVersion {
        app.dialog()
            .message("您的資料來自較新版本的程式，資料沒有損壞。\n請安裝最新版本後再開啟。")
            .title("請更新程式")
            .kind(MessageDialogKind::Warning)
            .blocking_show();
        app.exit(1);
        return;
    }

    let folder = startup::backup_folder(live);
    let mut message = format!(
        "無法讀取您的資料，檔案可能已損壞。\n\n\
         • {RESTORE}：如果您有備份檔\n\
         • {START_NEW}：沒有備份檔時，建立空白的資料庫\n\n\
         無法讀取的檔案會保留，不會刪除。"
    );
    loop {
        let choice = app
            .dialog()
            .message(&message)
            .title("無法開啟資料")
            .kind(MessageDialogKind::Error)
            .buttons(MessageDialogButtons::YesNoCancelCustom(
                RESTORE.to_string(),
                START_NEW.to_string(),
                QUIT.to_string(),
            ))
            .blocking_show_with_result();
        // Some platforms report the button's label instead of its role.
        let chose = |role: MessageDialogResult, label: &str| {
            choice == role || choice == MessageDialogResult::Custom(label.to_string())
        };

        let result = if chose(MessageDialogResult::Yes, RESTORE) {
            let mut picker = app.dialog().file().add_filter("Database", &["db"]);
            if folder.is_dir() {
                picker = picker.set_directory(&folder);
            }
            let Some(FilePath::Path(source)) = picker.blocking_pick_file() else {
                continue;
            };
            tauri::async_runtime::block_on(services::backup::recover(&source, live, &folder))
        } else if chose(MessageDialogResult::No, START_NEW) {
            let confirmed = app
                .dialog()
                .message("將建立空白的資料庫，原有的紀錄不會出現在程式中。確定要重新開始嗎？")
                .title("確認重新開始")
                .buttons(MessageDialogButtons::OkCancel)
                .blocking_show();
            if !confirmed {
                continue;
            }
            services::backup::set_aside(live, &folder).map(|_| ())
        } else {
            app.exit(1);
            return;
        };

        match result {
            Ok(()) => {
                log::info!("Recovery finished, restarting");
                startup::restart(app);
                return;
            }
            Err(e) => {
                log::error!("Recovery failed: {e}");
                message = format!("沒有成功：{e}\n\n請選擇其他備份檔，或重新開始。");
            }
        }
    }
}
