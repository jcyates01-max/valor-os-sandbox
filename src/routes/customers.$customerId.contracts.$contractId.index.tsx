import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, FileText, Pencil, Send, Trash2, X } from "lucide-react";
import {
  DeleteContractDialog,
  type PendingContractDelete,
} from "@/components/valor/DeleteContractDialog";
import { DistributeVendorsDialog } from "@/components/valor/DistributeVendorsDialog";
import { supabase } from "@/integrations/supabase/client";
import { AuthGate } from "@/components/AuthGate";
import { ActionLink, actionButtonClasses } from "@/components/valor/ActionButton";
import { PdfPreview } from "@/components/valor/PdfPreview";
import {
  CONTRACT_TYPE_LABEL,
  type ContractRow,
  type ContractStatus,
} from "@/components/valor/ContractPanel";
import { DrawSchedule, FeeLines } from "@/components/valor/ContractExtras";
import { ContractPdfDownloadLoader } from "@/components/valor/contract-pdf/ContractPdfDownloadLoader";
import { ContractPackageDownloadLoader } from "@/components/valor/contract-pdf/ContractPackageDownloadLoader";
import {
  GeneratedContractPdfs,
  type GeneratedPdfRow,
} from "@/components/valor/contract-pdf/GeneratedContractPdfs";
import type { ContractDrawLine } from "@/components/valor/contract-pdf/ContractDocument";


type FrameplanRef = {
  id: string;
  file_name: string | null;
  storage_path: string;
  mime_type: string | null;
};


export const Route = createFileRoute("/customers/$customerId/contracts/$contractId/")({
  head: () => ({ meta: [{ title: "Contract — Valor Estimator" }] }),
  component: () => (
    <AuthGate>
      <ContractDetailPage />
    </AuthGate>
  ),
});

const STATUS_ORDER: ContractStatus[] = ["draft", "sent", "approved"];
const STATUS_LABEL: Record<ContractStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  approved: "Approved",
};

function StatusBadge({ status }: { status: ContractStatus }) {
  const bg =
    status === "approved"
      ? "bg-green-100 text-green-800"
      : status === "sent"
        ? "bg-blue-100 text-blue-800"
        : "bg-gray-100 text-gray-800";
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${bg}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}

function fmt(v: unknown): string {
  if (v == null || v === "") return "—";
  return String(v);
}
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
function fmtMoney(v: number | null): string {
  return v == null ? "—" : usd.format(Number(v));
}

