import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { DistributeVendorsDialog } from "@/components/valor/DistributeVendorsDialog";
import { supabase } from "@/integrations/supabase/client";
import { AuthGate } from "@/components/AuthGate";
import { estimateStatusLabel } from "@/lib/customer-stage";
import { EstimateStatusBadge } from "@/components/valor/EstimateStatusBadge";
import { ActionLink } from "@/components/valor/ActionButton";
import {
  CustomerFiles,
  ESTIMATES_TAB,
  CONTRACTS_TAB,
  type TabKey,
} from "@/components/valor/CustomerFiles";
import { CustomerPipelineStrip } from "@/components/CustomerPipelineStrip";
import { useCustomerProgress } from "@/lib/customerProgress";
import type { ItemKey } from "@/lib/customerProgress";
import { DuplicateEstimateButton } from "@/components/valor/DuplicateEstimateButton";
import { CONTRACT_TYPE_LABEL, type ContractType } from "@/components/valor/ContractPanel";
import { JOB_TYPES, JOB_TYPE_LABEL } from "@/lib/job-type";
import {
  fetchEstimateLabels,
  labelForJob,
  displayEstimateName,
  type EstimateLabelInfo,
} from "@/lib/estimateVersionLabel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  DeleteContractDialog,
  type PendingContractDelete,
} from "@/components/valor/DeleteContractDialog";



export const Route = createFileRoute("/customers/$customerId/")({
  head: () => ({ meta: [{ title: "Customer — Valor Estimator" }] }),
  component: () => (
    <AuthGate>
      <CustomerOverview />
    </AuthGate>
  ),
});

type EstimateSummary = {
  id: string;
  customer_id: string | null;
  name: string | null;
  home_model: string | null;
  job_type: string | null;
  status: string | null;
  created_at: string | null;
  updated_at: string | null;
  grand_total: number | null;
};

type Customer = {
  id: string;
  full_name: string | null;
  company: string | null;
  email: string | null;
  phone: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  estimates: { status: string | null }[] | null;
};

type ContractSummary = {
  id: string;
  contract_type: ContractType;
  status: string | null;
  created_at: string | null;
  estimate_id: string;
  source_job_id: string | null;
  estimates: { name: string | null } | null;
};

const ALL_JOB_TYPES = "__all__";



const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function fmtDate(s: string | null): string {
  if (!s) return "—";
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString();
}

function itemKeyToTab(k: ItemKey | null): TabKey {
  switch (k) {
    case "site_photos":
      return "site_picture";
    case "frameplans":
      return "frameplan";
    case "renders":
      return "render";
    case "final_esign":
      return "final_esign";
    case "estimates":
      return ESTIMATES_TAB;
    case "contract":
      return CONTRACTS_TAB;
    default:
      return "site_picture";
  }
}

