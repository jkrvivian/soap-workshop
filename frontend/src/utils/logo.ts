import { defaultWindowIcon } from "@tauri-apps/api/app";
import { getCurrentWindow } from "@tauri-apps/api/window";

const SIZE = 256;

/** Cuts the middle square out of a picture and returns it as a PNG data URL. */
export async function readLogo(file: File): Promise<string> {
  const picture = await createImageBitmap(file).catch(() => {
    throw new Error("無法讀取這張圖片，請改用 PNG 或 JPG");
  });
  const side = Math.min(picture.width, picture.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(
    picture,
    (picture.width - side) / 2,
    (picture.height - side) / 2,
    side,
    side,
    0,
    0,
    SIZE,
    SIZE,
  );
  picture.close();
  return canvas.toDataURL("image/png");
}

/**
 * Shows the logo on the window and the taskbar. `null` brings back the app's
 * own icon. macOS has no window icons, so nothing changes there.
 */
export async function showOnWindow(logo: string | null) {
  try {
    const icon = logo
      ? Uint8Array.from(atob(logo.split(",")[1]), (c) => c.charCodeAt(0))
      : await defaultWindowIcon();
    if (icon) await getCurrentWindow().setIcon(icon);
  } catch (e) {
    // Only decoration: the app works without it.
    console.error("Could not set the window icon", e);
  }
}
