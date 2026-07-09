import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { sortSections } from "@/lib/section-order";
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
import { ContractPanel } from "@/components/valor/ContractPanel";



export const Route = createFileRoute("/estimates/$estimateId")({
  head: () => ({ meta: [{ title: "Estimate — Valor Estimator" }] }),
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


function ViewEstimate() {
  const { estimateId } = Route.useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<EstimateRow | null>(null);
  const [lines, setLines] = useState<LineItem[]>([]);
  const [summaryTotal, setSummaryTotal] = useState<number | null>(null);
  const [view, setView] = useState<ViewKey>("internal");
  const [tab, setTab] = useState<"estimate" | "contract">("estimate");
  const [appliances, setAppliances] = useState<AppliancesById>(new Map());
  const [vendorNotes, setVendorNotes] = useState<VendorNotes>(EMPTY_NOTES);


  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const estRes = await supabase
          .from("estimates")
          .select("id, name, status, job_type, customer_id, customers(full_name, address_line1, address_line2, city, state, postal_code)")
          .eq("id", estimateId)
          .maybeSingle();
        if (estRes.error) throw new Error(estRes.error.message);
        if (!estRes.data) throw new Error("Estimate not found.");
        if (cancelled) return;
        setEstimate(estRes.data as unknown as EstimateRow);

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
        const jobId = jobRow?.id;
        if (!cancelled && jobRow) {
          setVendorNotes({
            granite: jobRow.vendor_note_granite ?? null,
            plumbing: jobRow.vendor_note_plumbing ?? null,
            electric: jobRow.vendor_note_electric ?? null,
            gas: jobRow.vendor_note_gas ?? null,
          });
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
        }

        const sumRes = await supabase
          .from("estimate_summaries")
          .select("grand_total")
          .eq("id", estimateId)
          .maybeSingle();
        if (!sumRes.error && sumRes.data && !cancelled) {
          const s = sumRes.data as SummaryRow;
          setSummaryTotal(s.grand_total == null ? null : Number(s.grand_total));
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
  }, [estimateId]);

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
        {estimate.status === "draft" && (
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

      <div className="mb-6 flex gap-2 border-b border-[var(--brand-border)]">
        {(["estimate", "contract"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-4 py-2 text-[13px] font-semibold uppercase tracking-[0.06em] border-b-2 -mb-px ${
              tab === t
                ? "border-[#111] text-[#111]"
                : "border-transparent text-[var(--brand-muted)] hover:text-[#111]"
            }`}
          >
            {t === "estimate" ? "Estimate" : "Contract"}
          </button>
        ))}
      </div>

      {tab === "contract" ? (
        (() => {
          const c = estimate.customers;
          const addr = c
            ? [
                c.address_line1,
                c.address_line2,
                [c.city, c.state, c.postal_code].filter(Boolean).join(" ").trim(),
              ]
                .filter((s) => s && String(s).trim().length > 0)
                .join(", ")
            : "";
          const costAmount = lines.reduce(
            (s, r) =>
              r.quantity != null && r.unit_cost != null
                ? s + Number(r.quantity) * Number(r.unit_cost)
                : s,
            0,
          );
          return (
            <ContractPanel
              estimateId={estimate.id}
              estimateName={estimate.name}
              jobType={estimate.job_type}
              customerName={customerName}
              customerAddress={addr}
              grandTotal={grandTotal}
              costAmount={costAmount}
            />
          );
        })()
      ) : (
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
              {allViews.map((v) => {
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
            <EstimatePdfDownloadLoader
              view={view}
              estimateName={estimate.name ?? "Estimate"}
              customer={estimate.customers ?? null}
              lines={pdfLines}
              appliances={appliances}
              vendorNotes={vendorNotes}
            />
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
      )}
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
