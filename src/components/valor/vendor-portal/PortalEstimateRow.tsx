import { useState } from "react";
import { Download, Eye, Loader2 } from "lucide-react";
import type { PortalJobForPdf } from "./portalPdfMapping";
import { PdfViewerOverlay } from "./PortalOverlays";
import { downloadBlob } from "./portalDownload";

/**
 * "Estimate — {trade} (PDF)" file row. The PDF engine is imported only on
 * click, in the browser, so nothing PDF-related runs during SSR.
 */
export function PortalEstimateRow({
  job,
  trade,
  projectLabel,
  tradeLabel,
  icon,
}: {
  job: PortalJobForPdf;
  trade: string | null;
  projectLabel: string;
  tradeLabel: string;
  icon: React.ReactNode;
}) {
  const [busy, setBusy] = useState<"preview" | "download" | null>(null);
  const [error, setError] = useState(false);
  // `file` is kept as one stable object: react-pdf detaches the ArrayBuffer it
  // parses, so re-creating `{ data }` on any re-render would make the viewer
  // reload a detached buffer and throw. `blob` is an independent copy used for
  // downloads, so saving never disturbs the open viewer.
  const [preview, setPreview] = useState<{
    file: { data: ArrayBuffer };
    blob: Blob;
    filename: string;
  } | null>(null);

  async function build() {
    const mod = await import("./generatePortalVendorPdf");
    return mod.buildPortalVendorPdf(job, trade, projectLabel);
  }

  async function onPreview() {
    if (busy) return;
    setBusy("preview");
    setError(false);
    try {
      const { blob, filename } = await build();
      setPreview({ file: { data: await blob.arrayBuffer() }, blob, filename });
    } catch (err) {
      console.error("[PortalEstimateRow] preview failed:", err);
      setError(true);
    }
    setBusy(null);
  }

  async function onDownload() {
    if (busy) return;
    setBusy("download");
    setError(false);
    try {
      if (preview) {
        downloadBlob(preview.blob, preview.filename);
      } else {
        const { blob, filename } = await build();
        downloadBlob(blob, filename);
      }
    } catch (err) {
      console.error("[PortalEstimateRow] download failed:", err);
      setError(true);
    }
    setBusy(null);
  }


  const label = `Estimate — ${tradeLabel} (PDF)`;

  return (
    <>
      <div className="flex items-center gap-2 px-3 py-2 text-sm text-foreground">
        {icon}
        <span className="truncate">{label}</span>
        {error && (
          <span className="shrink-0 text-xs text-muted-foreground">Couldn't generate</span>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onPreview}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-60"
          >
            {busy === "preview" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Eye className="h-3.5 w-3.5" />
            )}
            Preview
          </button>
          <button
            type="button"
            onClick={onDownload}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-60"
          >
            {busy === "download" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Download
          </button>
        </span>
      </div>

      {preview && (
        <PdfViewerOverlay
          title={label}
          file={{ data: preview.data }}
          onDownload={() => void onDownload()}
          onClose={() => setPreview(null)}
        />
      )}
    </>
  );
}
