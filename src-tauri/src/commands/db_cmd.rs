use chrono::{DateTime, Local};
use rust_xlsxwriter::{ExcelDateTime, Format, Workbook, Worksheet};
use sqlx::SqlitePool;
use tauri::State;
use tauri_plugin_dialog::{DialogExt, FilePath, MessageDialogButtons};

use crate::db::connection;
use crate::models::material::Material;
use crate::models::movement::Movement;
use crate::models::product::Product;
use crate::services::{backup, items};
use crate::startup::backup_folder;

/// Shows a time from the database in the computer's time zone.
fn local_time(value: &str) -> Option<DateTime<Local>> {
    DateTime::parse_from_rfc3339(value)
        .ok()
        .map(|t| t.with_timezone(&Local))
}

/// Writes a timestamp as an Excel date in local time. Excel dates carry no zone.
fn write_time(
    worksheet: &mut Worksheet,
    row: u32,
    col: u16,
    value: &str,
    format: &Format,
) -> Result<(), String> {
    let date = local_time(value)
        .and_then(|t| ExcelDateTime::from_timestamp(t.naive_local().and_utc().timestamp()).ok());
    match date {
        Some(date) => worksheet.write_datetime_with_format(row, col, date, format),
        None => worksheet.write_string(row, col, value),
    }
    .map(|_| ())
    .map_err(|e| format!("Failed to write cell: {}", e))
}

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

    let backups = backup_folder(&live);
    std::fs::create_dir_all(&backups).map_err(|e| e.to_string())?;
    let safety_copy = backups.join(format!(
        "before-restore_{}.db",
        Local::now().format("%Y%m%d_%H%M%S")
    ));

    let (title, message) = match backup::swap_in(&pool, &staged, &live, &safety_copy).await {
        Ok(()) => (
            "匯入成功",
            format!("匯入前的資料已備份至：\n{}", safety_copy.display()),
        ),
        Err(e) => ("匯入失敗", format!("{e}\n目前的資料沒有變更。")),
    };
    app.dialog()
        .message(format!("{message}\n\n按下 OK 後程式將重新啟動。"))
        .title(title)
        .blocking_show();

    app.restart();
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

    let mut workbook = Workbook::new();

    // Export Materials sheet
    export_materials_excel(&mut workbook, &pool).await?;

    // Export Products sheet
    export_products_excel(&mut workbook, &pool).await?;

    // Export Movements sheet
    export_movements_excel(&mut workbook, &pool).await?;

    workbook
        .save(&export_path)
        .map_err(|e| format!("Failed to close Excel file: {}", e))?;

    app.dialog()
        .message(format!("資料庫已成功匯出至 Excel 檔案！\n{}", export_path))
        .title("匯出成功")
        .blocking_show();

    Ok(Some(export_path))
}

