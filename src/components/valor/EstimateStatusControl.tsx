import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  ESTIMATE_STATUS_CONFIRM,
  ESTIMATE_STATUS_TERMINAL,
  nextEstimateStatus,
  updateEstimateStatus,
  type EstimateStatus,
} from "@/lib/estimateStatus";
import { estimateStatusLabel } from "@/lib/customer-stage";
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

export function EstimateStatusControl({
  estimateId,
  status,
  onChanged,
}: {
  estimateId: string;
  status: string | null | undefined;
  onChanged: (next: EstimateStatus, changedAt: string | null) => void;
}) {
  const current = String(status ?? "draft").toLowerCase() as EstimateStatus;
  const next = nextEstimateStatus(current);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<EstimateStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;
    function onDoc(e: MouseEvent) {
      if (!moreRef.current) return;
      if (!moreRef.current.contains(e.target as Node)) setMoreOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [moreOpen]);

  async function apply(target: EstimateStatus) {
    setBusy(true);
    setError(null);
    try {
      const res = await updateEstimateStatus(estimateId, target);
      onChanged(target, res.status_changed_at);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setPending(null);
    }
  }

  function request(target: EstimateStatus) {
    setMoreOpen(false);
    if (ESTIMATE_STATUS_CONFIRM.has(target)) {
      setPending(target);
    } else {
      void apply(target);
    }
  }

  return (
    <div className="flex items-center gap-2">
      {next && (
        <button
          type="button"
          disabled={busy}
          onClick={() => request(next)}
          className={actionButtonClasses("primary")}
        >
          {busy ? "Updating…" : `Mark ${estimateStatusLabel(next)}`}
        </button>
      )}
      {ESTIMATE_STATUS_TERMINAL.length > 0 && (
        <div className="relative" ref={moreRef}>
          <button
            type="button"
            disabled={busy}
            onClick={() => setMoreOpen((o) => !o)}
            className={actionButtonClasses("secondary")}
          >
            More
            <ChevronDown className="h-4 w-4" strokeWidth={3} />
          </button>
          {moreOpen && (
            <div className="absolute right-0 z-20 mt-1 min-w-[10rem] rounded-md border border-border bg-white shadow-md">
              {ESTIMATE_STATUS_TERMINAL.filter((s) => s !== current).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => request(s)}
                  className="block w-full px-3 py-2 text-left text-[13px] hover:bg-muted/60"
                >
                  Mark {estimateStatusLabel(s)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {error && <span className="text-[12px] text-destructive">{error}</span>}

      <AlertDialog open={pending !== null} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Mark estimate as {pending ? estimateStatusLabel(pending) : ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Further edits to this estimate will create a new minor version instead
              of overwriting the current one.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                if (pending) void apply(pending);
              }}
            >
              {busy ? "Updating…" : "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
