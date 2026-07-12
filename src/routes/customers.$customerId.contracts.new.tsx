import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Home } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AuthGate } from "@/components/AuthGate";
import { PrimaryButton, SecondaryButton, TertiaryButton } from "@/components/valor/buttons";
import { actionButtonClasses } from "@/components/valor/ActionButton";
import { PdfPreview } from "@/components/valor/PdfPreview";
import {
  CONTRACT_TYPES,
  ContractForm,
  createContractForCustomer,
  type ContractFormHandle,
  type ContractRow,
  type ContractType,
} from "@/components/valor/ContractPanel";

export const Route = createFileRoute("/customers/$customerId/contracts/new")({
  head: () => ({ meta: [{ title: "New Contract — Valor Estimator" }] }),
  component: () => (
    <AuthGate>
      <NewContractWizard />
    </AuthGate>
  ),
});

type FrameplanFile = {
  id: string;
  file_name: string | null;
  storage_path: string;
  mime_type: string | null;
  created_at: string | null;
};

type EstimateOption = {
  id: string;
  name: string | null;
  job_type: string | null;
  status: string | null;
  created_at: string | null;
};

const STEPS = [
  { key: "frameplan", label: "Frameplan" },
  { key: "estimate", label: "Estimate" },
  { key: "build", label: "Build" },
] as const;

function isPdfFile(f: FrameplanFile): boolean {
  if (f.mime_type && f.mime_type.toLowerCase() === "application/pdf") return true;
  const name = (f.file_name ?? f.storage_path ?? "").toLowerCase();
  return name.endsWith(".pdf");
}

