import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export type EstimateOption = {
  id: string;
  name: string | null;
  job_type: string | null;
  status: string | null;
  created_at: string | null;
};

export function useCustomerEstimates(customerId: string) {
  const [estimates, setEstimates] = useState<EstimateOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await supabase
        .from("estimates")
        .select("id, name, job_type, status, created_at")
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (res.error) {
        setError(res.error.message);
        setEstimates([]);
        return;
      }
      setEstimates((res.data ?? []) as EstimateOption[]);
    })();
    return () => {
      cancelled = true;
    };
  }, [customerId]);
  return { estimates, error };
}

/**
 * Reusable estimate picker (list + internal-view iframe preview).
 * Extracted from the New Contract wizard's Step 2.
 */
export function EstimatePicker({
  estimates,
  estimateId,
  onSelect,
  previewHeight = 700,
}: {
  estimates: EstimateOption[] | null;
  estimateId: string | null;
  onSelect: (id: string) => void;
  previewHeight?: number;
}) {
  return (
    <section className="space-y-5">
      {estimates === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : estimates.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          This customer has no estimates yet.
        </p>
      ) : (
        <>
          <ul className="divide-y divide-border rounded-md border border-border bg-card">
            {estimates.map((e) => {
              const selected = e.id === estimateId;
              const created = e.created_at
                ? new Date(e.created_at).toLocaleDateString()
                : "—";
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(e.id)}
                    className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors ${
                      selected ? "bg-[rgba(4,188,188,0.10)]" : "hover:bg-muted/40"
                    }`}
                  >
                    <span
                      className={`inline-flex h-4 w-4 items-center justify-center rounded-full border ${
                        selected ? "border-[#04bcbc] bg-[#04bcbc]" : "border-border"
                      }`}
                      aria-hidden
                    >
                      {selected && (
                        <Check className="h-3 w-3 text-white" strokeWidth={3} />
                      )}
                    </span>
                    <span className="flex-1 truncate text-sm text-foreground">
                      {e.name ?? "Untitled estimate"}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {e.job_type ?? "—"}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {e.status ?? "—"}
                    </span>
                    <span className="text-xs text-muted-foreground">{created}</span>
                  </button>
                </li>
              );
            })}
          </ul>

          {estimateId && (
            <div className="rounded-md border border-border overflow-hidden bg-white">
              <iframe
                title="Estimate preview"
                src={`/estimates/${estimateId}`}
                className="w-full"
                style={{ height: `${previewHeight}px`, border: "0" }}
              />
            </div>
          )}
        </>
      )}
    </section>
  );
}
