import { ReactNode, useCallback, useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import {
  AlertTriangle,
  Bug,
  Database,
  Download,
  Eraser,
  FileText,
  FlaskConical,
  FolderOpen,
  History,
  Trash2,
  Upload,
} from "lucide-react";
import { api } from "../api";
import { Card, ErrorBox, PageHeader, secondaryButton } from "../components/ui";
import { BackupStatus, DeletedItem } from "../types/type";
import { formatAmount } from "../utils/units";

const DEVELOPER_MODE = "developer-mode";
const CLICKS_TO_UNLOCK = 7;

export default function Settings() {
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [deleted, setDeleted] = useState<DeletedItem[]>([]);

  const [version, setVersion] = useState("");
  const [clicks, setClicks] = useState(0);
  // Kept outside the database, so it stays on when the data is replaced.
  const [isDeveloper, setIsDeveloper] = useState(
    () => localStorage.getItem(DEVELOPER_MODE) === "on",
  );

  const load = useCallback(async () => {
    try {
      // Each part is shown even if the other one fails.
      await Promise.all([
        api.getBackupStatus().then(setStatus),
        api.listDeletedItems().then(setDeleted),
        getVersion().then(setVersion),
      ]);
    } catch (e) {
      setError(`無法讀取設定: ${e}`);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const switchDeveloperMode = (on: boolean) => {
    if (on) localStorage.setItem(DEVELOPER_MODE, "on");
    else localStorage.removeItem(DEVELOPER_MODE);
    setIsDeveloper(on);
    setClicks(0);
  };

  const countClick = () => {
    if (clicks + 1 < CLICKS_TO_UNLOCK) setClicks(clicks + 1);
    else switchDeveloperMode(true);
  };

  const run = async (action: () => Promise<unknown>, failure: string) => {
    setError(null);
    try {
      await action();
      await load();
    } catch (e) {
      setError(`${failure}: ${e}`);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <PageHeader title="系統設定" subtitle="資料備份、還原與已刪除的項目" />
      <ErrorBox error={error} />

      <Card
        title={<Heading icon={<Database size={18} />}>資料維護 (本地)</Heading>}
      >
        <div className="p-8 grid grid-cols-2 gap-4">
          <DataButton
            icon={<Download size={24} />}
            label="備份資料庫"
            hint="匯出為.db 檔案"
            onClick={() => run(api.exportDatabase, "備份失敗")}
          />
          <DataButton
            icon={<Download size={24} />}
            label="匯出資料庫"
            hint="匯出為 Excel 檔案"
            onClick={() => run(api.exportDatabaseExcel, "匯出失敗")}
          />
          <DataButton
            icon={<Upload size={24} />}
            label="匯入資料"
            hint="從備份檔還原"
            onClick={() => run(api.importDatabase, "匯入失敗")}
          />
        </div>
      </Card>

      <Card title={<Heading icon={<History size={18} />}>自動備份</Heading>}>
        <div className="p-8 space-y-6">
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
              onClick={() => run(api.chooseBackupFolder, "設定失敗")}
              className={secondaryButton}
            >
              選擇第二備份資料夾
            </button>
            {status?.second_folder && (
              <button
                onClick={() => run(api.clearBackupFolder, "設定失敗")}
                className={secondaryButton}
              >
                停用第二備份
              </button>
            )}
            <button
              onClick={() => run(api.openBackupFolder, "無法開啟資料夾")}
              className={secondaryButton}
            >
              <FolderOpen size={16} /> 開啟備份資料夾
            </button>
            <button
              onClick={() => run(api.openLogFolder, "無法開啟資料夾")}
              className={secondaryButton}
            >
              <FileText size={16} /> 開啟記錄檔資料夾
            </button>
          </div>
        </div>
      </Card>

      {deleted.length > 0 && (
        <Card
          title={<Heading icon={<Trash2 size={18} />}>已刪除的項目</Heading>}
        >
          <ul className="px-8 py-4 divide-y divide-stone-100">
            {deleted.map((d) => (
              <li
                key={`${d.item_type}-${d.id}`}
                className="py-2 flex items-center gap-4"
              >
                <span className="flex-1">
                  {d.name}{" "}
                  <span className="text-sm text-soap-accent">
                    {d.item_type === "material" ? "原料" : "產品"}，庫存{" "}
                    {formatAmount(d.current_stock, d)}
                  </span>
                </span>
                <button
                  onClick={() =>
                    run(() => api.restoreItem(d.item_type, d.id), "還原失敗")
                  }
                  className={secondaryButton}
                >
                  還原
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {isDeveloper && (
        <Card title={<Heading icon={<Bug size={18} />}>開發者模式</Heading>}>
          <div className="p-8 space-y-6">
            <p className="text-sm text-soap-wood">
              供測試與除錯使用，會取代目前的所有資料。執行前會自動備份到備份資料夾，之後可用「匯入資料」還原。
            </p>
            <div className="grid grid-cols-2 gap-4">
              <DataButton
                icon={<Eraser size={24} />}
                label="清空資料庫"
                hint="從沒有任何資料開始"
                onClick={() => run(() => api.resetDatabase(false), "清空失敗")}
              />
              <DataButton
                icon={<FlaskConical size={24} />}
                label="建立測試資料"
                hint="換成涵蓋各頁面的範例紀錄"
                onClick={() => run(() => api.resetDatabase(true), "建立失敗")}
              />
            </div>
            <button
              onClick={() => switchDeveloperMode(false)}
              className={secondaryButton}
            >
              關閉開發者模式
            </button>
          </div>
        </Card>
      )}

      {version && (
        <p className="text-center text-sm text-soap-accent">
          <button
            onClick={countClick}
            disabled={isDeveloper}
            className="cursor-default select-none"
          >
            版本 {version}
          </button>
        </p>
      )}
    </div>
  );
}

function Heading({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <span className="text-soap-wood">{icon}</span> {children}
    </span>
  );
}

function DataButton({
  icon,
  label,
  hint,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="p-4 border-2 border-stone-100 rounded-2xl flex flex-col items-center gap-3 hover:border-soap-wood hover:bg-stone-50 transition-all"
    >
      <span className="p-3 bg-soap-beige rounded-full text-soap-wood">
        {icon}
      </span>
      <span>
        <span className="block font-bold">{label}</span>
        <span className="block text-sm text-soap-accent">{hint}</span>
      </span>
    </button>
  );
}