function NewContractWizard() {
  const { customerId } = Route.useParams();
  const navigate = useNavigate();

  const [step, setStep] = useState<0 | 1 | 2>(0);

  // Step 1 state
  const [frameplans, setFrameplans] = useState<FrameplanFile[] | null>(null);
  const [frameplanId, setFrameplanId] = useState<string | null>(null);
  const [frameplanSkipped, setFrameplanSkipped] = useState(false);
  const [frameplanPreviewUrl, setFrameplanPreviewUrl] = useState<string | null>(null);

  // Step 2 state
  const [estimates, setEstimates] = useState<EstimateOption[] | null>(null);
  const [estimateId, setEstimateId] = useState<string | null>(null);

  // Step 3 state
  const [contractType, setContractType] = useState<ContractType | null>(null);
  const [creating, setCreating] = useState(false);
  const [contract, setContract] = useState<ContractRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const formRef = useRef<ContractFormHandle | null>(null);

  // Load frameplan PDFs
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
      const rows = ((res.data ?? []) as FrameplanFile[]).filter(isPdfFile);
      setFrameplans(rows);
    })();
    return () => {
      cancelled = true;
    };
  }, [customerId]);

  // Load estimates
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

  // Sign frameplan preview URL when selected
  useEffect(() => {
    if (!frameplanId) {
      setFrameplanPreviewUrl(null);
      return;
    }
    const f = (frameplans ?? []).find((x) => x.id === frameplanId);
    if (!f) return;
    let cancelled = false;
    getCustomerFileUrl(f.storage_path)
      .then((u) => {
        if (!cancelled) setFrameplanPreviewUrl(u);
      })
      .catch(() => {
        if (!cancelled) setFrameplanPreviewUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [frameplanId, frameplans]);

  const canContinue = useMemo(() => {
    if (step === 0) return frameplanId !== null || frameplanSkipped;
    if (step === 1) return estimateId !== null;
    return contract !== null; // step 2: form present after create
  }, [step, frameplanId, frameplanSkipped, estimateId, contract]);

  async function ensureContractCreated(t: ContractType) {
    if (contract || !estimateId) return;
    setCreating(true);
    setError(null);
    try {
      const row = await createContractForCustomer({
        customerId,
        estimateId,
        contractType: t,
      });
      // Attach frameplan file id when selected
      if (frameplanId) {
        const upd = await supabase
          .from("contracts")
          .update({ frameplan_file_id: frameplanId })
          .eq("id", row.id)
          .select("*")
          .single();
        if (!upd.error && upd.data) {
          setContract(upd.data as unknown as ContractRow);
        } else {
          setContract(row);
        }
      } else {
        setContract(row);
      }
    } catch (e) {
      setError((e as { message?: string }).message ?? "Failed to create contract.");
    } finally {
      setCreating(false);
    }
  }

  function onSelectType(t: ContractType) {
    setContractType(t);
    void ensureContractCreated(t);
  }

  async function onContinue() {
    if (!canContinue) return;
    if (step === 0) {
      setStep(1);
      return;
    }
    if (step === 1) {
      setStep(2);
      return;
    }
    // step 2: save form and go to details
    if (!contract) return;
    setSaving(true);
    try {
      const ok = await formRef.current?.save();
      if (ok) {
        navigate({
          to: "/customers/$customerId/contracts/$contractId",
          params: { customerId, contractId: contract.id },
        });
      }
    } finally {
      setSaving(false);
    }
  }

  function onBack() {
    if (step === 0) return;
    setStep((s) => (s === 2 ? 1 : 0));
  }

  function onCancel() {
    navigate({ to: "/customers/$customerId", params: { customerId } });
  }

  const activeIndex = step;
  const isLast = step === 2;
  const isFirst = step === 0;
  const fillPct = STEPS.length > 1 ? (activeIndex / (STEPS.length - 1)) * 100 : 0;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--brand-bg)]">
      {/* Top bar */}
      <header className="w-full bg-black text-white">
        <div className="mx-auto max-w-6xl px-6 h-12 flex items-center gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm text-white/80 hover:text-white transition-colors"
          >
            <Home className="h-4 w-4" />
            Home
          </Link>
          <span className="font-display font-bold tracking-[0.08em] text-[16px]">VALOR</span>
          <span className="ml-2 text-sm text-white/80">New Contract</span>
        </div>
      </header>

      {/* Stepper */}
      <div className="w-full bg-white border-b border-[var(--brand-border)]">
        <div className="mx-auto max-w-6xl px-6 py-5">
          <Stepper activeIndex={activeIndex} fillPct={fillPct} />
        </div>
      </div>

      {/* Step content */}
      <main className="flex-1">
        <div className="mx-auto max-w-6xl px-6 py-10">
          {error && (
            <p className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-[13px] text-destructive">
              {error}
            </p>
          )}

          {step === 0 && (
            <StepFrameplan
              customerId={customerId}
              frameplans={frameplans}
              frameplanId={frameplanId}
              onSelect={(id) => {
                setFrameplanId(id);
                setFrameplanSkipped(false);
              }}
              skipped={frameplanSkipped}
              onSkip={() => {
                setFrameplanId(null);
                setFrameplanSkipped(true);
              }}
              previewUrl={frameplanPreviewUrl}
            />
          )}

          {step === 1 && (
            <StepEstimate
              estimates={estimates}
              estimateId={estimateId}
              onSelect={setEstimateId}
            />
          )}

          {step === 2 && (
            <StepBuild
              contract={contract}
              contractType={contractType}
              creating={creating}
              onSelectType={onSelectType}
              formRef={formRef}
              onSavedRow={setContract}
            />
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full bg-white border-t border-[var(--brand-border)]">
        <div className="mx-auto max-w-6xl px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <TertiaryButton type="button" onClick={onCancel} disabled={saving || creating}>
              Cancel
            </TertiaryButton>
          </div>
          <div className="flex items-center gap-3">
            <SecondaryButton type="button" onClick={onBack} disabled={isFirst || saving || creating}>
              Back
            </SecondaryButton>
            <PrimaryButton
              type="button"
              onClick={onContinue}
              disabled={!canContinue || saving || creating}
              trailingArrow={!isLast}
            >
              {isLast ? (saving ? "Saving…" : "Save & Finish") : "Continue"}
            </PrimaryButton>
          </div>
        </div>
      </footer>
    </div>
  );
}

function Stepper({ activeIndex, fillPct }: { activeIndex: number; fillPct: number }) {
  return (
    <div className="relative">
      <div className="absolute left-0 right-0 top-[14px] h-[2px] bg-[var(--brand-border)]" aria-hidden>
        <div
          className="h-full bg-[#04bcbc] transition-[width] duration-200 ease-out"
          style={{ width: `${fillPct}%` }}
        />
      </div>
      <ol className="relative grid grid-cols-3">
        {STEPS.map((step, i) => {
          const isComplete = i < activeIndex;
          const isActive = i === activeIndex;
          const dotColor =
            isActive || isComplete
              ? "bg-[#04bcbc] text-white"
              : "bg-white text-[#8a9090] border border-[var(--brand-border)]";
          const labelColor = isActive
            ? "text-[#04bcbc]"
            : isComplete
              ? "text-[#111]"
              : "text-[#8a9090]";
          const align = i === 0 ? "items-start" : i === STEPS.length - 1 ? "items-end" : "items-center";
          return (
            <li key={step.key} className={`flex flex-col ${align} gap-2`}>
              <span
                className={`relative z-10 inline-flex h-[28px] w-[28px] items-center justify-center rounded-full text-[12px] font-sans font-semibold transition-colors duration-200 ${dotColor}`}
              >
                {isComplete ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
              </span>
              <span
                className={`font-sans font-semibold uppercase tracking-[0.5px] text-[12px] transition-colors duration-200 ${labelColor}`}
              >
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function StepFrameplan({
  customerId,
  frameplans,
  frameplanId,
  onSelect,
  skipped,
  onSkip,
  previewUrl,
}: {
  customerId: string;
  frameplans: FrameplanFile[] | null;
  frameplanId: string | null;
  onSelect: (id: string) => void;
  skipped: boolean;
  onSkip: () => void;
  previewUrl: string | null;
}) {
  return (
    <section className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold text-[#111]">Select a Frameplan</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Choose the frameplan PDF this contract references.
        </p>
      </div>

      {frameplans === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : frameplans.length === 0 ? (
        <div className="rounded-md border border-dashed border-border p-6 text-center">
          <p className="text-sm text-muted-foreground mb-3">
            This customer has no frameplan PDFs.
          </p>
          <button
            type="button"
            onClick={onSkip}
            className={actionButtonClasses(skipped ? "primary" : "secondary")}
          >
            {skipped ? "Skipping frameplan ✓" : "Skip — no frameplan"}
          </button>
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
              const selected = f.id === frameplanId;
              return (
                <li key={f.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(f.id)}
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
                      {selected && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
                    </span>
                    <span className="flex-1 truncate text-sm text-foreground">
                      {f.file_name ?? f.storage_path.split("/").pop()}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {previewUrl && (
            <div className="rounded-md border border-border overflow-hidden bg-white">
              <object
                data={previewUrl}
                type="application/pdf"
                className="w-full"
                style={{ height: "600px" }}
              >
                <div className="p-4 text-sm">
                  Preview not available in this browser.{" "}
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary hover:underline"
                  >
                    Open PDF
                  </a>
                </div>
              </object>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function StepEstimate({
  estimates,
  estimateId,
  onSelect,
}: {
  estimates: EstimateOption[] | null;
  estimateId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <section className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold text-[#111]">Select an Estimate</h2>
        <p className="text-sm text-muted-foreground mt-1">
          The contract will be tied to this estimate.
        </p>
      </div>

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
              const created = e.created_at ? new Date(e.created_at).toLocaleDateString() : "—";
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
                      {selected && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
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
                style={{ height: "700px", border: "0" }}
              />
            </div>
          )}
        </>
      )}
    </section>
  );
}

function StepBuild({
  contract,
  contractType,
  creating,
  onSelectType,
  formRef,
  onSavedRow,
}: {
  contract: ContractRow | null;
  contractType: ContractType | null;
  creating: boolean;
  onSelectType: (t: ContractType) => void;
  formRef: React.MutableRefObject<ContractFormHandle | null>;
  onSavedRow: (r: ContractRow) => void;
}) {
  return (
    <section className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-[#111]">Build the Contract</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Pick a contract type — the form is prefilled from the estimate and business settings.
        </p>
      </div>

      <div>
        <label className="text-[11px] font-sans font-semibold uppercase tracking-[0.08em] text-[var(--brand-muted)] mb-2 block">
          Contract type
        </label>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {CONTRACT_TYPES.map((t) => {
            const selected = contractType === t.value;
            const disabled = contract !== null && !selected;
            return (
              <button
                key={t.value}
                type="button"
                onClick={() => !contract && onSelectType(t.value)}
                disabled={disabled || creating}
                className={`rounded-md border p-4 text-left transition-colors ${
                  selected
                    ? "border-[#04bcbc] bg-[rgba(4,188,188,0.10)]"
                    : "border-border bg-white hover:bg-muted/40"
                } ${disabled ? "opacity-60 cursor-not-allowed" : ""}`}
              >
                <div className="text-[13px] font-semibold text-[#111]">{t.label}</div>
              </button>
            );
          })}
        </div>
      </div>

      {creating && <p className="text-sm text-muted-foreground">Creating contract…</p>}

      {contract && (
        <ContractForm
          ref={formRef}
          initial={contract}
          onSaved={onSavedRow}
          hideSaveButton
        />
      )}
    </section>
  );
}
