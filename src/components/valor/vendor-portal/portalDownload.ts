/**
 * Single download path for the vendor portal.
 *
 * Every portal download — client-generated PDFs and stored (signed-URL) files
 * alike — resolves to a Blob, gets a fresh object URL, and is saved through a
 * programmatic <a download> click that is revoked afterwards. This mirrors the
 * main app's pattern. We never use showSaveFilePicker / the File System Access
 * API, and never rely on a bare cross-origin href (the `download` attribute is
 * ignored cross-origin, which opens the file instead of saving it).
 */

/** Saves an in-memory Blob under `filename`. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Fetches a (signed) URL and saves the bytes under `filename`. */
export async function downloadUrl(url: string, filename: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  downloadBlob(await res.blob(), filename);
}
