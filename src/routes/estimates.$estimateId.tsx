import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Pencil, GitBranch, History, Copy, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { sortSections } from "@/lib/section-order";
import { cloneEstimateVersion } from "@/lib/cloneEstimateVersion";
import { duplicateEstimate } from "@/lib/duplicateEstimate";
import { suggestEstimateName, uniqueEstimateName } from "@/lib/estimateName";
import { JOB_TYPE_LABEL } from "@/lib/job-type";
import { AuthGate } from "@/components/AuthGate";
import { ActionLink, actionButtonClasses } from "@/components/valor/ActionButton";
import { EstimatePdfDownloadLoader } from "@/components/valor/estimate-pdf/EstimatePdfViewsLoader";


import {
  filterForVendor,
  gasTypeSummary,
  graniteDimensionSummary,
  vendorHasLines,
  vendorLineLabel,
  VENDOR_LABELS,
  type AppliancesById,
  type VendorKey,
} from "@/components/valor/estimate-pdf/vendorFilters";
import { BrandHeader } from "@/components/valor/estimate-pdf/BrandHeader";




export const Route = createFileRoute("/estimates/$estimateId")({
  head: () => ({ meta: [{ title: "Estimate — Valor Estimator" }] }),
  validateSearch: (s: Record<string, unknown>) => ({
    job: typeof s.job === "string" ? s.job : undefined,
  }),
  component: () => (
    <AuthGate>
      <ViewEstimate />
    </AuthGate>
  ),
});

type LineItem = {
  id: string;
  section: string | null;
  sort_order: number | null;
  description: string | null;
  display_label: string | null;
  quantity: number | null;
  unit: string | null;
  unit_cost: number | null;
  margin_pct: number | null;
  line_total: number | null;
  show_price: boolean | null;
  show_cost: boolean | null;
  calc_reference: string | null;
  line_source: string | null;
  model_number: string | null;
};

const ALLOWANCE_FINISH_REFS = new Set([
  "stone_flats",
  "stone_corners",
  "tile_normal",
  "tile_large_format",
]);

function sectionLabel(key: string): string {
  return key === "countertop" ? "Countertops" : key;
}
function isCountertopAllowance(r: { section: string | null }): boolean {
  return (r.section ?? "") === "countertop";
}

function isFinishAllowance(r: { calc_reference: string | null }): boolean {
  return !!r.calc_reference && ALLOWANCE_FINISH_REFS.has(r.calc_reference);
}
function isAllowanceLine(r: LineItem): boolean {
  return isCountertopAllowance(r) || isFinishAllowance(r);
}
function allowanceBasisText(r: LineItem): string {
  const label = (r.display_label && r.display_label.trim()) || r.description || "Allowance";
  const qty = r.quantity == null ? "—" : String(Number(r.quantity));
  if (isFinishAllowance(r)) {
    const rate = r.unit_cost == null ? "—" : usd.format(Number(r.unit_cost));
    return `${label} ${rate}/SF allowance up to ${qty} SF`;
  }
  return `${label}, ${qty} SF`;
}


type DisplayMode = "price" | "cost" | "hidden";
function displayModeOf(r: { show_price: boolean | null; show_cost: boolean | null }): DisplayMode {
  if (r.show_cost) return "cost";
  if (r.show_price) return "price";
  return "hidden";
}
function customerAmountOf(r: LineItem): number | null {
  const mode = displayModeOf(r);
  if (mode === "hidden") return null;
  if (mode === "cost") {
    if (r.quantity == null || r.unit_cost == null) return null;
    const v = Number(r.quantity) * Number(r.unit_cost);
    return Number.isFinite(v) ? v : null;
  }
  return r.line_total == null ? null : Number(r.line_total);
}


type EstimateRow = {
  id: string;
  name: string | null;
  status: string | null;
  job_type: string | null;
  customer_id: string | null;
  customers: {
    full_name: string | null;
    address_line1: string | null;
    address_line2: string | null;
    city: string | null;
    state: string | null;
    postal_code: string | null;
  } | null;
};


type SummaryRow = {
  grand_total: number | null;
};

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

