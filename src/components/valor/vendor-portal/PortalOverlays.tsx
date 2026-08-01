import { Suspense, lazy, useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { downloadUrl } from "./portalDownload";

const PdfCanvas = lazy(() => import("@/components/valor/PdfCanvas"));

function Overlay({
  title,
  onClose,
  action,
  children,
}: {
  title: string;
  onClose: () => void;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-border bg-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
          <span className="truncate text-sm font-medium text-foreground">{title}</span>
          <div className="flex shrink-0 items-center gap-2">
            {action}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-auto bg-muted/40">{children}</div>
      </div>
    </div>
  );
}

export function PdfViewerOverlay({
  title,
  file,
  onDownload,
  onClose,
  onLoadFailure,
}: {
  title: string;
  file: string | { data: ArrayBuffer };
  onDownload: () => void;
  onClose: () => void;
  /** Called when pdf.js can't render the document (e.g. stored file). */
  onLoadFailure?: () => void;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <Overlay
      title={title}
      onClose={onClose}
      action={
        <button
          type="button"
          onClick={onDownload}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
        >
          <Download className="h-3.5 w-3.5" />
          Download
        </button>
      }
    >
      {failed ? (
        <div className="flex h-48 items-center justify-center px-4 text-center text-sm text-muted-foreground">
          Opening this file in a new tab…
        </div>
      ) : (
        <Suspense
          fallback={
            <div className="flex h-48 items-center justify-center">
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-muted border-t-primary" />
            </div>
          }
        >
          <PdfCanvas
            file={file}
            onLoadError={() => {
              setFailed(true);
              onLoadFailure?.();
            }}
          />
        </Suspense>
      )}
    </Overlay>
  );
}

export function ImageLightbox({
  name,
  url,
  onClose,
}: {
  name: string;
  url: string;
  onClose: () => void;
}) {
  const [saving, setSaving] = useState(false);

  async function onDownload() {
    if (saving) return;
    setSaving(true);
    try {
      await downloadUrl(url, name);
    } catch (err) {
      console.error("[ImageLightbox] download failed:", err);
    }
    setSaving(false);
  }

  return (
    <Overlay
      title={name}
      onClose={onClose}
      action={
        <button
          type="button"
          onClick={() => void onDownload()}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:opacity-60"
        >
          <Download className="h-3.5 w-3.5" />
          Download
        </button>
      }
    >
      <div className="flex items-center justify-center p-3">
        <img src={url} alt={name} className="max-h-[70vh] w-auto max-w-full object-contain" />
      </div>
    </Overlay>
  );
}

