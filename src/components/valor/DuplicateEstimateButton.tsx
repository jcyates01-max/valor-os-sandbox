import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { duplicateEstimate } from "@/lib/duplicateEstimate";
import { suggestEstimateName, uniqueEstimateName } from "@/lib/estimateName";
import { JOB_TYPE_LABEL } from "@/lib/job-type";
import { actionButtonClasses } from "@/components/valor/ActionButton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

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
    <AlertDialog open={open} onOpenChange={(next) => {
      if (!busy) setOpen(next);
    }}>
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

      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Duplicate estimate</AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogDescription asChild>
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium">
                Target customer
              </label>
              <select
                value={targetCustomerId}
                onChange={(e) => {
                  setTargetCustomerId(e.target.value);
                  setNameDirty(false);
                }}
                disabled={busy || customers === null}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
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
              <label className="mb-1 block text-sm font-medium">
                Project type
              </label>
              <input
                type="text"
                readOnly
                value={jobTypeLabel}
                className="h-9 w-full rounded-md border border-input bg-muted px-3 text-sm text-foreground"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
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
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Auto-generated: {suggesting ? "…" : suggestion || "—"}
              </p>
            </div>

            {err && (
              <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
                {err}
              </p>
            )}
          </div>
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy} onClick={() => setOpen(false)}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={busy || !targetCustomerId || !name.trim()}
            onClick={(e) => {
              e.preventDefault();
              void onConfirm();
            }}
            className="bg-primary text-primary-foreground hover:bg-primary/90"
          >
            {busy ? "Duplicating…" : "Duplicate"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