function ContractDetailPage() {
  const { customerId, contractId } = Route.useParams();
  const navigate = useNavigate();
  const [pendingContractDelete, setPendingContractDelete] =
    useState<PendingContractDelete | null>(null);
  const [distributeOpen, setDistributeOpen] = useState(false);
  const [row, setRow] = useState<(ContractRow & { frameplan_file_id: string | null }) | null>(null);
  const [estimateName, setEstimateName] = useState<string | null>(null);
  const [frameplan, setFrameplan] = useState<FrameplanRef | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [previewMode, setPreviewMode] = useState<"frameplan" | "estimate" | null>(null);
  const [customerName, setCustomerName] = useState<string>("");
  const [estimateJobType, setEstimateJobType] = useState<string | null>(null);
  const [sourceVersionLabel, setSourceVersionLabel] = useState<string | null>(null);
  const [draws, setDraws] = useState<ContractDrawLine[]>([]);
  const [pdfRefreshKey, setPdfRefreshKey] = useState(0);
  const [previewPdf, setPreviewPdf] = useState<GeneratedPdfRow | null>(null);

  async function load() {
    setLoading(true);
    const res = await supabase
      .from("contracts")
      .select("*, estimates(name, job_type)")
      .eq("id", contractId)
      .maybeSingle();
    if (res.error) {
      setError(res.error.message);
      setLoading(false);
      return;
    }
    if (!res.data) {
      setError("Contract not found.");
      setLoading(false);
      return;
    }
    const data = res.data as unknown as ContractRow & {
      frameplan_file_id: string | null;
      estimates: { name: string | null; job_type: string | null } | null;
    };
    setRow(data);
    setEstimateName(data.estimates?.name ?? null);
    setEstimateJobType(data.estimates?.job_type ?? null);
    if (data.frameplan_file_id) {
      const fp = await supabase
        .from("customer_files")
        .select("id, file_name, storage_path, mime_type")
        .eq("id", data.frameplan_file_id)
        .maybeSingle();
      if (!fp.error && fp.data) setFrameplan(fp.data as unknown as FrameplanRef);
    } else {
      setFrameplan(null);
    }

    // Version label of the snapshotted jobs row, derived the same way as
    // the Versions history: order jobs by created_at asc; idx 0 = "V{major}",
    // subsequent = "V{major}.{idx}"; major from a trailing " V{n}" token in
    // the estimate name (default 1).
    setSourceVersionLabel(null);
    if (data.source_job_id && data.estimate_id) {
      const jobsRes = await supabase
        .from("jobs")
        .select("id, created_at")
        .eq("estimate_id", data.estimate_id)
        .order("created_at", { ascending: true });
      if (!jobsRes.error && jobsRes.data) {
        const rows = jobsRes.data as Array<{ id: string; created_at: string }>;
        const idx = rows.findIndex((j) => j.id === data.source_job_id);
        if (idx >= 0) {
          const name = data.estimates?.name ?? null;
          const m = name?.match(/\sV(\d+)(?:\.\d+)?(?=\s|$)/);
          const major = m ? Number(m[1]) || 1 : 1;
          setSourceVersionLabel(idx === 0 ? `V${major}` : `V${major}.${idx}`);
        }
      }
    }
    // Customer name for PDF filename
    if (data.customer_id) {
      const cr = await supabase
        .from("customers")
        .select("full_name")
        .eq("id", data.customer_id)
        .maybeSingle();
      setCustomerName(
        (cr.data as { full_name: string | null } | null)?.full_name ?? "",
      );
    }
    // Contract draws
    const dr = await supabase
      .from("contract_draws")
      .select("label, amount, sort_order")
      .eq("contract_id", contractId)
      .order("sort_order", { ascending: true });
    if (!dr.error) {
      setDraws(
        ((dr.data ?? []) as Array<{
          label: string;
          amount: number | null;
          sort_order: number;
        }>).map((r) => ({
          label: r.label,
          amount: r.amount == null ? null : Number(r.amount),
          sort_order: r.sort_order,
        })),
      );
    }
    setLoading(false);
  }


  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contractId]);



  useEffect(() => {
    if (previewMode === null) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setPreviewMode(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewMode]);


  async function advanceStatus() {
    if (!row) return;
    const current = (row.status ?? "draft") as ContractStatus;
    const idx = STATUS_ORDER.indexOf(current);
    if (idx < 0 || idx >= STATUS_ORDER.length - 1) return;
    const next = STATUS_ORDER[idx + 1];
    setBusy(true);
    setError(null);
    const res = await supabase
      .from("contracts")
      .update({ status: next, status_changed_at: new Date().toISOString() })
      .eq("id", row.id)
      .select("*")
      .single();
    setBusy(false);
    if (res.error) setError(res.error.message);
    else setRow({ ...(res.data as unknown as ContractRow & { frameplan_file_id: string | null }) });
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-8">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </main>
    );
  }

  if (error || !row) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-8">
        <p className="text-sm text-muted-foreground">{error ?? "Contract not found."}</p>
        <Link to="/customers/$customerId" params={{ customerId }} className="mt-4 inline-block text-sm text-primary hover:underline">
          ← Back to customer
        </Link>
      </main>
    );
  }

  const status = (row.status ?? "draft") as ContractStatus;
  const isDraft = status === "draft";
  const isCPM = row.contract_type === "cost_plus_management";
  const isLumpSum = row.contract_type === "lump_sum";
  const isCostPlusish = row.contract_type === "cost_plus" || isCPM;
  const typeLabel = CONTRACT_TYPE_LABEL[row.contract_type];
  const nextStatus = STATUS_ORDER[STATUS_ORDER.indexOf(status) + 1];

  return (
    <main className="mx-auto max-w-3xl px-6 py-8">
      <div className="mb-4 flex items-center justify-between gap-3">
        <ActionLink to="/customers/$customerId" params={{ customerId }} variant="secondary">
          <ArrowLeft className="h-4 w-4" strokeWidth={3} />
          Back to customer
        </ActionLink>
        <div className="flex items-center gap-2">
          {isDraft && (
            <ActionLink
              to="/customers/$customerId/contracts/$contractId/edit"
              params={{ customerId, contractId: row.id }}
              variant="primary"
            >
              <Pencil className="h-4 w-4" strokeWidth={3} />
              Edit
            </ActionLink>
          )}
          {status === "approved" && (
            <button
              type="button"
              onClick={() => setDistributeOpen(true)}
              className={actionButtonClasses("primary")}
            >
              <Send className="h-4 w-4" strokeWidth={3} />
              Distribute to Vendors
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              setPendingContractDelete({
                id: row.id,
                contract_type: row.contract_type,
                status: row.status,
                estimate_name: estimateName ?? row.estimate_title ?? null,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-destructive hover:bg-destructive/10 transition-colors"
          >
            <Trash2 className="h-4 w-4" strokeWidth={3} />
            Delete
          </button>
        </div>
      </div>

      <div className="mb-6 flex items-center gap-3">
        <h1
          className="font-display text-2xl font-bold"
          style={{ color: "#111111", fontWeight: 700 }}
        >
          Contract — {typeLabel}
        </h1>
        <StatusBadge status={status} />
      </div>

      <section className="rounded-[6px] border border-[var(--brand-border)] bg-white p-6 shadow-[var(--shadow-card)] space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-wide text-[var(--brand-muted)]">Status</p>
            <p className="text-[14px] font-semibold text-[#111]">{STATUS_LABEL[status]}</p>
            {row.status_changed_at && (
              <p className="text-[11px] text-[var(--brand-muted)] mt-1">
                Changed {new Date(row.status_changed_at).toLocaleString()}
              </p>
            )}
          </div>
          {nextStatus && (
            <button
              type="button"
              disabled={busy}
              onClick={advanceStatus}
              className={actionButtonClasses("primary")}
            >
              {busy ? "Updating…" : `Mark ${STATUS_LABEL[nextStatus]}`}
            </button>
          )}
        </div>

        <div>
          <h3 className="text-[13px] font-semibold text-[#111] mb-3 border-b border-[var(--brand-border)] pb-2">
            Source Documents
          </h3>
          <ul className="divide-y divide-border rounded-md border border-border bg-card">
            {frameplan && (
              <li>
                <button
                  type="button"
                  onClick={() => setPreviewMode("frameplan")}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/40 transition-colors"
                >
                  <FileText className="h-4 w-4 text-muted-foreground" />
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--brand-muted)] w-[90px] shrink-0">
                    Frameplan
                  </span>
                  <span className="flex-1 truncate text-[13px] text-[#111]">
                    {frameplan.file_name ?? frameplan.storage_path.split("/").pop()}
                  </span>
                </button>
              </li>
            )}
            <li>
              <button
                type="button"
                onClick={() => setPreviewMode("estimate")}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/40 transition-colors"
              >
                <FileText className="h-4 w-4 text-muted-foreground" />
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--brand-muted)] w-[90px] shrink-0">
                  Estimate
                </span>
                <span className="flex-1 truncate text-[13px] text-[#111]">
                  {estimateName ?? row.estimate_title ?? "View estimate"}
                  {sourceVersionLabel && (
                    <span className="ml-1 text-[var(--brand-muted)]">
                      — {sourceVersionLabel}
                    </span>
                  )}
                </span>
              </button>
            </li>
          </ul>
        </div>


        <Group title="Parties & Property">
          <Field label="Execution date" value={fmt(row.execution_date)} />
          <Field label="County" value={fmt(row.county)} />
          <Field label="Owner 1 name" value={fmt(row.owner1_name)} />
          <Field label="Owner 2 name" value={fmt(row.owner2_name)} />
          <Field label="Owner mailing address" value={fmt(row.owner_mailing_address)} full />
          <Field label="Property address" value={fmt(row.property_address)} full />
          <Field label="STRAP number" value={fmt(row.strap_number)} full />
        </Group>

        <Group title="Exhibit A">
          <Field
            label="Linked estimate"
            value={
              <Link
                to="/estimates/$estimateId"
                params={{ estimateId: row.estimate_id }}
                className="text-primary hover:underline"
              >
                {estimateName ?? row.estimate_title ?? "View estimate"}
              </Link>
            }
            full
          />
          <Field label="Estimate title" value={fmt(row.estimate_title)} full />
          <Field label="Estimate date" value={fmt(row.estimate_date)} full />
        </Group>

        {isLumpSum && (
          <Group title="Scope">
            <Field label="Scope description" value={fmt(row.scope_description)} full />
          </Group>
        )}

        <Group title="Money">
          <Field label="Grand total" value={fmtMoney(row.grand_total)} />
          {isCostPlusish && <Field label="Cost amount" value={fmtMoney(row.cost_amount)} />}
          {isCPM && <Field label="Management rate ($/hr)" value={fmtMoney(row.management_hourly_rate)} />}
          <Field label="Overhead % (snapshot)" value={fmt(row.overhead_pct)} />
        </Group>

        {!isLumpSum && (
          <div>
            <h3 className="text-[13px] font-semibold text-[#111] mb-3 border-b border-[var(--brand-border)] pb-2">
              Fee Lines
            </h3>
            <FeeLines
              contractType={row.contract_type}
              costAmount={row.cost_amount}
              grandTotal={row.grand_total}
              overheadPct={row.overhead_pct}
              managementHourlyRate={row.management_hourly_rate}
            />
          </div>
        )}

        <div>
          <h3 className="text-[13px] font-semibold text-[#111] mb-3 border-b border-[var(--brand-border)] pb-2">
            Draw Schedule
          </h3>
          <DrawSchedule
            contractId={row.id}
            grandTotal={row.grand_total}
            editable={false}
          />
        </div>


        <Group title="Completion Terms">
          <Field
            label="Included"
            value={row.include_completion_terms ? "Yes" : "No"}
          />
          {row.include_completion_terms && (
            <>
              <Field label="Completion days" value={fmt(row.completion_days)} />
              <Field label="Start date" value={fmt(row.start_date)} />
            </>
          )}
          <Field
            label="Include notary section"
            value={row.include_notary ? "Yes" : "No"}
          />
        </Group>

        <Group title="Notes">
          <Field label="Notes" value={fmt(row.notes)} full />
        </Group>

        <div>
          <div className="mb-3 flex items-center justify-between border-b border-[var(--brand-border)] pb-2">
            <h3 className="text-[13px] font-semibold text-[#111]">
              Contract PDF
            </h3>
            <ContractPdfDownloadLoader
              contractId={row.id}
              customerId={customerId}
              customerName={customerName}
              estimateId={row.estimate_id}
              estimateJobType={estimateJobType}
              contractType={row.contract_type}
              contract={{
                execution_date: row.execution_date,
                owner1_name: row.owner1_name,
                owner2_name: row.owner2_name,
                owner_mailing_address: row.owner_mailing_address,
                property_address: row.property_address,
                strap_number: row.strap_number,
                county: row.county,
                estimate_title: row.estimate_title,
                estimate_date: row.estimate_date,
                scope_description: row.scope_description,
                grand_total: row.grand_total,
                cost_amount: row.cost_amount,
                overhead_pct: row.overhead_pct,
                overhead_amount: row.overhead_amount,
                profit_amount: row.profit_amount,
                profit_pct: row.profit_pct,
                management_hourly_rate: row.management_hourly_rate,
                include_completion_terms: row.include_completion_terms,
                include_notary: row.include_notary,
                completion_days: row.completion_days,
                start_date: row.start_date,
              }}
              draws={draws}
              onGenerated={() => setPdfRefreshKey((k) => k + 1)}
            />
          </div>
          <p className="text-[11px] text-[var(--brand-muted)] mb-2">
            Generated PDFs
          </p>
          <GeneratedContractPdfs
            contractId={row.id}
            refreshKey={pdfRefreshKey}
            onPreview={(r) => setPreviewPdf(r)}
          />
          <div className="mt-4 flex justify-end">
            <ContractPackageDownloadLoader
              contractId={row.id}
              customerId={customerId}
              customerName={customerName}
              estimateId={row.estimate_id}
              estimateJobType={estimateJobType}
              contractType={row.contract_type}
              status={row.status}
              frameplanFileId={row.frameplan_file_id}
              contract={{
                execution_date: row.execution_date,
                owner1_name: row.owner1_name,
                owner2_name: row.owner2_name,
                owner_mailing_address: row.owner_mailing_address,
                property_address: row.property_address,
                strap_number: row.strap_number,
                county: row.county,
                estimate_title: row.estimate_title,
                estimate_date: row.estimate_date,
                scope_description: row.scope_description,
                grand_total: row.grand_total,
                cost_amount: row.cost_amount,
                overhead_pct: row.overhead_pct,
                overhead_amount: row.overhead_amount,
                profit_amount: row.profit_amount,
                profit_pct: row.profit_pct,
                management_hourly_rate: row.management_hourly_rate,
                include_completion_terms: row.include_completion_terms,
                include_notary: row.include_notary,
                completion_days: row.completion_days,
                start_date: row.start_date,
              }}
              draws={draws}
            />
          </div>
        </div>
      </section>


      {previewPdf && (
        <PreviewModal
          title={previewPdf.file_name ?? "Contract PDF"}
          onClose={() => setPreviewPdf(null)}
        >
          <div className="h-full w-full bg-white p-3 overflow-auto">
            <PdfPreview
              storagePath={previewPdf.storage_path}
              title={previewPdf.file_name ?? "Contract PDF"}
              height="calc(90vh - 100px)"
            />
          </div>
        </PreviewModal>
      )}

      {previewMode === "frameplan" && frameplan && (
        <PreviewModal
          title={frameplan.file_name ?? "Frameplan"}
          onClose={() => setPreviewMode(null)}
        >
          <div className="h-full w-full bg-white p-3 overflow-auto">
            <PdfPreview
              storagePath={frameplan.storage_path}
              title={frameplan.file_name ?? "Frameplan"}
              height="calc(90vh - 100px)"
            />
          </div>
        </PreviewModal>
      )}

      {previewMode === "estimate" && (
        <PreviewModal
          title={estimateName ?? row.estimate_title ?? "Estimate"}
          onClose={() => setPreviewMode(null)}
        >
          <iframe
            title="Estimate preview"
            src={`/estimates/${row.estimate_id}`}
            className="w-full h-full bg-white"
            style={{ border: "0" }}
          />
        </PreviewModal>
      )}

      <DeleteContractDialog
        pending={pendingContractDelete}
        onClose={() => setPendingContractDelete(null)}
        onDeleted={() => {
          navigate({
            to: "/customers/$customerId",
            params: { customerId },
            replace: true,
          });
        }}
      />

      <DistributeVendorsDialog
        open={distributeOpen}
        onOpenChange={setDistributeOpen}
        customerId={customerId}
        contractId={row.id}
        estimateId={row.estimate_id}
      />
    </main>
  );
}

function PreviewModal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex h-[90vh] w-[90vw] max-w-6xl flex-col rounded-md bg-black shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-4 py-2 bg-black text-white">
          <span className="truncate text-sm">{title}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="rounded-full bg-white/10 p-1.5 hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}



function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-[13px] font-semibold text-[#111] mb-3 border-b border-[var(--brand-border)] pb-2">
        {title}
      </h3>
      <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3">
        {children}
      </dl>
    </div>
  );
}

function Field({
  label,
  value,
  full,
}: {
  label: string;
  value: React.ReactNode;
  full?: boolean;
}) {
  return (
    <div className={full ? "md:col-span-2" : ""}>
      <dt className="text-[11px] font-sans font-semibold uppercase tracking-[0.08em] text-[var(--brand-muted)]">
        {label}
      </dt>
      <dd className="text-[13px] text-[#111] whitespace-pre-wrap">{value}</dd>
    </div>
  );
}
