import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  ESTIMATE_STATUSES,
  ESTIMATE_STATUS_CONFIRM,
  ESTIMATE_STATUS_ORDER,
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

function rank(s: EstimateStatus): number {
  const i = ESTIMATE_STATUS_ORDER.indexOf(s);
  return i < 0 ? ESTIMATE_STATUS_ORDER.length + 1 : i;
}

function isBackward(current: EstimateStatus, target: EstimateStatus): boolean {
  // Moving to a strictly earlier stage in the forward pipeline.
  const ci = ESTIMATE_STATUS_ORDER.indexOf(current);
  const ti = ESTIMATE_STATUS_ORDER.indexOf(target);
  if (ti >= 0 && ci >= 0 && ti < ci) return true;
  // From a terminal (archived/lost) back into the pipeline counts as backward.
  if (ci < 0 && ti >= 0) return true;
  return false;
}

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
    if (target === current) return;
    const backward = isBackward(current, target);
    if (backward || ESTIMATE_STATUS_CONFIRM.has(target)) {
      setPending(target);
    } else {
      void apply(target);
    }
  }

  const otherStatuses = ESTIMATE_STATUSES.filter(
    (s) => s !== current && s !== next,
  ).sort((a, b) => rank(a) - rank(b));

  const backward = pending ? isBackward(current, pending) : false;
  const revertToDraft =
    pending === "draft" && current !== "draft";

  const dialogTitle = pending
    ? `Mark estimate as ${estimateStatusLabel(pending)}?`
    : "";

  let dialogBody: React.ReactNode = null;
  if (pending) {
    if (revertToDraft) {
      dialogBody = (
        <>
          This estimate was {estimateStatusLabel(current)}. As a draft, future
          edits will modify the current version <strong>in place</strong> — the{" "}
          {estimateStatusLabel(current)} state is not automatically preserved.
          To keep a frozen copy first, cancel and use New Version.
        </>
      );
    } else if (backward) {
      dialogBody = (
        <>
          Move this estimate back to {estimateStatusLabel(pending)}? Copy-on-write
          still protects the current version — further edits will fork a new
          minor version.
        </>
      );
    } else {
      dialogBody = (
        <>
          Further edits to this estimate will create a new minor version instead
          of overwriting the current one.
        </>
      );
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
      {otherStatuses.length > 0 && (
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
              {otherStatuses.map((s) => (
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
            <AlertDialogTitle>{dialogTitle}</AlertDialogTitle>
            <AlertDialogDescription>{dialogBody}</AlertDialogDescription>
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
