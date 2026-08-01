import { useEffect, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import workerSrc from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

/**
 * Canvas PDF renderer (react-pdf). Client-only: this module is loaded lazily
 * so nothing pdf.js-related is evaluated during SSR.
 */
export default function PdfCanvas({
  file,
  onLoadError,
}: {
  file: string | { data: ArrayBuffer };
  onLoadError?: (message: string) => void;
}) {
  const [numPages, setNumPages] = useState<number | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        if (w > 0) setWidth(w);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={containerRef} className="flex flex-col items-center gap-3 py-3">
      <Document
        file={file}
        onLoadSuccess={({ numPages }) => setNumPages(numPages)}
        onLoadError={(e) => onLoadError?.(e.message)}
        loading={
          <div className="flex h-32 items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-muted border-t-primary" />
          </div>
        }
      >
        {Array.from({ length: numPages ?? 0 }, (_, i) => (
          <Page
            key={`page-${i + 1}`}
            pageNumber={i + 1}
            width={width ? Math.max(320, width - 24) : undefined}
            renderAnnotationLayer
            renderTextLayer
            className="mb-3 bg-white shadow-sm"
          />
        ))}
      </Document>
    </div>
  );
}
