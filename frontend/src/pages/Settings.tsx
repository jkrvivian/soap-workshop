import { invoke } from "@tauri-apps/api/core";
import { api } from "../api";
import { BackupStatus, DeletedItem } from "../types/type";
import { useCallback, useEffect, useState } from "react";
import {
  Settings as SettingsIcon,
  Database,
  Download,
  Upload,
  AlertCircle,
  AlertTriangle,
  FileText,
  FolderOpen,
  History,
  Trash2,
} from "lucide-react";

import { secondaryButton } from "../components/ui";
import { formatQty } from "../utils/format";

export default function Settings() {
  const [error, setError] = useState<string | null>(null);

  const [status, setStatus] = useState<BackupStatus | null>(null);

  const [deleted, setDeleted] = useState<DeletedItem[]>([]);

  const loadStatus = useCallback(async () => {
    try {
      setStatus(await invoke<BackupStatus>("get_backup_status"));
      setDeleted(await api.listDeletedItems());
    } catch (e) {
      setError(`無法讀取設定: ${e}`);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const run = async (command: string, failure: string) => {
    setError(null);
    try {
      await invoke(command);
      await loadStatus();
    } catch (e) {
      setError(`${failure}: ${e}`);
    }
  };

  const restore = async (item: DeletedItem) => {
    setError(null);
    try {
      await api.restoreItem(item.item_type, item.id);
      await loadStatus();
    } catch (e) {
      setError(`還原失敗: ${e}`);
    }
  };

  const handleExportDB = () => run("export_database", "備份失敗");
  const handleExportDBExcel = () => run("export_database_excel", "匯出失敗");
  const handleImportDB = () => run("import_database", "匯入失敗");

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-12">
      <div>
        <h1 className="text-2xl font-bold text-soap-stone flex items-center gap-2">
          <SettingsIcon size={24} /> 系統設定
        </h1>
        <p className="text-soap-accent">調整工作室系統的使用偏好與資料安全</p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-center gap-3">
          <AlertCircle className="text-red-600" size={20} />
          <p className="text-red-600 font-medium">{error}</p>
        </div>
      )}

      {/* 右側：實際設定內容 */}
      <div className="space-y-6">
        {/* 資料維護區塊 */}
        <section className="bg-white rounded-2xl shadow-sm border border-stone-200 p-8 space-y-6 font-sans">
          <div className="flex items-center gap-2 text-soap-stone font-bold border-b border-stone-100 pb-4">
            <Database size={18} className="text-soap-wood" /> 資料維護 (本地)
          </div>

          <div className="grid grid-cols-2 gap-4">
            <button
              onClick={handleExportDB}
              className="p-4 border-2 border-stone-100 rounded-2xl flex flex-col items-center gap-3 hover:border-soap-wood hover:bg-stone-50 transition-all group"
            >
              <div className="p-3 bg-soap-beige rounded-full text-soap-wood group-hover:scale-110 transition-transform">
                <Download size={24} />
              </div>
              <div className="text-center">
                <p className="font-bold text-soap-stone">備份資料庫</p>
                <p className="text-[14px] text-soap-accent">匯出為.db 檔案</p>
              </div>
            </button>

            <button
              onClick={handleExportDBExcel}
              className="p-4 border-2 border-stone-100 rounded-2xl flex flex-col items-center gap-3 hover:border-soap-wood hover:bg-stone-50 transition-all group"
            >
              <div className="p-3 bg-soap-beige rounded-full text-soap-wood group-hover:scale-110 transition-transform">
                <Download size={24} />
              </div>
              <div className="text-center">
                <p className="font-bold text-soap-stone">匯出資料庫</p>
                <p className="text-[14px] text-soap-accent">
                  匯出為 Excel 檔案
                </p>
              </div>
            </button>

            <button
              onClick={handleImportDB}
              className="p-4 border-2 border-stone-100 rounded-2xl flex flex-col items-center gap-3 hover:border-soap-wood hover:bg-stone-50 transition-all group"
            >
              <div className="p-3 bg-soap-beige rounded-full text-soap-wood group-hover:scale-110 transition-transform">
                <Upload size={24} />
              </div>
              <div className="text-center">
                <p className="font-bold text-soap-stone">匯入資料</p>
                <p className="text-[10px] text-soap-accent">從備份檔還原</p>
              </div>
            </button>
          </div>
        </section>

        <section className="bg-white rounded-2xl shadow-sm border border-stone-200 p-8 space-y-6 font-sans">
          <div className="flex items-center gap-2 text-soap-stone font-bold border-b border-stone-100 pb-4">
            <History size={18} className="text-soap-wood" /> 自動備份
          </div>

          {status?.warning && (
            <div className="bg-orange-50 border border-orange-200 rounded-lg p-4 flex items-center gap-3">
              <AlertTriangle className="text-orange-600 shrink-0" size={20} />
              <p className="text-orange-700 font-medium">
                自動備份未完成: {status.warning}
              </p>
            </div>
          )}

          <p className="text-sm text-soap-wood">
            每天第一次開啟程式時自動備份，保留最近 14 份。建議另外指定 USB
            或雲端硬碟資料夾，以免電腦故障時遺失資料。備份檔包含客戶的聯絡資料，請存放在私人位置。
          </p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="font-bold">最近備份</dt>
            <dd>{status?.last_backup ?? "尚未備份"}</dd>
            <dt className="font-bold">第二備份資料夾</dt>
            <dd className="break-all">{status?.second_folder ?? "未設定"}</dd>
          </dl>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => run("choose_backup_folder", "設定失敗")}
              className="flex items-center gap-2 px-4 py-2 border border-stone-200 rounded-lg text-sm font-bold hover:bg-stone-50"
            >
              選擇第二備份資料夾
            </button>
            {status?.second_folder && (
              <button
                onClick={() => run("clear_backup_folder", "設定失敗")}
                className="flex items-center gap-2 px-4 py-2 border border-stone-200 rounded-lg text-sm font-bold hover:bg-stone-50"
              >
                停用第二備份
              </button>
            )}
            <button
              onClick={() => run("open_backup_folder", "無法開啟資料夾")}
              className="flex items-center gap-2 px-4 py-2 border border-stone-200 rounded-lg text-sm font-bold hover:bg-stone-50"
            >
              <FolderOpen size={16} /> 開啟備份資料夾
            </button>
            <button
              onClick={() => run("open_log_folder", "無法開啟資料夾")}
              className="flex items-center gap-2 px-4 py-2 border border-stone-200 rounded-lg text-sm font-bold hover:bg-stone-50"
            >
              <FileText size={16} /> 開啟記錄檔資料夾
            </button>
          </div>
        </section>

        {deleted.length > 0 && (
          <section className="bg-white rounded-2xl shadow-sm border border-stone-200 p-8 space-y-4">
            <h2 className="flex items-center gap-2 font-bold border-b border-stone-100 pb-4">
              <Trash2 size={18} className="text-soap-wood" /> 已刪除的項目
            </h2>
            <ul className="divide-y divide-stone-100">
              {deleted.map((d) => (
                <li
                  key={`${d.item_type}-${d.id}`}
                  className="py-2 flex items-center gap-4"
                >
                  <span className="flex-1">
                    {d.name}{" "}
                    <span className="text-sm text-soap-accent">
                      {d.item_type === "material" ? "原料" : "產品"}，庫存{" "}
                      {formatQty(d.current_stock, d.unit)}
                    </span>
                  </span>
                  <button
                    onClick={() => restore(d)}
                    className={secondaryButton}
                  >
                    還原
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