function CustomerOverview() {
  const { customerId } = Route.useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [estimates, setEstimates] = useState<EstimateSummary[]>([]);
  const [versionLabels, setVersionLabels] = useState<Map<string, EstimateLabelInfo>>(
    new Map(),
  );
  const [contracts, setContracts] = useState<ContractSummary[]>([]);
  const [notFound, setNotFound] = useState(false);
  const [jobTypeFilter, setJobTypeFilter] = useState<string>(ALL_JOB_TYPES);
  const [pendingDelete, setPendingDelete] = useState<EstimateSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [pendingContractDelete, setPendingContractDelete] =
    useState<PendingContractDelete | null>(null);
  const [progressNonce, setProgressNonce] = useState(0);
  const customerProgress = useCustomerProgress(customerId, progressNonce);
  const [selectedKey, setSelectedKey] = useState<ItemKey | null>(null);
  const [nudgeOpen, setNudgeOpen] = useState(false);
  const [nudgeChoice, setNudgeChoice] = useState<string | null>(null);
  const [nudgeBusy, setNudgeBusy] = useState(false);
  const [distributeContract, setDistributeContract] = useState<ContractSummary | null>(null);
  useEffect(() => {
    if (customerProgress && selectedKey === null) {
      setSelectedKey(customerProgress.nextUp.itemKey ?? "customer_info");
    }
  }, [customerProgress, selectedKey]);

  const nonApprovedContracts = useMemo(
    () =>
      [...contracts]
        .filter((c) => (c.status ?? "draft") !== "approved")
        .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? "")),
    [contracts],
  );

  function handleFileUploaded(fileType: string) {
    if (fileType !== "final_esign") return;
    if (nonApprovedContracts.length === 0) return;
    setNudgeChoice(nonApprovedContracts[0].id);
    setNudgeOpen(true);
  }

  async function refreshContracts() {
    const { data, error: err } = await supabase
      .from("contracts")
      .select("id, contract_type, status, created_at, estimate_id, source_job_id, estimates(name)")
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false });
    if (!err && data) setContracts(data as unknown as ContractSummary[]);
  }

  async function handleMarkApproved() {
    if (!nudgeChoice) return;
    setNudgeBusy(true);
    const { error: err } = await supabase
      .from("contracts")
      .update({ status: "approved", status_changed_at: new Date().toISOString() })
      .eq("id", nudgeChoice);
    setNudgeBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    setNudgeOpen(false);
    setNudgeChoice(null);
    await refreshContracts();
    setProgressNonce((n) => n + 1);
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    if ((pendingDelete.status ?? "").toLowerCase() !== "draft") {
      setPendingDelete(null);
      return;
    }
    setDeleting(true);
    const { error: delErr } = await supabase
      .from("estimates")
      .delete()
      .eq("id", pendingDelete.id)
      .eq("status", "draft");
    setDeleting(false);
    if (delErr) {
      setError(delErr.message);
      setPendingDelete(null);
      return;
    }
    setEstimates((prev) => prev.filter((x) => x.id !== pendingDelete.id));
    setCustomer((prev) =>
      prev
        ? {
            ...prev,
            estimates: (prev.estimates ?? []).filter(
              (_, idx, arr) => idx !== arr.findIndex((s) => s.status === pendingDelete.status),
            ),
          }
        : prev,
    );
    // Refetch customer estimates status list for accurate stage
    const { data: refreshed } = await supabase
      .from("customers")
      .select("estimates(status)")
      .eq("id", customerId)
      .maybeSingle();
    if (refreshed) {
      setCustomer((prev) => (prev ? { ...prev, estimates: refreshed.estimates ?? [] } : prev));
    }
    setPendingDelete(null);
  }



  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const [customerRes, estimatesRes, contractsRes] = await Promise.all([
        supabase
          .from("customers")
          .select(
            "id, full_name, company, email, phone, address_line1, address_line2, city, state, postal_code, estimates(status)",
          )
          .eq("id", customerId)
          .maybeSingle(),
        supabase
          .from("estimate_summaries")
          .select("id, customer_id, name, home_model, job_type, status, created_at, updated_at, grand_total")
          .eq("customer_id", customerId),
        supabase
          .from("contracts")
          .select("id, contract_type, status, created_at, estimate_id, source_job_id, estimates(name)")
          .eq("customer_id", customerId)
          .order("created_at", { ascending: false }),
      ]);
      if (cancelled) return;
      if (customerRes.error) setError(customerRes.error.message);
      else if (!customerRes.data) setNotFound(true);
      else setCustomer(customerRes.data as Customer);
      if (!estimatesRes.error && estimatesRes.data) {
        setEstimates(estimatesRes.data as EstimateSummary[]);
      }
      if (!contractsRes.error && contractsRes.data) {
        setContracts(contractsRes.data as unknown as ContractSummary[]);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [customerId]);

  // Derived version labels for every estimate referenced on this page.
  useEffect(() => {
    let cancelled = false;
    const byId = new Map<string, string | null>();
    for (const e of estimates) byId.set(e.id, e.name);
    for (const c of contracts) {
      if (!byId.has(c.estimate_id)) byId.set(c.estimate_id, c.estimates?.name ?? null);
    }
    if (byId.size === 0) {
      setVersionLabels(new Map());
      return;
    }
    (async () => {
      const map = await fetchEstimateLabels(
        [...byId.entries()].map(([id, name]) => ({ id, name })),
      );
      if (!cancelled) setVersionLabels(map);
    })();
    return () => {
      cancelled = true;
    };
  }, [estimates, contracts]);

  const sortedEstimates: EstimateSummary[] = useMemo(() => {
    return [...estimates].sort((a, b) => {
      const at = a.updated_at ?? a.created_at ?? "";
      const bt = b.updated_at ?? b.created_at ?? "";
      return bt.localeCompare(at);
    });
  }, [estimates]);

  const filteredEstimates: EstimateSummary[] = useMemo(() => {
    if (jobTypeFilter === ALL_JOB_TYPES) return sortedEstimates;
    return sortedEstimates.filter((e) => {
      const label = e.job_type ? JOB_TYPE_LABEL[e.job_type] ?? e.job_type : null;
      return label === jobTypeFilter;
    });
  }, [sortedEstimates, jobTypeFilter]);


  if (loading) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-8">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </main>
    );
  }

  if (notFound || !customer) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-8">
        <p className="text-sm text-muted-foreground">
          {error ?? "Customer not found."}
        </p>
        <Link to="/" className="mt-4 inline-block text-sm text-primary hover:underline">
          ← Back to customers
        </Link>
      </main>
    );
  }

  const cityState = [customer.city, customer.state].filter(Boolean).join(", ");
  const addressLine3 = [cityState, customer.postal_code].filter(Boolean).join(" ");
  const addressLines = [customer.address_line1, customer.address_line2, addressLine3].filter(
    (s) => s && s.trim().length > 0,
  ) as string[];

  return (
    <main className="mx-auto max-w-4xl px-6 py-8">
      <div className="mb-4">
        <ActionLink to="/" variant="secondary">
          <ArrowLeft className="h-4 w-4" strokeWidth={3} />
          Back to customers
        </ActionLink>
      </div>
      <h1
        className="mt-8 mb-6 text-center font-display text-5xl font-bold tracking-[-0.01em]"
        style={{ color: "#111111", fontWeight: 700, letterSpacing: "0.01em" }}
      >
        {customer.full_name ?? "Customer"}
      </h1>
      <hr className="mb-8 border-0 border-t border-border" />

      {customerProgress && (
        <>
          <CustomerPipelineStrip
            progress={customerProgress}
            selectedKey={selectedKey}
            onSelect={(k) => setSelectedKey(k)}
          />
          {customerProgress.nextUp.itemKey ? (
            <button
              type="button"
              onClick={() => setSelectedKey(customerProgress.nextUp.itemKey)}
              className="mt-3 inline-flex w-full items-center justify-between gap-2 rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-left text-sm font-medium text-primary transition-colors hover:bg-primary/15"
            >
              <span className="truncate">{customerProgress.nextUp.text}</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </button>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">{customerProgress.nextUp.text}</p>
          )}
        </>
      )}

      {selectedKey === "customer_info" ? (
        <section className="relative mt-6 space-y-4 rounded-md border border-border bg-card p-5">
          <ActionLink
            to="/customers/$customerId/edit"
            params={{ customerId }}
            variant="primary"
            className="absolute right-3 top-3"
          >
            <span>Edit</span>
            <Pencil className="h-4 w-4" />
          </ActionLink>

          <h2 className="font-display text-sm font-bold uppercase tracking-wide text-muted-foreground">
            Customer Info
          </h2>

          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-[140px_1fr] sm:gap-y-3">
            <Row label="Full name" value={customer.full_name} />
            <Row label="Email" value={customer.email} />
            <Row label="Phone" value={customer.phone} />
            <Row
              label="Address"
              value={
                addressLines.length === 0 ? null : (
                  <span className="whitespace-pre-line">{addressLines.join("\n")}</span>
                )
              }
            />
          </dl>
        </section>
      ) : (
        <CustomerFiles
          customerId={customerId}
          activeTab={itemKeyToTab(selectedKey)}
          hideTabs
          onUploaded={handleFileUploaded}
          estimatesAction={
            <ActionLink
              to="/estimates/create/setup"
              search={{ customerId } as never}
              variant="primary"
            >
              <Plus className="h-4 w-4" />
              New Estimate
            </ActionLink>
          }
          estimatesSlot={
            <div className="space-y-4">
              {sortedEstimates.length > 0 && (
                <div className="flex items-center gap-2">
                  <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Project Type
                  </label>
                  <div className="w-56">
                    <Select value={jobTypeFilter} onValueChange={setJobTypeFilter}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL_JOB_TYPES}>All</SelectItem>
                        {JOB_TYPES.map((t) => (
                          <SelectItem key={t} value={t}>
                            {JOB_TYPE_LABEL[t] ?? t}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              {sortedEstimates.length === 0 ? (
                <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  No estimates yet.
                </p>
              ) : filteredEstimates.length === 0 ? (
                <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  No estimates match this project type.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {filteredEstimates.map((e) => {
                    const jobTypeLabel = e.job_type
                      ? JOB_TYPE_LABEL[e.job_type] ?? e.job_type
                      : "—";
                    const isDraft = (e.status ?? "").toLowerCase() === "draft";
                    return (
                      <li key={e.id} className="relative">
                        <Link
                          to="/estimates/$estimateId"
                          params={{ estimateId: e.id }}
                          className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[1fr_auto] hover:bg-muted/40 -mx-2 px-2 rounded-sm transition-colors"
                        >
                          <div className="min-w-0 pr-10 sm:pr-0">
                            <div className="truncate text-sm font-semibold text-foreground">
                              {displayEstimateName(
                                e.name,
                                versionLabels.get(e.id)?.currentLabel ?? null,
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                              <EstimateStatusBadge status={e.status} size="sm" />
                              <span>{jobTypeLabel}</span>
                              <span>•</span>
                              <span>{estimateStatusLabel(e.status)}</span>
                              <span>•</span>
                              <span>Created {fmtDate(e.created_at)}</span>
                              <span>•</span>
                              <span>Updated {fmtDate(e.updated_at)}</span>
                            </div>
                          </div>
                          <div className={`text-right text-sm font-semibold tabular-nums text-foreground sm:self-center ${isDraft ? "pr-10 sm:pr-20" : "pr-10"}`}>
                            {e.grand_total == null ? "—" : usd.format(Number(e.grand_total))}
                          </div>
                        </Link>
                        <div className="absolute right-1 top-1/2 -translate-y-1/2 flex flex-col sm:flex-row items-center gap-1">
                          <DuplicateEstimateButton
                            estimateId={e.id}
                            jobType={e.job_type}
                            defaultCustomerId={e.customer_id}
                            compact
                          />
                          {isDraft && (
                            <button
                              type="button"
                              aria-label={`Delete draft estimate ${e.name ?? "Untitled estimate"}`}
                              onClick={(ev) => {
                                ev.preventDefault();
                                ev.stopPropagation();
                                setPendingDelete(e);
                              }}
                              className="rounded p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          }
          contractsAction={
            <ActionLink
              to="/customers/$customerId/contracts/new"
              params={{ customerId }}
              variant="primary"
            >
              <Plus className="h-4 w-4" />
              New Contract
            </ActionLink>
          }
          contractsSlot={
            contracts.length === 0 ? (
              <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                No contracts yet.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {contracts.map((c) => {
                  const status = (c.status ?? "draft") as "draft" | "sent" | "approved";
                  const badge =
                    status === "approved"
                      ? "bg-green-100 text-green-800"
                      : status === "sent"
                        ? "bg-blue-100 text-blue-800"
                        : "bg-gray-100 text-gray-800";
                  return (
                    <li key={c.id} className="relative">
                      <Link
                        to="/customers/$customerId/contracts/$contractId"
                        params={{ customerId, contractId: c.id }}
                        className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[1fr_auto] hover:bg-muted/40 -mx-2 px-2 pr-10 rounded-sm transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-foreground">
                              {CONTRACT_TYPE_LABEL[c.contract_type] ?? c.contract_type}
                            </span>
                            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${badge}`}>
                              {status}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                            <span>Created {fmtDate(c.created_at)}</span>
                            <span>•</span>
                            <span className="truncate">
                              Estimate:{" "}
                              {c.estimates?.name
                                ? displayEstimateName(
                                    c.estimates.name,
                                    labelForJob(versionLabels.get(c.estimate_id), c.source_job_id),
                                  )
                                : "—"}
                            </span>
                          </div>
                        </div>
                      </Link>
                      <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-1">
                        {status === "approved" && (
                          <button
                            type="button"
                            aria-label="Distribute to vendors"
                            title="Distribute to vendors"
                            onClick={(ev) => {
                              ev.preventDefault();
                              ev.stopPropagation();
                              setDistributeContract(c);
                            }}
                            className="rounded p-2 text-muted-foreground hover:bg-primary/10 hover:text-primary transition-colors"
                          >
                            <Send className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label="Delete contract"
                          onClick={(ev) => {
                            ev.preventDefault();
                            ev.stopPropagation();
                            setPendingContractDelete({
                              id: c.id,
                              contract_type: c.contract_type,
                              status: c.status,
                              estimate_name: c.estimates?.name ?? null,
                            });
                          }}
                          className="rounded p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )
          }
        />
      )}


      <section className="relative mt-6 space-y-3 rounded-md border border-dashed border-border bg-muted/30 p-5">
        <ActionLink
          to="/customers/$customerId/notes"
          params={{ customerId }}
          variant="primary"
          className="absolute right-3 top-3"
        >
          <Plus className="h-4 w-4" />
          Notes & Activity
        </ActionLink>
        <h2 className="font-display text-sm font-bold uppercase tracking-wide text-muted-foreground">
          Customer Story
        </h2>
        <p className="pr-44 text-sm text-muted-foreground">
          A summary of this customer's emails and notes will appear here once the Email Engine is connected.
        </p>
      </section>




      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setPendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete draft estimate "{pendingDelete?.name ?? "Untitled estimate"}"?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes it and can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(ev) => {
                ev.preventDefault();
                void handleConfirmDelete();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <DeleteContractDialog
        pending={pendingContractDelete}
        onClose={() => setPendingContractDelete(null)}
        onDeleted={(id) => {
          setContracts((prev) => prev.filter((c) => c.id !== id));
        }}
      />

      {distributeContract && (
        <DistributeVendorsDialog
          open={!!distributeContract}
          onOpenChange={(o) => !o && setDistributeContract(null)}
          customerId={customerId}
          contractId={distributeContract.id}
          estimateId={distributeContract.estimate_id}
        />
      )}

      <AlertDialog
        open={nudgeOpen}
        onOpenChange={(open) => {
          if (!open && !nudgeBusy) {
            setNudgeOpen(false);
            setNudgeChoice(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Signed copy uploaded — mark the contract as Approved?</AlertDialogTitle>
            <AlertDialogDescription>
              {nonApprovedContracts.length > 1
                ? "Choose which contract to approve."
                : "This will flip the contract's status to Approved."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {nonApprovedContracts.length > 1 && (
            <div className="max-h-64 space-y-1 overflow-y-auto rounded-md border border-border p-1">
              {nonApprovedContracts.map((c) => {
                const selected = nudgeChoice === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setNudgeChoice(c.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm transition-colors ${
                      selected ? "bg-primary/10 ring-1 ring-primary" : "hover:bg-muted/60"
                    }`}
                  >
                    <span className="truncate font-medium text-foreground">
                      {c.estimates?.name
                        ? displayEstimateName(
                            c.estimates.name,
                            labelForJob(versionLabels.get(c.estimate_id), c.source_job_id),
                          )
                        : "Contract"}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {CONTRACT_TYPE_LABEL[c.contract_type] ?? c.contract_type} · {fmtDate(c.created_at)} · {c.status ?? "draft"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={nudgeBusy}>Not now</AlertDialogCancel>
            <AlertDialogAction
              disabled={nudgeBusy || !nudgeChoice}
              onClick={(ev) => {
                ev.preventDefault();
                void handleMarkApproved();
              }}
            >
              {nudgeBusy ? "Updating…" : "Mark Approved"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </main>
  );

}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  const empty = value === null || value === undefined || value === "";
  return (
    <>
      <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
      <dd className={`text-sm ${empty ? "text-muted-foreground/60" : "text-foreground"}`}>
        {empty ? "—" : value}
      </dd>
    </>
  );
}
