import { useEffect, useState } from "react";
import { FileText, Pencil, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  FrameplanPicker,
  useCustomerFrameplans,
} from "@/components/valor/pickers/FrameplanPicker";
import {
  EstimatePicker,
  type EstimateVersionSelection,
} from "@/components/valor/pickers/EstimatePicker";
import { cloneEstimateVersion } from "@/lib/cloneEstimateVersion";
import {
  switchContractEstimate,
  type SwitchContractEstimateResult,
} from "@/lib/switchContractEstimate";
import type { ContractRow, ContractType } from "@/components/valor/ContractPanel";

const labelCls =
  "text-[11px] font-sans font-semibold uppercase tracking-[0.08em] text-[var(--brand-muted)] mb-1 block";

export type EstimateSwitchPatch = Partial<
  Pick<
    ContractRow,
    | "estimate_id"
    | "grand_total"
    | "cost_amount"
    | "estimate_title"
    | "estimate_date"
    | "overhead_amount"
    | "profit_amount"
    | "profit_pct"
    | "appliance_price_total"
    | "appliance_cost_total"
    | "markup_override_pct"
    | "scope_description"
  >
>;


export function SourceDocumentsSection({
  customerId,
  contractId,
  contractType,
  overheadPct,
  frameplanFileId,
  estimateId,
  onFrameplanChange,
  onEstimateSwitched,
}: {
  customerId: string;
  contractId: string;
  contractType: ContractType;
  overheadPct: number | null;
  frameplanFileId: string | null;
  estimateId: string;
  onFrameplanChange: (id: string | null) => void;
  onEstimateSwitched: (patch: EstimateSwitchPatch) => void;
}) {
  const [currentFrameplanName, setCurrentFrameplanName] = useState<string | null>(null);
  const [currentEstimateName, setCurrentEstimateName] = useState<string | null>(null);
  const [frameplanModalOpen, setFrameplanModalOpen] = useState(false);
  const [estimateModalOpen, setEstimateModalOpen] = useState(false);
  const [handEditedNotice, setHandEditedNotice] = useState(false);


  useEffect(() => {
    let cancelled = false;
    if (!frameplanFileId) {
      setCurrentFrameplanName(null);
      return;
    }
    (async () => {
      const res = await supabase
        .from("customer_files")
        .select("file_name, storage_path")
        .eq("id", frameplanFileId)
        .maybeSingle();
      if (cancelled) return;
      if (!res.error && res.data) {
        const d = res.data as { file_name: string | null; storage_path: string };
        setCurrentFrameplanName(d.file_name ?? d.storage_path.split("/").pop() ?? null);
      } else {
        setCurrentFrameplanName(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [frameplanFileId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await supabase
        .from("estimates")
        .select("name")
        .eq("id", estimateId)
        .maybeSingle();
      if (cancelled) return;
      if (!res.error && res.data) {
        setCurrentEstimateName((res.data as { name: string | null }).name);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [estimateId]);

  return (
    <div>
      <h3 className="text-[13px] font-semibold text-[#111] mb-3">Source Documents</h3>
      {handEditedNotice && (
        <div className="mb-3 flex items-start justify-between gap-3 rounded-md border border-amber-400 bg-amber-50 px-3 py-2 text-[12px] text-[#111]">
          <span>Scope was written by hand — review it against the new estimate.</span>
          <button
            type="button"
            onClick={() => setHandEditedNotice(false)}
            className="rounded p-0.5 text-muted-foreground hover:bg-amber-100"
            aria-label="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      <div className="rounded-md border border-border bg-card divide-y divide-border">

        <div className="flex items-center gap-3 px-4 py-3">
          <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
          <div className="min-w-0 flex-1">
            <div className={labelCls}>Frameplan</div>
            <div className="truncate text-[13px] text-[#111]">
              {currentFrameplanName ?? (frameplanFileId ? "…" : "— No frameplan")}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFrameplanModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded border border-border bg-white px-2.5 py-1 text-[12px] font-semibold text-[#111] hover:bg-muted/50"
          >
            <Pencil className="h-3.5 w-3.5" />
            Change
          </button>
          {frameplanFileId && (
            <button
              type="button"
              onClick={() => onFrameplanChange(null)}
              className="inline-flex items-center rounded border border-border bg-white px-2.5 py-1 text-[12px] font-semibold text-destructive hover:bg-destructive/10"
            >
              Remove
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 px-4 py-3">
          <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
          <div className="min-w-0 flex-1">
            <div className={labelCls}>Linked estimate</div>
            <div className="truncate text-[13px] text-[#111]">
              {currentEstimateName ?? "…"}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setEstimateModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded border border-border bg-white px-2.5 py-1 text-[12px] font-semibold text-[#111] hover:bg-muted/50"
          >
            <Pencil className="h-3.5 w-3.5" />
            Change
          </button>
        </div>
      </div>

      {frameplanModalOpen && (
        <FrameplanPickerModal
          customerId={customerId}
          currentFrameplanId={frameplanFileId}
          onClose={() => setFrameplanModalOpen(false)}
          onSelect={(id) => {
            onFrameplanChange(id);
            setFrameplanModalOpen(false);
          }}
        />
      )}

      {estimateModalOpen && (
        <EstimatePickerModal
          customerId={customerId}
          currentEstimateId={estimateId}
          onClose={() => setEstimateModalOpen(false)}
          onConfirmSwitch={async (newId) => {
            const result = await switchContractEstimate({
              contractId,
              newEstimateId: newId,
              contractType,
              overheadPct,
            });
            const patch: EstimateSwitchPatch = {
              estimate_id: result.estimate_id,
              grand_total: result.grand_total,
              cost_amount: result.cost_amount,
              estimate_title: result.estimate_title,
              estimate_date: result.estimate_date,
              overhead_amount: result.overhead_amount,
              profit_amount: result.profit_amount,
              profit_pct: result.profit_pct,
              appliance_price_total: result.appliance_price_total,
              appliance_cost_total: result.appliance_cost_total,
              markup_override_pct: result.markup_override_pct,
              scope_description: result.scope_description,
            };
            onEstimateSwitched(patch);
            setHandEditedNotice(result.scope_hand_edited);
            setCurrentEstimateName(null); // force refetch on estimateId change
            setEstimateModalOpen(false);
            return result;
          }}

        />
      )}
    </div>
  );
}

function ModalShell({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-md border border-border bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <h4 className="font-display text-[15px] font-bold text-[#111]">{title}</h4>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-muted"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-auto p-5">{children}</div>
        <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/30 px-5 py-3">
          {footer}
        </div>
      </div>
    </div>
  );
}

function FrameplanPickerModal({
  customerId,
  currentFrameplanId,
  onClose,
  onSelect,
}: {
  customerId: string;
  currentFrameplanId: string | null;
  onClose: () => void;
  onSelect: (id: string) => void;
}) {
  const { frameplans, error } = useCustomerFrameplans(customerId);
  const [selectedId, setSelectedId] = useState<string | null>(currentFrameplanId);

  return (
    <ModalShell
      title="Change Frameplan"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-border bg-white px-3 py-1.5 text-[12px] font-semibold text-[#111] hover:bg-muted/50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!selectedId || selectedId === currentFrameplanId}
            onClick={() => selectedId && onSelect(selectedId)}
            className="rounded border border-[#04bcbc] bg-[#04bcbc] px-3 py-1.5 text-[12px] font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:border-border disabled:bg-neutral-100 disabled:text-neutral-500"
          >
            Use this frameplan
          </button>
        </>
      }
    >
      {error && (
        <p className="mb-3 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-[12px] text-destructive">
          {error}
        </p>
      )}
      <FrameplanPicker
        customerId={customerId}
        frameplans={frameplans}
        frameplanId={selectedId}
        onSelect={setSelectedId}
        previewHeight={480}
      />
    </ModalShell>
  );
}

function EstimatePickerModal({
  customerId,
  currentEstimateId,
  onClose,
  onConfirmSwitch,
}: {
  customerId: string;
  currentEstimateId: string;
  onClose: () => void;
  onConfirmSwitch: (newId: string) => Promise<SwitchContractEstimateResult>;
}) {
  const [selection, setSelection] = useState<EstimateVersionSelection | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [switchErr, setSwitchErr] = useState<string | null>(null);

  const isDifferentEstimate =
    selection != null && selection.estimateId !== currentEstimateId;
  const isPastVersion = selection != null && !selection.isCurrent;
  const isActionable = selection != null && (isDifferentEstimate || isPastVersion);

  async function handleConfirm() {
    if (!selection) return;
    setSwitching(true);
    setSwitchErr(null);
    try {
      // Promote a past version first — switchContractEstimate always reads the
      // current version, so promotion must happen before the snapshot call.
      if (!selection.isCurrent) {
        await cloneEstimateVersion(selection.estimateId, selection.jobId);
      }
      await onConfirmSwitch(selection.estimateId);
    } catch (e) {
      setSwitchErr((e as { message?: string }).message ?? "Failed to switch estimate.");
    } finally {
      setSwitching(false);
    }
  }

  return (
    <ModalShell
      title="Change Estimate"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={switching}
            className="rounded border border-border bg-white px-3 py-1.5 text-[12px] font-semibold text-[#111] hover:bg-muted/50 disabled:opacity-60"
          >
            Cancel
          </button>
          {!showConfirm ? (
            <button
              type="button"
              disabled={!isActionable}
              onClick={() => setShowConfirm(true)}
              className="rounded border border-[#04bcbc] bg-[#04bcbc] px-3 py-1.5 text-[12px] font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:border-border disabled:bg-neutral-100 disabled:text-neutral-500"
            >
              {isPastVersion ? "Use this version" : "Use this estimate"}
            </button>
          ) : (
            <button
              type="button"
              disabled={switching}
              onClick={() => void handleConfirm()}
              className="rounded border border-[#04bcbc] bg-[#04bcbc] px-3 py-1.5 text-[12px] font-semibold text-white hover:opacity-90 disabled:opacity-60"
            >
              {switching
                ? isPastVersion
                  ? "Promoting…"
                  : "Switching…"
                : isPastVersion
                  ? "Promote & switch"
                  : "Confirm switch"}
            </button>
          )}
        </>
      }
    >
      {showConfirm && selection && isPastVersion && (
        <div className="mb-4 rounded-md border border-amber-400 bg-amber-50 p-3 text-[12px] text-[#111]">
          <p className="font-semibold mb-1">Promote past version</p>
          <p>
            <span className="font-semibold">{selection.versionLabel}</span> will be copied
            forward as a new current version (
            <span className="font-semibold">{selection.nextVersionLabel}</span>), and the
            contract will use it. Past versions are never modified.
          </p>
        </div>
      )}
      {showConfirm && isActionable && (
        <div className="mb-4 rounded-md border border-amber-400 bg-amber-50 p-3 text-[12px] text-[#111]">
          <p className="font-semibold mb-1">Confirm estimate switch</p>
          <p>
            Switching the estimate refreshes this contract's snapshot: cost, grand
            total, appliance buckets, markup override, fee lines, the Exhibit A
            title/date, and scope (if not hand-edited). The draw schedule is NOT
            changed and may become unbalanced.
          </p>
          {switchErr && (
            <p className="mt-2 rounded border border-destructive/40 bg-destructive/10 p-2 text-destructive">
              {switchErr}
            </p>
          )}
        </div>
      )}
      <EstimatePicker
        customerId={customerId}
        selection={selection}
        onSelect={(sel) => {
          setSelection(sel);
          setShowConfirm(false);
          setSwitchErr(null);
        }}
        previewHeight={520}
      />
    </ModalShell>
  );
}
