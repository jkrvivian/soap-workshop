import { useState } from "react";

/**
 * Runs one save at a time and keeps the reason if it fails.
 * `onFinish` gets what the save returned.
 */
export function useSave<T = unknown>(onFinish: (result: T) => void) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (action: () => Promise<T>) => {
    setSaving(true);
    setError(null);
    try {
      onFinish(await action());
    } catch (e) {
      setError(`儲存失敗: ${e}`);
    } finally {
      setSaving(false);
    }
  };
  return { saving, error, save };
}
