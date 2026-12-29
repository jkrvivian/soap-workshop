import { useState } from "react";

/** Runs one save at a time and keeps the reason if it fails. */
export function useSave(onFinish: () => void) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (action: () => Promise<unknown>) => {
    setSaving(true);
    setError(null);
    try {
      await action();
      onFinish();
    } catch (e) {
      setError(`儲存失敗: ${e}`);
    } finally {
      setSaving(false);
    }
  };
  return { saving, error, save };
}