async fn export_materials_excel(workbook: &mut Workbook, pool: &SqlitePool) -> Result<(), String> {
    let materials: Vec<Material> = sqlx::query_as(items::SELECT_MATERIALS)
        .fetch_all(pool)
        .await
        .map_err(|e| format!("Failed to fetch materials: {}", e))?;

    let worksheet = workbook
        .add_worksheet()
        .set_name("Material")
        .map_err(|e| format!("Failed to create Materials sheet: {}", e))?;

    let header_format = Format::new().set_bold();
    let datetime_format = Format::new().set_num_format("yyyy-mm-dd hh:mm:ss");

    let headers = [
        "ID",
        "名稱",
        "分類",
        "單位",
        "目前庫存",
        "低庫存警告",
        "備註",
        "建立時間",
        "刪除時間",
    ];

    for (col, header) in headers.iter().enumerate() {
        worksheet
            .write_with_format(0, col as u16, *header, &header_format)
            .map_err(|e| format!("Failed to write header: {}", e))?;
    }

    for (row, material) in materials.iter().enumerate() {
        let row = (row + 1) as u32;
        worksheet
            .write_number(row, 0, material.id as f64)
            .map_err(|e| format!("Failed to write cell: {}", e))?;
        worksheet
            .write_string(row, 1, &material.name)
            .map_err(|e| format!("Failed to write cell: {}", e))?;
        worksheet
            .write_string(row, 2, &material.category)
            .map_err(|e| format!("Failed to write cell: {}", e))?;
        worksheet
            .write_string(row, 3, &material.unit)
            .map_err(|e| format!("Failed to write cell: {}", e))?;
        worksheet
            .write_number(row, 4, material.current_stock)
            .map_err(|e| format!("Failed to write cell: {}", e))?;

        if let Some(alert) = material.low_stock_alert {
            worksheet
                .write_number(row, 5, alert)
                .map_err(|e| format!("Failed to write cell: {}", e))?;
        }

        worksheet
            .write_string(row, 6, material.note.clone().unwrap_or_default())
            .map_err(|e| format!("Failed to write cell: {}", e))?;

        write_time(worksheet, row, 7, &material.created_at, &datetime_format)?;

        if let Some(deleted) = &material.deleted_at {
            write_time(worksheet, row, 8, deleted, &datetime_format)?;
        }
    }

    worksheet
        .set_column_width(1, 20)
        .map_err(|e| format!("Failed to set column 1 width {e}"))?;
    worksheet
        .set_column_width(2, 10)
        .map_err(|e| format!("Failed to set column 1 width {e}"))?;
    worksheet
        .set_column_width(5, 10)
        .map_err(|e| format!("Failed to set column 1 width {e}"))?;
    worksheet
        .set_column_width(7, 20)
        .map_err(|e| format!("Failed to set column 1 width {e}"))?;
    worksheet
        .set_column_width(8, 20)
        .map_err(|e| format!("Failed to set column 1 width {e}"))?;

    Ok(())
}

async fn export_products_excel(workbook: &mut Workbook, pool: &SqlitePool) -> Result<(), String> {
    let products: Vec<Product> = sqlx::query_as(items::SELECT_PRODUCTS)
        .fetch_all(pool)
        .await
        .map_err(|e| format!("Failed to fetch products: {}", e))?;

    let worksheet = workbook
        .add_worksheet()
        .set_name("Products")
        .map_err(|e| format!("Failed to create Products sheet: {}", e))?;

    let header_format = Format::new().set_bold();
    let datetime_format = Format::new().set_num_format("yyyy-mm-dd hh:mm:ss");

    let headers = [
        "ID",
        "名稱",
        "分類",
        "單位",
        "目前庫存",
        "備註",
        "建立時間",
        "刪除時間",
    ];

    for (col, header) in headers.iter().enumerate() {
        worksheet
            .write_with_format(0, col as u16, *header, &header_format)
            .map_err(|e| format!("Failed to write header: {}", e))?;
    }

    for (row, product) in products.iter().enumerate() {
        let row = (row + 1) as u32;
        worksheet
            .write_number(row, 0, product.id as f64)
            .map_err(|e| format!("Failed to write cell: {}", e))?;
        worksheet
            .write_string(row, 1, &product.name)
            .map_err(|e| format!("Failed to write cell: {}", e))?;
        worksheet
            .write_string(row, 2, &product.category)
            .map_err(|e| format!("Failed to write cell: {}", e))?;
        worksheet
            .write_string(row, 3, &product.unit)
            .map_err(|e| format!("Failed to write cell: {}", e))?;
        worksheet
            .write_number(row, 4, product.current_stock as f64)
            .map_err(|e| format!("Failed to write cell: {}", e))?;
        worksheet
            .write_string(row, 5, product.note.clone().unwrap_or_default())
            .map_err(|e| format!("Failed to write cell: {}", e))?;

        write_time(worksheet, row, 6, &product.created_at, &datetime_format)?;

        if let Some(deleted) = &product.deleted_at {
            write_time(worksheet, row, 7, deleted, &datetime_format)?;
        }
    }

    worksheet
        .set_column_width(1, 20)
        .map_err(|e| format!("Failed to set column 1 width {e}"))?;
    worksheet
        .set_column_width(2, 10)
        .map_err(|e| format!("Failed to set column 1 width {e}"))?;
    worksheet
        .set_column_width(6, 20)
        .map_err(|e| format!("Failed to set column 1 width {e}"))?;
    worksheet
        .set_column_width(7, 20)
        .map_err(|e| format!("Failed to set column 1 width {e}"))?;

    Ok(())
}

