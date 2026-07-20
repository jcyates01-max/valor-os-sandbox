import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

import { useNavigate } from "@tanstack/react-router";
import { Copy, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { duplicateEstimate } from "@/lib/duplicateEstimate";
import { suggestEstimateName, uniqueEstimateName } from "@/lib/estimateName";
import { JOB_TYPE_LABEL } from "@/lib/job-type";
import { actionButtonClasses } from "@/components/valor/ActionButton";

type CustomerOpt = { id: string; full_name: string | null };

export function DuplicateEstimateButton({
  estimateId,
  jobType,
  defaultCustomerId,
  compact,
}: {
  estimateId: string;
  jobType: string | null;
  defaultCustomerId: string | null;
  compact?: boolean;
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [customers, setCustomers] = useState<CustomerOpt[] | null>(null);
  const [targetCustomerId, setTargetCustomerId] = useState<string>(defaultCustomerId ?? "");
  const [name, setName] = useState("");
  const [nameDirty, setNameDirty] = useState(false);
  const [suggestion, setSuggestion] = useState("");
  const [suggesting, setSuggesting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open || customers !== null) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("customers")
        .select("id, full_name")
        .order("full_name");
      if (cancelled) return;
      setCustomers((data ?? []) as CustomerOpt[]);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, customers]);

  // Recompute the auto name whenever target customer / job type changes,
  // through the SAME suggest + uniqueEstimateName path used at creation.
  useEffect(() => {
    if (!open) return;
    if (!targetCustomerId || !customers) return;
    const cust = customers.find((c) => c.id === targetCustomerId);
    const base = suggestEstimateName(cust?.full_name ?? null, jobType);
    if (!base) {
      setSuggestion("");
      if (!nameDirty) setName("");
      return;
    }
    setSuggesting(true);
    let cancelled = false;
    uniqueEstimateName(base, null, { customerId: targetCustomerId, jobType })
      .then((unique) => {
        if (cancelled) return;
        setSuggestion(unique);
        if (!nameDirty) setName(unique);
      })
      .finally(() => {
        if (!cancelled) setSuggesting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, targetCustomerId, customers, jobType, nameDirty]);

  const jobTypeLabel =
    jobType === null || jobType === "Other"
      ? "Project"
      : JOB_TYPE_LABEL[jobType] ?? jobType;

  async function onConfirm() {
    if (busy) return;
    if (!targetCustomerId) {
      setErr("Pick a target customer.");
      return;
    }
    if (!name.trim()) {
      setErr("Estimate name is required.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const { newEstimateId } = await duplicateEstimate({
        sourceEstimateId: estimateId,
        targetCustomerId,
        name,
      });
      navigate({ to: "/estimates/$estimateId", params: { estimateId: newEstimateId } });
    } catch (e) {
      const m = e as { message?: string };
      setErr(m.message ?? "Failed to duplicate estimate.");
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          compact
            ? "rounded p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            : actionButtonClasses("secondary"),
        )}
        aria-label={compact ? "Duplicate estimate" : undefined}
      >
        <Copy className="h-4 w-4" strokeWidth={3} />
        {!compact && "Duplicate"}
      </button>


      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-md border border-[var(--brand-border)] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[var(--brand-border)] px-5 py-3">
              <h4 className="font-display text-[15px] font-bold text-[#111]">Duplicate estimate</h4>
              <button
                type="button"
                onClick={() => !busy && setOpen(false)}
                className="rounded p-1 text-muted-foreground hover:bg-muted"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 px-5 py-4">
              <div>
                <label className="mb-1 block text-[11px] font-sans font-semibold uppercase tracking-[0.08em] text-[var(--brand-muted)]">
                  Target customer
                </label>
                <select
                  value={targetCustomerId}
                  onChange={(e) => {
                    setTargetCustomerId(e.target.value);
                    setNameDirty(false);
                  }}
                  disabled={busy || customers === null}
                  className="h-9 w-full rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
                >
                  {customers === null && <option>Loading…</option>}
                  {customers !== null && (
                    <>
                      <option value="">Select a customer…</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.full_name ?? "(unnamed)"}
                        </option>
                      ))}
                    </>
                  )}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-sans font-semibold uppercase tracking-[0.08em] text-[var(--brand-muted)]">
                  Project type
                </label>
                <input
                  type="text"
                  readOnly
                  value={jobTypeLabel}
                  className="h-9 w-full rounded-[4px] border border-[var(--brand-border)] bg-neutral-50 px-3 text-[14px] text-[#111]"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-sans font-semibold uppercase tracking-[0.08em] text-[var(--brand-muted)]">
                  New estimate name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setNameDirty(true);
                  }}
                  disabled={busy}
                  className="h-9 w-full rounded-[4px] border border-[var(--brand-border)] bg-white px-3 text-[14px]"
                />
                <p className="mt-1 text-[11px] text-[var(--brand-muted)]">
                  Auto-generated: {suggesting ? "…" : suggestion || "—"}
                </p>
              </div>

              {err && (
                <p className="rounded border border-destructive/40 bg-destructive/10 p-2 text-[12px] text-destructive">
                  {err}
                </p>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-[var(--brand-border)] bg-muted/30 px-5 py-3">
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={busy}
                className="rounded border border-[var(--brand-border)] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#111] hover:bg-muted/50 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void onConfirm()}
                disabled={busy || !targetCustomerId || !name.trim()}
                className="rounded border border-[#04bcbc] bg-[#04bcbc] px-3 py-1.5 text-[12px] font-semibold text-white hover:opacity-90 disabled:opacity-60"
              >
                {busy ? "Duplicating…" : "Duplicate"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
