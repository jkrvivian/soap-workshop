import { useState } from "react";
import { confirmDiscard, useShortcuts } from "./useShortcuts";

/**
 * For a page that shows either its list or a form (`editing` is not null).
 * Alt+N opens the form with `newItem`; Esc leaves it.
 */
export function useEditing<T>(newItem: T, initial: T | null = null) {
  const [editing, setEditing] = useState<T | null>(initial);
  const [isDirty, setIsDirty] = useState(false);

  const open = (item: T) => {
    setIsDirty(false);
    setEditing(item);
  };
  const close = () => setEditing(null);
  const leave = async () => {
    if (editing && (await confirmDiscard(isDirty))) close();
  };
  useShortcuts(() => {
    if (!editing) open(newItem);
  }, leave);

  return { editing, open, close, leave, markDirty: () => setIsDirty(true) };
}
