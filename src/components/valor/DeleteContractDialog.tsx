import { useEffect, useState } from "react";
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
import {
  CONTRACT_TYPE_LABEL,
  type ContractType,
} from "@/components/valor/ContractPanel";
import {
  deleteContractCascade,
  fetchContractPdfCount,
} from "@/lib/deleteContract";

export type PendingContractDelete = {
  id: string;
  contract_type: ContractType;
  status: string | null;
  estimate_name: string | null;
};

const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  sent: "Sent",
  approved: "Approved",
};

export function DeleteContractDialog({
  pending,
  onClose,
  onDeleted,
}: {
  pending: PendingContractDelete | null;
  onClose: () => void;
  onDeleted: (id: string) => void;
}) {
  const [pdfCount, setPdfCount] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pending) {
      setPdfCount(null);
      setError(null);
      return;
    }
    let cancelled = false;
    fetchContractPdfCount(pending.id)
      .then((c) => {
        if (!cancelled) setPdfCount(c);
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
          setPdfCount(0);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pending]);

  async function handleConfirm() {
    if (!pending) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteContractCascade(pending.id);
      onDeleted(pending.id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setDeleting(false);
    }
  }

  const status = (pending?.status ?? "draft").toLowerCase();
  const stronger = status === "sent" || status === "approved";

  return (
    <AlertDialog
      open={pending !== null}
      onOpenChange={(open) => {
        if (!open && !deleting) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this contract?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2 text-sm">
              {pending && (
                <ul className="rounded-md border border-border bg-muted/30 p-3 text-xs space-y-1">
                  <li>
                    <span className="font-semibold">Type:</span>{" "}
                    {CONTRACT_TYPE_LABEL[pending.contract_type] ?? pending.contract_type}
                  </li>
                  <li>
                    <span className="font-semibold">Status:</span>{" "}
                    {STATUS_LABEL[status] ?? status}
                  </li>
                  <li>
                    <span className="font-semibold">Linked estimate:</span>{" "}
                    {pending.estimate_name ?? "—"}
                  </li>
                  <li>
                    <span className="font-semibold">Generated PDFs to delete:</span>{" "}
                    {pdfCount == null ? "…" : pdfCount}
                  </li>
                </ul>
              )}
              {stronger && (
                <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs font-semibold text-destructive">
                  This contract was marked {status.toUpperCase()}. Deleting removes
                  the record permanently.
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                This action cannot be undone.
              </p>
              {error && (
                <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
                  {error}
                </p>
              )}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={deleting || pdfCount === null}
            onClick={(ev) => {
              ev.preventDefault();
              void handleConfirm();
            }}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {deleting ? "Deleting…" : "Delete contract"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
