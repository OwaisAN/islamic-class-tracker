// Getting a parent update out of the app: copying the text, and copying, sharing or downloading the
// image — whichever this browser can actually do. Used by the parent card and the send queue.

export type ImageCapability = "share" | "copy" | "download";

/** What this browser can do with the image, best first: share sheet, clipboard, then a download. */
export function shareFirstCapability(file: File | null): ImageCapability {
  if (typeof navigator === "undefined") return "download";
  if (file && "canShare" in navigator && navigator.canShare?.({ files: [file] })) return "share";
  if (copyImageSupported()) return "copy";
  return "download";
}

/** Whether the clipboard can hold an image in this browser. */
export function copyImageSupported(): boolean {
  return typeof navigator !== "undefined" && typeof ClipboardItem !== "undefined" && !!navigator.clipboard?.write;
}

/** Copies text, falling back to the old select-and-copy trick where the clipboard API is missing or blocked. */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Does the image action for `capability`; resolves to false if the person cancelled a share sheet. */
export async function imageAction(file: File, capability: ImageCapability, title: string): Promise<boolean> {
  try {
    if (capability === "share") await navigator.share({ files: [file], title });
    else if (capability === "copy") await navigator.clipboard.write([new ClipboardItem({ [file.type]: file })]);
    else downloadFile(file);
    return true;
  } catch (e) {
    // AbortError just means the share sheet was closed without sharing — not a failure.
    if ((e as Error)?.name === "AbortError") return false;
    throw e;
  }
}

/**
 * Copies the image, the way the send queue's "Copy image" button wants: the clipboard first, and only
 * where a browser can't put images on the clipboard, the share sheet or a download instead.
 * Returns what actually happened, or null if a share sheet was cancelled.
 */
export async function copyImage(file: File, title: string): Promise<ImageCapability | null> {
  if (copyImageSupported()) {
    try {
      await imageAction(file, "copy", title);
      return "copy";
    } catch (e) {
      console.error(e); // some browsers expose the API but refuse images: fall through
    }
  }
  const fallback = shareFirstCapability(file) === "share" ? "share" : "download";
  return (await imageAction(file, fallback, title)) ? fallback : null;
}
