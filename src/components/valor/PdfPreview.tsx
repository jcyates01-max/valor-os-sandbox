import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Inline PDF preview backed by a Supabase Storage signed URL.
 * - Uses createSignedUrl (bucket is private) with a 600s expiry and inline disposition.
 * - Renders via <iframe> for broadest browser support.
 * - Always shows an "Open in new tab" link above the frame (also the fallback).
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
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setUrl(null);
    (async () => {
      const { data, error } = await supabase.storage
        .from(bucket)
        .createSignedUrl(storagePath, 600);
      if (cancelled) return;
      if (error || !data?.signedUrl) {
        setError(error?.message ?? "Could not sign preview URL");
        setLoading(false);
        return;
      }
      setUrl(data.signedUrl);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [bucket, storagePath]);

  return (
    <div className={className ?? "rounded-md border border-border overflow-hidden bg-white"}>
      <div className="flex items-center justify-between gap-3 border-b border-border bg-white px-3 py-2">
        <span className="truncate text-[12px] text-muted-foreground">{title}</span>
        {url ? (
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#04bcbc] hover:underline"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open in new tab
          </a>
        ) : (
          <span className="text-[12px] text-muted-foreground">
            {loading ? "Preparing…" : error ?? "Unavailable"}
          </span>
        )}
      </div>
      <div style={{ height: typeof height === "number" ? `${height}px` : height }} className="bg-white">
        {url ? (
          <iframe
            src={url}
            title={title}
            className="w-full h-full"
            style={{ border: 0 }}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            {loading ? (
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-muted border-t-[#04bcbc]" />
            ) : (
              error ?? "Preview unavailable"
            )}
          </div>
        )}
      </div>
    </div>
  );
}
