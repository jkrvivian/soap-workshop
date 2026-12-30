import { useEffect, useRef } from "react";

/**
 * Alt+N and Esc. Ignores keys used to compose Chinese input, and leaves them
 * to a pop-up window while one is open.
 */
export function useShortcuts(onNew: () => void, onEscape: () => void) {
  const handlers = useRef({ onNew, onEscape });
  useEffect(() => {
    handlers.current = { onNew, onEscape };
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (document.querySelector("dialog[open]")) return;
      // `code`, because Option+N types a special character on macOS.
      if (e.altKey && e.code === "KeyN") {
        e.preventDefault();
        handlers.current.onNew();
      } else if (e.key === "Escape") {
        handlers.current.onEscape();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}

/** Asks before unsaved input is lost. Tauri's `confirm` returns a promise. */
export async function confirmDiscard(isDirty: boolean): Promise<boolean> {
  return !isDirty || (await window.confirm("尚未儲存，確定要離開嗎？"));
}