type ViewKey = "internal" | "customer" | VendorKey;
const BASE_VIEWS: { key: "internal" | "customer"; label: string }[] = [
  { key: "internal", label: "Internal" },
  { key: "customer", label: "Customer" },
];
const VENDOR_ORDER: VendorKey[] = ["granite", "plumbing", "electric", "gas"];

type VendorNotes = Record<VendorKey, string | null>;
const EMPTY_NOTES: VendorNotes = { granite: null, plumbing: null, electric: null, gas: null };


type VersionRow = {
  id: string;
  created_at: string;
  is_current_version: boolean;
  grand_total: number;
  label: string;
};

function parseMajorFromName(name: string | null): number {
  if (!name) return 1;
  const m = name.match(/\sV(\d+)(?:\.\d+)?(?=\s|$)/);
  if (m) return Number(m[1]) || 1;
  return 1;
}

function ViewEstimate() {
  const { estimateId } = Route.useParams();
  const { job: jobFromSearch } = Route.useSearch();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<EstimateRow | null>(null);
  const [lines, setLines] = useState<LineItem[]>([]);
  const [summaryTotal, setSummaryTotal] = useState<number | null>(null);
  const [view, setView] = useState<ViewKey>("internal");

  const [appliances, setAppliances] = useState<AppliancesById>(new Map());
  const [vendorNotes, setVendorNotes] = useState<VendorNotes>(EMPTY_NOTES);

  const [versions, setVersions] = useState<VersionRow[]>([]);
  const [viewJobId, setViewJobId] = useState<string | null>(jobFromSearch ?? null);
  const [showVersions, setShowVersions] = useState(false);

  useEffect(() => {
    // React to changes in the ?job=... search param (e.g. picker iframe swaps versions).
    setViewJobId(jobFromSearch ?? null);
  }, [jobFromSearch]);

  useEffect(() => {
    if (viewJobId != null) setView("internal");
  }, [viewJobId]);


  const currentVersion = useMemo(
    () => versions.find((v) => v.is_current_version) ?? null,
    [versions],
  );
  const activeJobId = viewJobId ?? currentVersion?.id ?? null;
  const isPastVersion = viewJobId != null && viewJobId !== currentVersion?.id;
  const activeVersionLabel = useMemo(() => {
    const v = versions.find((x) => x.id === activeJobId);
    return v?.label ?? null;
  }, [versions, activeJobId]);

  // Load estimate + versions list once per estimate.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const estRes = await supabase
          .from("estimates")
          .select("id, name, status, job_type, customer_id, customers(full_name, address_line1, address_line2, city, state, postal_code)")
          .eq("id", estimateId)
          .maybeSingle();
        if (estRes.error) throw new Error(estRes.error.message);
        if (!estRes.data) throw new Error("Estimate not found.");
        if (cancelled) return;
        const est = estRes.data as unknown as EstimateRow;
        setEstimate(est);

        const jobsRes = await supabase
          .from("jobs")
          .select("id, created_at, is_current_version")
          .eq("estimate_id", estimateId)
          .order("created_at", { ascending: true });
        if (jobsRes.error) throw new Error(jobsRes.error.message);
        const jobRows = (jobsRes.data ?? []) as Array<{
          id: string;
          created_at: string;
          is_current_version: boolean;
        }>;

        // Sum line_total per job.
        const totals = new Map<string, number>();
        if (jobRows.length > 0) {
          const jobIds = jobRows.map((j) => j.id);
          const liRes = await supabase
            .from("line_items")
            .select("job_id, line_total")
            .in("job_id", jobIds);
          if (!liRes.error && liRes.data) {
            for (const r of liRes.data as Array<{ job_id: string; line_total: number | null }>) {
              totals.set(r.job_id, (totals.get(r.job_id) ?? 0) + (Number(r.line_total) || 0));
            }
          }
        }

        const major = parseMajorFromName(est.name);
        const withLabels: VersionRow[] = jobRows.map((j, idx) => ({
          id: j.id,
          created_at: j.created_at,
          is_current_version: j.is_current_version,
          grand_total: totals.get(j.id) ?? 0,
          label: idx === 0 ? `V${major}` : `V${major}.${idx}`,
        }));
        if (cancelled) return;
        setVersions(withLabels);
      } catch (e) {
        const err = e as { message?: string };
        if (!cancelled) setError(err.message ?? "Failed to load estimate.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [estimateId]);

  // Load lines/appliances/vendor notes for the active job version.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        // Resolve job id: explicit viewJobId, or current version.
        let jobId: string | null = viewJobId;
        if (!jobId) {
          const jobRes = await supabase
            .from("jobs")
            .select(
              "id, vendor_note_granite, vendor_note_plumbing, vendor_note_electric, vendor_note_gas",
            )
            .eq("estimate_id", estimateId)
            .eq("is_current_version", true)
            .maybeSingle();
          if (jobRes.error) throw new Error(jobRes.error.message);
          const jobRow = jobRes.data as
            | {
                id: string;
                vendor_note_granite: string | null;
                vendor_note_plumbing: string | null;
                vendor_note_electric: string | null;
                vendor_note_gas: string | null;
              }
            | null;
          jobId = jobRow?.id ?? null;
          if (!cancelled && jobRow) {
            setVendorNotes({
              granite: jobRow.vendor_note_granite ?? null,
              plumbing: jobRow.vendor_note_plumbing ?? null,
              electric: jobRow.vendor_note_electric ?? null,
              gas: jobRow.vendor_note_gas ?? null,
            });
          }
        } else {
          const jobRes = await supabase
            .from("jobs")
            .select(
              "vendor_note_granite, vendor_note_plumbing, vendor_note_electric, vendor_note_gas",
            )
            .eq("id", jobId)
            .maybeSingle();
          if (!jobRes.error && jobRes.data && !cancelled) {
            const jobRow = jobRes.data as {
              vendor_note_granite: string | null;
              vendor_note_plumbing: string | null;
              vendor_note_electric: string | null;
              vendor_note_gas: string | null;
            };
            setVendorNotes({
              granite: jobRow.vendor_note_granite ?? null,
              plumbing: jobRow.vendor_note_plumbing ?? null,
              electric: jobRow.vendor_note_electric ?? null,
              gas: jobRow.vendor_note_gas ?? null,
            });
          }
        }

        if (jobId) {
          const liRes = await supabase
            .from("line_items")
            .select(
              "id, section, sort_order, description, display_label, quantity, unit, unit_cost, margin_pct, line_total, show_price, show_cost, calc_reference, line_source, model_number",
            )
            .eq("job_id", jobId)
            .order("section")
            .order("sort_order");
          if (liRes.error) throw new Error(liRes.error.message);
          if (cancelled) return;
          setLines((liRes.data ?? []) as LineItem[]);

          const apRes = await supabase
            .from("job_appliances")
            .select("id, gas_type, needs_plumbing, category, item_name")
            .eq("job_id", jobId);
          if (!apRes.error && apRes.data && !cancelled) {
            const m: AppliancesById = new Map();
            for (const r of apRes.data as Array<{
              id: string;
              gas_type: string | null;
              needs_plumbing: boolean | null;
              category: string | null;
              item_name: string | null;
            }>) {
              m.set(r.id, {
                gas_type: r.gas_type,
                needs_plumbing: r.needs_plumbing,
                category: r.category,
                item_name: r.item_name,
              });
            }
            setAppliances(m);
          }
        } else {
          setLines([]);
          setAppliances(new Map());
        }

        // Only pull estimate_summaries for the current version.
        if (!viewJobId) {
          const sumRes = await supabase
            .from("estimate_summaries")
            .select("grand_total")
            .eq("id", estimateId)
            .maybeSingle();
          if (!sumRes.error && sumRes.data && !cancelled) {
            const s = sumRes.data as SummaryRow;
            setSummaryTotal(s.grand_total == null ? null : Number(s.grand_total));
          }
        } else {
          setSummaryTotal(null);
        }
      } catch (e) {
        const err = e as { message?: string };
        if (!cancelled) setError(err.message ?? "Failed to load estimate.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [estimateId, viewJobId]);


  const grouped = useMemo(() => {
    const map = new Map<string, LineItem[]>();
    for (const r of lines) {
      const k = (r.section ?? "other") || "other";
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(r);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    }
    const entries: Array<[string, LineItem[]]> = Array.from(map.entries());
    return sortSections<LineItem[]>(entries);
  }, [lines]);


  const computedGrand = useMemo(
    () => lines.reduce((s, r) => s + (Number(r.line_total) || 0), 0),
    [lines],
  );
  const grandTotal = summaryTotal ?? computedGrand;

  const customerId = estimate?.customer_id ?? null;
  const customerName = estimate?.customers?.full_name ?? null;

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-8">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </main>
    );
  }

  if (error || !estimate) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-8">
        <p className="text-sm text-muted-foreground">{error ?? "Estimate not found."}</p>
        <Link to="/" className="mt-4 inline-block text-sm text-primary hover:underline">
          ← Back to home
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-6 py-8">
      <div className="mb-4 flex items-center justify-between gap-3">
        {customerId ? (
          <ActionLink
            to="/customers/$customerId"
            params={{ customerId }}
            variant="secondary"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={3} />
            Back to customer
          </ActionLink>
        ) : (
          <ActionLink to="/" variant="secondary">
            <ArrowLeft className="h-4 w-4" strokeWidth={3} />
            Back
          </ActionLink>
        )}
        <div className="flex items-center gap-2">
          {versions.length > 0 && (
            <button
              type="button"
              onClick={() => setShowVersions((s) => !s)}
              className={actionButtonClasses("secondary")}
            >
              <History className="h-4 w-4" strokeWidth={3} />
              Versions ({versions.length})
            </button>
          )}
          {!isPastVersion && <NewVersionButton estimateId={estimate.id} />}
          {!isPastVersion && (
            <DuplicateEstimateButton
              estimateId={estimate.id}
              jobType={estimate.job_type}
              defaultCustomerId={estimate.customer_id}
            />
          )}
          {!isPastVersion && estimate.status === "draft" && (
            <ActionLink
              to="/estimates/create/setup"
              search={{ id: estimate.id }}
              variant="primary"
            >
              <Pencil className="h-4 w-4" strokeWidth={3} />
              Edit
            </ActionLink>
          )}
        </div>
      </div>

      {showVersions && versions.length > 0 && (
        <div className="mb-4 rounded-[6px] border border-[var(--brand-border)] bg-white shadow-[var(--shadow-card)] overflow-hidden">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="bg-black text-white">
                <th className="text-left font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">Version</th>
                <th className="text-left font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">Created</th>
                <th className="text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">Grand total</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {[...versions].reverse().map((v) => {
                const isActive = v.id === activeJobId;
                const created = new Date(v.created_at).toLocaleString();
                return (
                  <tr key={v.id} className="border-t border-[var(--brand-border)]">
                    <td className="px-4 py-2.5 text-[#111] font-semibold">
                      {v.label}
                      {v.is_current_version && (
                        <span className="ml-2 inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-800">
                          Current
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-[#111] tabular-nums">{created}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-[#111]">
                      {usd.format(v.grand_total)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {v.is_current_version ? (
                        <button
                          type="button"
                          className={actionButtonClasses("secondary")}
                          onClick={() => setViewJobId(null)}
                          disabled={!isPastVersion}
                        >
                          {isActive ? "Viewing" : "View"}
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            className={actionButtonClasses(isActive ? "primary" : "secondary")}
                            onClick={() => setViewJobId(v.id)}
                          >
                            {isActive ? "Viewing" : "View"}
                          </button>
                          <RestoreVersionButton
                            estimateId={estimate.id}
                            fromJobId={v.id}
                            fromLabel={v.label}
                            nextLabel={nextVersionLabel(versions)}
                          />
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {isPastVersion && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-[6px] border border-amber-300 bg-amber-50 px-4 py-3">
          <p className="text-[13px] font-semibold text-amber-900">
            Viewing {activeVersionLabel ?? "past version"} — past version (read-only)
          </p>
          <button
            type="button"
            onClick={() => setViewJobId(null)}
            className={actionButtonClasses("primary")}
          >
            Return to current
          </button>
        </div>
      )}




      <BrandHeader />

      <h1
        className="mt-6 mb-2 text-center font-display text-2xl font-bold"
        style={{ color: "#111111", fontWeight: 700 }}
      >
        {estimate.name ?? "Estimate"}
      </h1>
      <hr className="mb-8 border-0 border-t border-border" />

      {(() => {
        const c = estimate.customers;
        const cityLine = c
          ? [c.city, [c.state, c.postal_code].filter(Boolean).join(" ")]
              .filter((s) => s && String(s).trim().length > 0)
              .join(", ")
          : "";
        return (
          <div className="mb-8 max-w-md" style={{ color: "#111111" }}>
            <div>
              <p className="text-[10px] font-sans font-semibold uppercase tracking-[0.12em] text-[var(--brand-muted)] mb-1">
                Prepared for
              </p>
              {customerName && (
                <p className="font-display font-bold text-[15px] leading-tight">{customerName}</p>
              )}
              {c?.address_line1 && <p className="text-[13px] leading-snug">{c.address_line1}</p>}
              {c?.address_line2 && <p className="text-[13px] leading-snug">{c.address_line2}</p>}
              {cityLine && <p className="text-[13px] leading-snug">{cityLine}</p>}
              <p className="text-[13px] leading-snug mt-2">Sales Design Guide: Joshua Yates</p>
            </div>
          </div>
        );
      })()}

      <>


      {lines.length > 0 && (() => {
        const pdfLines = lines.map((l) => ({
          id: l.id,
          section: l.section,
          sort_order: l.sort_order,
          description: l.description,
          display_label: l.display_label,
          quantity: l.quantity,
          unit: l.unit,
          unit_cost: l.unit_cost,
          margin_pct: l.margin_pct,
          line_total: l.line_total,
          show_price: l.show_price,
          show_cost: l.show_cost,
          calc_reference: l.calc_reference,
          line_source: l.line_source,
          model_number: l.model_number,
        }));
        const activeVendors = VENDOR_ORDER.filter((v) =>
          vendorHasLines(v, pdfLines, appliances),
        );
        const allViews: { key: ViewKey; label: string }[] = [
          ...BASE_VIEWS,
          ...activeVendors.map((v) => ({ key: v as ViewKey, label: VENDOR_LABELS[v] })),
        ];
        return (
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {!isPastVersion &&
                allViews.map((v) => {
                  const selected = v.key === view;
                  return (
                    <button
                      key={v.key}
                      type="button"
                      onClick={() => setView(v.key)}
                      className={actionButtonClasses(selected ? "primary" : "secondary")}
                    >
                      {v.label}
                    </button>
                  );
                })}
            </div>

            {!isPastVersion && (
              <EstimatePdfDownloadLoader
                view={view}
                estimateName={estimate.name ?? "Estimate"}
                customer={estimate.customers ?? null}
                lines={pdfLines}
                appliances={appliances}
                vendorNotes={vendorNotes}
              />
            )}

          </div>
        );
      })()}


      {lines.length === 0 ? (
        <div className="rounded-[6px] border border-[var(--brand-border)] bg-white p-10 text-center shadow-[var(--shadow-card)]">
          <p className="text-[14px] text-[var(--brand-muted)]">
            No line items yet for this estimate.
          </p>
        </div>
      ) : view === "customer" ? (
        <CustomerView grouped={grouped} grandTotal={grandTotal} />
      ) : view !== "internal" ? (
        <VendorView
          vendor={view}
          lines={lines}
          appliances={appliances}
          vendorNote={vendorNotes[view] ?? null}
        />
      ) : (

        <div className="space-y-8">
          {grouped.map(([section, rows]) => {
            const subtotal = rows.reduce((s, r) => s + (Number(r.line_total) || 0), 0);
            return (
              <section
                key={section}
                className="rounded-[6px] border border-[var(--brand-border)] bg-white shadow-[var(--shadow-card)] overflow-hidden"
              >
                <h2 className="font-display font-bold text-[16px] uppercase tracking-[0.06em] text-[#111] px-5 py-3 border-b border-[var(--brand-border)]">
                  {sectionLabel(section)}
                </h2>

                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="bg-black text-white">
                      <th className="text-left font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">
                        Description
                      </th>
                      <th className="text-left font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">
                        Model #
                      </th>
                      <th className="text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">
                        Qty / Unit
                      </th>
                      <th className="text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">
                        Unit cost
                      </th>
                      <th className="text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">
                        Markup %
                      </th>
                      <th className="text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">
                        Profit
                      </th>
                      <th className="text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">
                        Line total
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const qtyText =
                        r.quantity == null
                          ? null
                          : `${Number(r.quantity)}${r.unit ? ` ${r.unit}` : ""}`;
                      const hasCost = r.quantity != null && r.unit_cost != null;
                      const profit = hasCost
                        ? Number(r.line_total ?? 0) - Number(r.quantity) * Number(r.unit_cost)
                        : null;
                      const lt = r.line_total == null ? null : Number(r.line_total);
                      const dash = <span className="text-muted-foreground">—</span>;
                      return (
                        <tr key={r.id} className="border-t border-[var(--brand-border)]">
                          <td className="px-4 py-2.5 text-[#111]">{(r.display_label && r.display_label.trim()) || r.description || "—"}</td>
                          <td className="px-4 py-2.5 text-[#111] tabular-nums">
                            {r.model_number && r.model_number.trim() ? r.model_number : ""}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-[#111]">
                            {qtyText == null ? dash : qtyText}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-[#111]">
                            {r.unit_cost == null ? dash : usd.format(Number(r.unit_cost))}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-[#111]">
                            {r.margin_pct == null
                              ? dash
                              : `${Math.round(Number(r.margin_pct) * 100)}%`}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-[#111]">
                            {profit == null ? dash : usd.format(profit)}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-[#111]">
                            {lt == null ? dash : usd.format(lt)}
                          </td>
                        </tr>
                      );
                    })}
                    {(() => {
                      const sectionCost = rows.reduce(
                        (s, r) =>
                          r.quantity != null && r.unit_cost != null
                            ? s + Number(r.quantity) * Number(r.unit_cost)
                            : s,
                        0,
                      );
                      const sectionProfit = subtotal - sectionCost;
                      return (
                        <tr className="border-t border-[var(--brand-border)] bg-[var(--brand-bg,#f7f8f8)]">
                          <td
                            colSpan={3}
                            className="px-4 py-2.5 text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] text-[#111]"
                          >
                            Subtotal
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-bold text-[#111]">
                            {usd.format(sectionCost)}
                          </td>
                          <td className="px-4 py-2.5" />
                          <td className="px-4 py-2.5 text-right tabular-nums font-bold text-[#111]">
                            {usd.format(sectionProfit)}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums font-bold text-[#111]">
                            {usd.format(subtotal)}
                          </td>
                        </tr>
                      );
                    })()}

                  </tbody>
                </table>
              </section>
            );
          })}

          {(() => {
            const grandCost = lines.reduce(
              (s, r) =>
                r.quantity != null && r.unit_cost != null
                  ? s + Number(r.quantity) * Number(r.unit_cost)
                  : s,
              0,
            );
            const grandProfit = grandTotal - grandCost;
            return (
              <section className="rounded-[6px] border border-[var(--brand-border)] bg-white shadow-[var(--shadow-card)] overflow-hidden">
                <table className="w-full text-[13px]">
                  <tbody>
                    <tr>
                      <td className="px-4 py-5">
                        <span className="font-display font-bold text-[18px] uppercase tracking-[0.06em] text-[#111]">
                          Grand total
                        </span>
                      </td>
                      <td className="px-4 py-5" />
                      <td className="px-4 py-5" />
                      <td className="px-4 py-5 text-right tabular-nums font-bold text-[#111]">
                        {usd.format(grandCost)}
                      </td>
                      <td className="px-4 py-5" />
                      <td className="px-4 py-5 text-right tabular-nums font-bold text-[#111]">
                        {usd.format(grandProfit)}
                      </td>
                      <td className="px-4 py-5 text-right font-display font-bold text-[24px] tabular-nums text-[#111]">
                        {usd.format(grandTotal)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </section>
            );
          })()}
        </div>
      )}
        </>

    </main>
  );
}

function CustomerView({
  grouped,
  grandTotal,
}: {
  grouped: Array<[string, LineItem[]]>;
  grandTotal: number;
}) {
  return (
    <div className="space-y-8">
      {grouped.map(([section, rows]) => (
        <section
          key={section}
          className="rounded-[6px] border border-[var(--brand-border)] bg-white shadow-[var(--shadow-card)] overflow-hidden"
        >
          <h2 className="font-display font-bold text-[16px] uppercase tracking-[0.06em] text-[#111] px-5 py-3 border-b border-[var(--brand-border)]">
            {sectionLabel(section)}
          </h2>
          <ul className="divide-y divide-[var(--brand-border)]">
            {rows.map((r) => {
              const label =
                (r.display_label && r.display_label.trim()) || r.description || "—";
              const model = r.model_number && r.model_number.trim() ? r.model_number : null;
              if (isAllowanceLine(r)) {
                return (
                  <li key={r.id} className="flex items-center justify-between gap-4 px-5 py-3 text-[13px] text-[#111]">
                    <span>{allowanceBasisText(r)}</span>
                    {model && (
                      <span className="tabular-nums text-[var(--brand-muted)]">{model}</span>
                    )}
                  </li>
                );
              }
              const amt = customerAmountOf(r);
              return (
                <li
                  key={r.id}
                  className="flex items-center justify-between gap-4 px-5 py-3 text-[13px] text-[#111]"
                >
                  <span className="flex-1">{label}</span>
                  {model && (
                    <span className="tabular-nums text-[var(--brand-muted)]">{model}</span>
                  )}
                  {amt != null && (
                    <span className="tabular-nums font-semibold">{usd.format(amt)}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <section className="rounded-[6px] border border-[var(--brand-border)] bg-white shadow-[var(--shadow-card)] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-5">
          <span className="font-display font-bold text-[18px] uppercase tracking-[0.06em] text-[#111]">
            Grand total
          </span>
          <span className="font-display font-bold text-[24px] tabular-nums text-[#111]">
            {usd.format(grandTotal)}
          </span>
        </div>
      </section>
    </div>
  );
}


function VendorView({
  vendor,
  lines,
  appliances,
  vendorNote,
}: {
  vendor: VendorKey;
  lines: LineItem[];
  appliances: AppliancesById;
  vendorNote: string | null;
}) {
  const rows = useMemo(
    () => filterForVendor(vendor, lines as unknown as Parameters<typeof filterForVendor>[1], appliances),
    [vendor, lines, appliances],
  ) as LineItem[];

  const dims = vendor === "granite" ? graniteDimensionSummary(rows) : null;
  const gasKind = vendor === "gas" ? gasTypeSummary(appliances) : null;

  return (
    <div className="space-y-6">
      <section className="rounded-[6px] border border-[var(--brand-border)] bg-white shadow-[var(--shadow-card)] overflow-hidden">
        <h2 className="font-display font-bold text-[16px] uppercase tracking-[0.06em] text-[#111] px-5 py-3 border-b border-[var(--brand-border)]">
          {VENDOR_LABELS[vendor]} — Vendor Copy
        </h2>

        {dims && (
          <div className="mx-5 mt-4 rounded-[4px] border border-[var(--brand-border)] bg-[var(--brand-bg,#f7f8f8)] px-4 py-3">
            <p className="text-[10px] font-sans font-semibold uppercase tracking-[0.12em] text-[var(--brand-muted)] mb-1">
              Fabrication Dimensions
            </p>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-[13px] font-semibold text-[#111]">
              <span>Tops: {dims.tops} SF</span>
              <span>Riser: {dims.riser} SF</span>
              <span>Backsplash: {dims.backsplash} SF</span>
            </div>
          </div>
        )}

        {gasKind && (
          <div className="mx-5 mt-4 rounded-[4px] border border-[var(--brand-border)] bg-[var(--brand-bg,#f7f8f8)] px-4 py-3">
            <p className="text-[10px] font-sans font-semibold uppercase tracking-[0.12em] text-[var(--brand-muted)] mb-1">
              Gas Type
            </p>
            <div className="text-[13px] font-semibold text-[#111]">{gasKind}</div>
          </div>
        )}

        <table className="w-full text-[13px] mt-4">
          <thead>
            <tr className="bg-black text-white">
              <th className="text-left font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">
                Description
              </th>
              <th className="text-right font-sans font-semibold uppercase tracking-[0.5px] text-[11px] px-4 py-2.5">
                Qty / Unit
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const label = vendorLineLabel(
                r as unknown as Parameters<typeof vendorLineLabel>[0],
                vendor,
              );
              const qtyText =
                r.quantity == null
                  ? "—"
                  : `${Number(r.quantity)}${r.unit ? ` ${r.unit}` : ""}`;
              return (
                <tr key={r.id} className="border-t border-[var(--brand-border)]">
                  <td className="px-4 py-2.5 text-[#111]">{label}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-[#111]">{qtyText}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {vendorNote && vendorNote.trim().length > 0 && (
        <section className="rounded-[6px] border border-[var(--brand-border)] bg-white shadow-[var(--shadow-card)] px-5 py-4">
          <p className="text-[10px] font-sans font-semibold uppercase tracking-[0.12em] text-[var(--brand-muted)] mb-2">
            {VENDOR_LABELS[vendor]} Note
          </p>
          <p className="text-[13px] leading-relaxed text-[#111] whitespace-pre-wrap">{vendorNote}</p>
        </section>
      )}
    </div>
  );
}

function NewVersionButton({ estimateId }: { estimateId: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const onClick = async () => {
    if (busy) return;
    const ok = window.confirm(
      "Create a new version of this estimate? A duplicate of the current version will become the new current version.",
    );
    if (!ok) return;
    setBusy(true);
    setErr(null);
    try {
      await cloneEstimateVersion(estimateId);
      window.location.reload();
    } catch (e) {
      const m = e as { message?: string };
      setErr(m.message ?? "Failed to create new version.");
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        className={actionButtonClasses("secondary")}
      >
        <GitBranch className="h-4 w-4" strokeWidth={3} />
        {busy ? "Creating…" : "New version"}
      </button>
      {err && <span className="text-xs text-red-600">{err}</span>}
    </div>
  );
}

function nextVersionLabel(versions: VersionRow[]): string {
  const current = versions.find((v) => v.is_current_version);
  const base = current?.label ?? versions[0]?.label ?? "V1";
  const m = base.match(/^V(\d+)(?:\.(\d+))?$/);
  if (!m) return `${base}.1`;
  const major = Number(m[1]);
  const minor = Number(m[2] ?? 0);
  return `V${major}.${minor + 1}`;
}

function RestoreVersionButton({
  estimateId,
  fromJobId,
  fromLabel,
  nextLabel,
}: {
  estimateId: string;
  fromJobId: string;
  fromLabel: string;
  nextLabel: string;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const onClick = async () => {
    if (busy) return;
    const ok = window.confirm(
      `${fromLabel} will be copied as a new current version (${nextLabel}). Past versions are never modified.`,
    );
    if (!ok) return;
    setBusy(true);
    setErr(null);
    try {
      await cloneEstimateVersion(estimateId, fromJobId);
      window.location.reload();
    } catch (e) {
      const m = e as { message?: string };
      setErr(m.message ?? "Failed to restore version.");
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={actionButtonClasses("secondary")}
      title={err ?? undefined}
    >
      {busy ? "Restoring…" : "Restore"}
    </button>
  );
}

type CustomerOpt = { id: string; full_name: string | null };

function DuplicateEstimateButton({
  estimateId,
  jobType,
  defaultCustomerId,
}: {
  estimateId: string;
  jobType: string | null;
  defaultCustomerId: string | null;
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
    uniqueEstimateName(base, null)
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
        className={actionButtonClasses("secondary")}
      >
        <Copy className="h-4 w-4" strokeWidth={3} />
        Duplicate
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



