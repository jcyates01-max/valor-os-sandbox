import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Inline PDF preview backed by a Supabase Storage blob download.
 * - Downloads the object and wraps it in a Blob with forced type application/pdf,
 *   making the preview independent of the stored content-type. blob: URLs are
 *   same-origin so no frame/CSP policy can block them.
 * - Renders via <iframe src={blobUrl}>.
 * - "Open in new tab" opens the same blob URL.
 * - Revokes the object URL on unmount / path change.
 * - On download error, offers retry plus a signed-URL fallback link.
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
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [signedFallbackUrl, setSignedFallbackUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;
    setLoading(true);
    setError(null);
    setBlobUrl(null);
    setSignedFallbackUrl(null);

    (async () => {
      const { data, error } = await supabase.storage.from(bucket).download(storagePath);
      if (cancelled) return;
      if (error || !data) {
        setError(error?.message ?? "Could not download preview");
        // Best-effort signed URL as last-resort fallback link.
        const { data: signed } = await supabase.storage
          .from(bucket)
          .createSignedUrl(storagePath, 600);
        if (!cancelled && signed?.signedUrl) setSignedFallbackUrl(signed.signedUrl);
        if (!cancelled) setLoading(false);
        return;
      }
      const pdfBlob = new Blob([data], { type: "application/pdf" });
      createdUrl = URL.createObjectURL(pdfBlob);
      setBlobUrl(createdUrl);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [bucket, storagePath, attempt]);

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
        style={{ height: typeof height === "number" ? `${height}px` : height }}
        className="bg-white"
      >
        {blobUrl ? (
          <iframe src={blobUrl} title={title} className="w-full h-full" style={{ border: 0 }} />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center text-sm text-muted-foreground">
            {loading ? (
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-muted border-t-[#04bcbc]" />
            ) : (
              <>
                <div>{error ?? "Preview unavailable"}</div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setAttempt((a) => a + 1)}
                    className="rounded-md border border-border px-3 py-1 text-[12px] font-semibold text-foreground hover:bg-muted"
                  >
                    Retry
                  </button>
                  {signedFallbackUrl && (
                    <a
                      href={signedFallbackUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#04bcbc] hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open signed URL
                    </a>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
