import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PdfPreview } from "@/components/valor/PdfPreview";
import { actionButtonClasses } from "@/components/valor/ActionButton";

export type FrameplanFile = {
  id: string;
  file_name: string | null;
  storage_path: string;
  mime_type: string | null;
  created_at: string | null;
};

export function isPdfFrameplan(f: FrameplanFile): boolean {
  if (f.mime_type && f.mime_type.toLowerCase() === "application/pdf") return true;
  const name = (f.file_name ?? f.storage_path ?? "").toLowerCase();
  return name.endsWith(".pdf");
}

export function useCustomerFrameplans(customerId: string) {
  const [frameplans, setFrameplans] = useState<FrameplanFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await supabase
        .from("customer_files")
        .select("id, file_name, storage_path, mime_type, created_at")
        .eq("customer_id", customerId)
        .eq("file_type", "frameplan")
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (res.error) {
        setError(res.error.message);
        setFrameplans([]);
        return;
      }
      setFrameplans(((res.data ?? []) as FrameplanFile[]).filter(isPdfFrameplan));
    })();
    return () => {
      cancelled = true;
    };
  }, [customerId]);
  return { frameplans, error };
}

/**
 * Reusable frameplan picker (list + PdfPreview). Extracted from the New
 * Contract wizard's Step 1 so the edit form can reuse it in a modal.
 */
export function FrameplanPicker({
  customerId,
  frameplans,
  frameplanId,
  onSelect,
  skipped,
  onSkip,
  previewHeight = 600,
}: {
  customerId: string;
  frameplans: FrameplanFile[] | null;
  frameplanId: string | null;
  onSelect: (id: string) => void;
  skipped?: boolean;
  onSkip?: () => void;
  previewHeight?: number;
}) {
  const selected = (frameplans ?? []).find((x) => x.id === frameplanId) ?? null;
  return (
    <section className="space-y-5">
      {frameplans === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : frameplans.length === 0 ? (
        <div className="rounded-md border border-dashed border-border p-6 text-center">
          <p className="text-sm text-muted-foreground mb-3">
            This customer has no frameplan PDFs.
          </p>
          {onSkip && (
            <button
              type="button"
              onClick={onSkip}
              className={actionButtonClasses(skipped ? "primary" : "secondary")}
            >
              {skipped ? "Skipping frameplan ✓" : "Skip — no frameplan"}
            </button>
          )}
          <div className="mt-3">
            <Link
              to="/customers/$customerId"
              params={{ customerId }}
              className="text-xs text-primary hover:underline"
            >
              Upload a frameplan on the customer page
            </Link>
          </div>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-border rounded-md border border-border bg-card">
            {frameplans.map((f) => {
              const isSel = f.id === frameplanId;
              return (
                <li key={f.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(f.id)}
                    className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors ${
                      isSel ? "bg-[rgba(4,188,188,0.10)]" : "hover:bg-muted/40"
                    }`}
                  >
                    <span
                      className={`inline-flex h-4 w-4 items-center justify-center rounded-full border ${
                        isSel ? "border-[#04bcbc] bg-[#04bcbc]" : "border-border"
                      }`}
                      aria-hidden
                    >
                      {isSel && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
                    </span>
                    <span className="flex-1 truncate text-sm text-foreground">
                      {f.file_name ?? f.storage_path.split("/").pop()}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {selected && (
            <PdfPreview
              storagePath={selected.storage_path}
              title={selected.file_name ?? "Frameplan"}
              height={previewHeight}
            />
          )}
        </>
      )}
    </section>
  );
}
