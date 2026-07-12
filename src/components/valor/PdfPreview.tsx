import { useEffect, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Document, Page, pdfjs } from "react-pdf";
import workerSrc from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import { supabase } from "@/integrations/supabase/client";

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

/**
 * Inline PDF preview backed by PDF.js canvas rendering (via react-pdf).
 *
 * Why not <iframe>/<object>/<embed>? The app runs inside a sandboxed iframe in
 * Lovable's editor preview, where Chrome's native PDF plugin is disabled — so
 * plugin-based rendering can never work there. Canvas rendering works in every
 * environment.
 *
 * We still download via supabase.storage.download (private bucket) and hand the
 * resulting Blob to <Document>. A blob URL is kept only for "Open in new tab".
 */
export function PdfPreview({
  bucket = "customer-files",
  storagePath,
  className,
  height = 600,
  title = "PDF preview",
}: {
  bucket?: string;
  storagePath: string;
  className?: string;
  height?: number | string;
  title?: string;
}) {
  const [fileData, setFileData] = useState<{ data: ArrayBuffer } | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [containerWidth, setContainerWidth] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;
    setLoading(true);
    setError(null);
    setFileData(null);
    setBlobUrl(null);
    setNumPages(null);

    (async () => {
      const { data, error } = await supabase.storage.from(bucket).download(storagePath);
      if (cancelled) return;
      if (error || !data) {
        setError(error?.message ?? "Could not download preview");
        setLoading(false);
        return;
      }
      const buf = await data.arrayBuffer();
      if (cancelled) return;
      // react-pdf mutates the buffer during parsing; give it a fresh copy so
      // we can also build a blob URL from the original bytes.
      const forDoc = buf.slice(0);
      const pdfBlob = new Blob([buf], { type: "application/pdf" });
      createdUrl = URL.createObjectURL(pdfBlob);
      setFileData({ data: forDoc });
      setBlobUrl(createdUrl);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [bucket, storagePath, attempt]);

  // Track container width so pages fit the preview width.
  useEffect(() => {
    if (!containerRef.current) return;
    const el = containerRef.current;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        if (w > 0) setContainerWidth(w);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className={className ?? "rounded-md border border-border overflow-hidden bg-white"}>
      <div className="flex items-center justify-between gap-3 border-b border-border bg-white px-3 py-2">
        <span className="truncate text-[12px] text-muted-foreground">{title}</span>
        {blobUrl ? (
          <button
            type="button"
            onClick={() => window.open(blobUrl, "_blank", "noopener,noreferrer")}
            className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#04bcbc] hover:underline"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open in new tab
          </button>
        ) : (
          <span className="text-[12px] text-muted-foreground">
            {loading ? "Preparing…" : error ?? "Unavailable"}
          </span>
        )}
      </div>
      <div
        ref={containerRef}
        style={{ height: typeof height === "number" ? `${height}px` : height }}
        className="bg-neutral-100 overflow-auto"
      >
        {fileData ? (
          <div className="flex flex-col items-center gap-3 py-3">
            <Document
              file={fileData}
              onLoadSuccess={({ numPages }) => setNumPages(numPages)}
              onLoadError={(e) => setError(e.message)}
              loading={
                <div className="flex h-32 items-center justify-center">
                  <div className="h-8 w-8 animate-spin rounded-full border-4 border-muted border-t-[#04bcbc]" />
                </div>
              }
            >
              {Array.from({ length: numPages ?? 0 }, (_, i) => (
                <Page
                  key={`page-${i + 1}`}
                  pageNumber={i + 1}
                  width={containerWidth ? Math.max(320, containerWidth - 24) : undefined}
                  renderAnnotationLayer
                  renderTextLayer
                  className="mb-3 shadow-sm bg-white"
                />
              ))}
            </Document>
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center text-sm text-muted-foreground">
            {loading ? (
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-muted border-t-[#04bcbc]" />
            ) : (
              <>
                <div>{error ?? "Preview unavailable"}</div>
                <button
                  type="button"
                  onClick={() => setAttempt((a) => a + 1)}
                  className="rounded-md border border-border px-3 py-1 text-[12px] font-semibold text-foreground hover:bg-muted"
                >
                  Retry
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