async fn export_movements_excel(workbook: &mut Workbook, pool: &SqlitePool) -> Result<(), String> {
    let movements: Vec<Movement> = sqlx::query_as(
        "
        SELECT 
            il.*,
            COALESCE(m.name, p.name) as item_name,
            COALESCE(m.unit, p.unit) as item_unit,
            COALESCE(m.category, p.category) as item_category
        FROM inventory_logs il
        LEFT JOIN materials m ON il.item_type = 'material' AND il.item_id = m.id
        LEFT JOIN products p ON il.item_type = 'product' AND il.item_id = p.id",
    )
    .fetch_all(pool)
    .await
    .map_err(|e| format!("Failed to fetch movements: {}", e))?;

    let worksheet = workbook
        .add_worksheet()
        .set_name("Movements")
        .map_err(|e| format!("Failed to create Movements sheet: {}", e))?;

    let header_format = Format::new().set_bold();
    let datetime_format = Format::new().set_num_format("yyyy-mm-dd hh:mm:ss");

    let headers = [
        "ID",
        "項目ID",
        "項目類型",
        "項目名稱",
        "項目單位",
        "變更數量",
        "舊庫存",
        "新庫存",
        "操作類型",
        "備註",
        "建立時間",
    ];

    for (col, header) in headers.iter().enumerate() {
        worksheet
            .write_with_format(0, col as u16, *header, &header_format)
            .map_err(|e| format!("Failed to write header: {}", e))?;
    }

    for (row, movement) in movements.iter().enumerate() {
        let row = (row + 1) as u32;
        worksheet
            .write_number(row, 0, movement.id as f64)
            .map_err(|e| format!("Failed to write cell: {}", e))?;
        worksheet
            .write_number(row, 1, movement.item_id as f64)
            .map_err(|e| format!("Failed to write cell: {}", e))?;
        worksheet
            .write_string(row, 2, &movement.item_type)
            .map_err(|e| format!("Failed to write cell: {}", e))?;
        worksheet
            .write_string(row, 3, &movement.item_name)
            .map_err(|e| format!("Failed to write cell: {}", e))?;
        worksheet
            .write_string(row, 4, &movement.item_unit)
            .map_err(|e| format!("Failed to write cell: {}", e))?;
        worksheet
            .write_number(row, 5, movement.change_amount)
            .map_err(|e| format!("Failed to write cell: {}", e))?;
        worksheet
            .write_number(row, 6, movement.old_stock)
            .map_err(|e| format!("Failed to write cell: {}", e))?;
        worksheet
            .write_number(row, 7, movement.new_stock)
            .map_err(|e| format!("Failed to write cell: {}", e))?;
        worksheet
            .write_string(row, 8, &movement.action_type)
            .map_err(|e| format!("Failed to write cell: {}", e))?;
        worksheet
            .write_string(row, 9, movement.note.clone().unwrap_or_default())
            .map_err(|e| format!("Failed to write cell: {}", e))?;

        write_time(worksheet, row, 10, &movement.created_at, &datetime_format)?;
    }

    worksheet
        .set_column_width(3, 20)
        .map_err(|e| format!("Failed to set column 1 width {e}"))?;
    worksheet
        .set_column_width(9, 20)
        .map_err(|e| format!("Failed to set column 1 width {e}"))?;
    worksheet
        .set_column_width(10, 20)
        .map_err(|e| format!("Failed to set column 1 width {e}"))?;

    Ok(())
}
