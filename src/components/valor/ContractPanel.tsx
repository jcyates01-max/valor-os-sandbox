import { forwardRef, useImperativeHandle, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { actionButtonClasses } from "@/components/valor/ActionButton";
import { NegotiationPanel } from "@/components/valor/NegotiationPanel";
import { DrawSchedule, FeeLines } from "@/components/valor/ContractExtras";
import { SourceDocumentsSection } from "@/components/valor/SourceDocumentsSection";
import { writeContractFees } from "@/lib/contractFees";
import { defaultScopeFor } from "@/lib/defaultScope";
import { estimatePdfFilename } from "@/lib/utils";



export type ContractType = "lump_sum" | "cost_plus" | "cost_plus_management";
export type ContractStatus = "draft" | "sent" | "approved";

export const CONTRACT_TYPES: { value: ContractType; label: string }[] = [
  { value: "lump_sum", label: "Lump Sum" },
  { value: "cost_plus", label: "Cost Plus" },
  { value: "cost_plus_management", label: "Cost Plus + Management" },
];

export const CONTRACT_TYPE_LABEL: Record<ContractType, string> = {
  lump_sum: "Lump Sum",
  cost_plus: "Cost Plus",
  cost_plus_management: "Cost Plus + Management",
};

export const FL_COUNTIES = [
  "Alachua","Baker","Bay","Bradford","Brevard","Broward","Calhoun","Charlotte",
  "Citrus","Clay","Collier","Columbia","DeSoto","Dixie","Duval","Escambia",
  "Flagler","Franklin","Gadsden","Gilchrist","Glades","Gulf","Hamilton",
  "Hardee","Hendry","Hernando","Highlands","Hillsborough","Holmes",
  "Indian River","Jackson","Jefferson","Lafayette","Lake","Lee","Leon",
  "Levy","Liberty","Madison","Manatee","Marion","Martin","Miami-Dade",
  "Monroe","Nassau","Okaloosa","Okeechobee","Orange","Osceola","Palm Beach",
  "Pasco","Pinellas","Polk","Putnam","St. Johns","St. Lucie","Santa Rosa",
  "Sarasota","Seminole","Sumter","Suwannee","Taylor","Union","Volusia",
  "Wakulla","Walton","Washington",
];




export function strapLinkFor(county: string): string | null {
  if (county === "Lee") return "https://www.leepa.org";
  if (county === "Collier") return "https://www.collierappraiser.com";
  return null;
}

export function todayISO(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export type ContractRow = {
  id: string;
  customer_id: string | null;
  estimate_id: string;
  contract_type: ContractType;
  status: ContractStatus | null;
  status_changed_at: string | null;
  overhead_pct: number | null;
  execution_date: string | null;
  owner1_name: string | null;
  owner2_name: string | null;
  owner_mailing_address: string | null;
  property_address: string | null;
  strap_number: string | null;
  county: string | null;
  estimate_title: string | null;
  estimate_date: string | null;
  scope_description: string | null;
  grand_total: number | null;
  cost_amount: number | null;
  management_hourly_rate: number | null;
  include_completion_terms: boolean | null;
  include_notary: boolean | null;
  completion_days: number | null;
  start_date: string | null;
  notes: string | null;
  overhead_amount: number | null;
  profit_amount: number | null;
  profit_pct: number | null;
  frameplan_file_id: string | null;
  appliance_price_total: number | null;
  appliance_cost_total: number | null;
  markup_override_pct: number | null;
  source_job_id: string | null;
  created_at: string;
};


/**
 * Create a new contract row for a customer + estimate. Runs the full prefill
 * pipeline (business_settings.overhead_pct, customer address, estimate name,
 * grand_total, cost_amount, ODK default scope) and always sets customer_id.
 */
export async function createContractForCustomer(args: {
  customerId: string;
  estimateId: string;
  contractType: ContractType;
}): Promise<ContractRow> {
  const { customerId, estimateId, contractType } = args;

  const bs = await supabase
    .from("business_settings")
    .select("overhead_pct")
    .limit(1)
    .maybeSingle();
  if (bs.error) throw new Error(bs.error.message);
  const overheadPct = (bs.data as { overhead_pct: number | null } | null)?.overhead_pct;
  if (overheadPct == null) {
    throw new Error("Could not read overhead_pct from business_settings.");
  }

  const custRes = await supabase
    .from("customers")
    .select("full_name, address_line1, address_line2, city, state, postal_code")
    .eq("id", customerId)
    .maybeSingle();
  if (custRes.error) throw new Error(custRes.error.message);
  const c = custRes.data as {
    full_name: string | null;
    address_line1: string | null;
    address_line2: string | null;
    city: string | null;
    state: string | null;
    postal_code: string | null;
  } | null;
  const propertyAddress = c
    ? [
        c.address_line1,
        c.address_line2,
        [c.city, c.state, c.postal_code].filter(Boolean).join(" ").trim(),
      ]
        .filter((s) => s && String(s).trim().length > 0)
        .join(", ")
    : "";

  const estRes = await supabase
    .from("estimates")
    .select("name, job_type")
    .eq("id", estimateId)
    .maybeSingle();
  if (estRes.error) throw new Error(estRes.error.message);
  const est = estRes.data as { name: string | null; job_type: string | null } | null;

  const sumRes = await supabase
    .from("estimate_summaries")
    .select("grand_total")
    .eq("id", estimateId)
    .maybeSingle();
  const grandTotal =
    sumRes.data && (sumRes.data as { grand_total: number | null }).grand_total != null
      ? Number((sumRes.data as { grand_total: number | null }).grand_total)
      : 0;

  // Compute cost amount (sum qty * unit_cost) from current line items and
  // capture the current version's job id for source_job_id snapshotting.
  let costAmount = 0;
  let sourceJobId: string | null = null;
  const jobRes = await supabase
    .from("jobs")
    .select("id")
    .eq("estimate_id", estimateId)
    .eq("is_current_version", true)
    .maybeSingle();
  if (!jobRes.error && jobRes.data) {
    const jobId = (jobRes.data as { id: string }).id;
    sourceJobId = jobId;
    const liRes = await supabase
      .from("line_items")
      .select("quantity, unit_cost")
      .eq("job_id", jobId);
    if (!liRes.error && liRes.data) {
      for (const r of liRes.data as Array<{ quantity: number | null; unit_cost: number | null }>) {
        if (r.quantity != null && r.unit_cost != null) {
          costAmount += Number(r.quantity) * Number(r.unit_cost);
        }
      }
    }
  }

  const insert = {
    customer_id: customerId,
    estimate_id: estimateId,
    contract_type: contractType,
    status: "draft" as ContractStatus,
    overhead_pct: overheadPct,
    execution_date: todayISO(),
    owner1_name: c?.full_name ?? "",
    property_address: propertyAddress,
    owner_mailing_address: propertyAddress,
    county: "Lee",
    estimate_title: estimatePdfFilename(est?.name ?? "Estimate"),
    estimate_date: todayISO(),
    grand_total: grandTotal,
    cost_amount: costAmount,
    scope_description: defaultScopeFor(est?.job_type),
    source_job_id: sourceJobId,
  };

  const ins = await supabase.from("contracts").insert(insert).select("*").single();
  if (ins.error) throw new Error(ins.error.message);
  return ins.data as unknown as ContractRow;
}

const labelCls =
  "text-[11px] font-sans font-semibold uppercase tracking-[0.08em] text-[var(--brand-muted)] mb-1 block";
const inputCls =
  "w-full rounded-[4px] border border-[var(--brand-border)] bg-white px-3 py-2 text-[13px] text-[#111] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent,#111)]";

export type ContractFormHandle = { save: () => Promise<boolean> };

export const ContractForm = forwardRef<
  ContractFormHandle,
  {
    initial: ContractRow;
    onSaved?: (row: ContractRow) => void;
    hideSaveButton?: boolean;
  }
>(function ContractForm({ initial, onSaved, hideSaveButton }, ref) {
  const [row, setRow] = useState<ContractRow>(initial);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  function upd<K extends keyof ContractRow>(k: K, v: ContractRow[K]) {
    setRow((r) => ({ ...r, [k]: v }));
  }

  async function save(): Promise<boolean> {
    setSaving(true);
    setMsg(null);
    setErr(null);
    const payload = {
      contract_type: row.contract_type,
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
      management_hourly_rate: row.management_hourly_rate,
      include_completion_terms: row.include_completion_terms,
      include_notary: row.include_notary,
      completion_days: row.completion_days,
      start_date: row.start_date,
      notes: row.notes,
      frameplan_file_id: row.frameplan_file_id,
    };
    const res = await supabase.from("contracts").update(payload).eq("id", row.id).select("*").single();
    let ok = false;
    if (res.error) {
      setErr(res.error.message);
    } else {
      let updated = res.data as unknown as ContractRow;
      // Recompute and persist fee columns so they always match the stored
      // cost/total/overhead trio. Lump Sum writes nulls.
      try {
        const fees = await writeContractFees(row.id, {
          contract_type: updated.contract_type,
          cost_amount: updated.cost_amount,
          grand_total: updated.grand_total,
          overhead_pct: updated.overhead_pct,
        });
        updated = {
          ...updated,
          overhead_amount: fees.overhead_amount,
          profit_amount: fees.profit_amount,
          profit_pct: fees.profit_pct,
        };
      } catch (e) {
        setErr((e as { message?: string }).message ?? "Failed to write contract fees.");
      }
      setRow(updated);
      onSaved?.(updated);
      setMsg("Saved.");
      ok = true;
    }
    setSaving(false);
    return ok;
  }


  useImperativeHandle(ref, () => ({ save }));


  const strapLink = useMemo(() => strapLinkFor(row.county ?? ""), [row.county]);
  const isLumpSum = row.contract_type === "lump_sum";
  const isCPM = row.contract_type === "cost_plus_management";
  const typeLabel = CONTRACT_TYPE_LABEL[row.contract_type];
  const isDraft = (row.status ?? "draft") === "draft";

  return (
    <section className="rounded-[6px] border border-[var(--brand-border)] bg-white p-6 shadow-[var(--shadow-card)] space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-[16px] uppercase tracking-[0.06em] text-[#111]">
            Contract — {typeLabel}
          </h2>
          <p className="text-[11px] text-[var(--brand-muted)] mt-1">
            Overhead % (snapshot): {row.overhead_pct ?? "—"}
          </p>
        </div>
        <div className="min-w-[220px]">
          <label className={labelCls}>Contract type</label>
          {isDraft ? (
            <select
              className={inputCls}
              value={row.contract_type}
              onChange={(e) => upd("contract_type", e.target.value as ContractType)}
            >
              {CONTRACT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          ) : (
            <p className="text-[13px] text-[#111]">{typeLabel}</p>
          )}
        </div>
      </div>

      {row.customer_id && isDraft && (
        <SourceDocumentsSection
          customerId={row.customer_id}
          contractId={row.id}
          contractType={row.contract_type}
          overheadPct={row.overhead_pct}
          frameplanFileId={row.frameplan_file_id}
          estimateId={row.estimate_id}
          onFrameplanChange={(id) => upd("frameplan_file_id", id)}
          onEstimateSwitched={(patch) => {
            setRow((r) => ({ ...r, ...patch }));
            onSaved?.({ ...row, ...patch });
          }}
        />
      )}

      <div>
        <h3 className="text-[13px] font-semibold text-[#111] mb-3">Parties & Property</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Execution date</label>
            <input type="date" className={inputCls} value={row.execution_date ?? ""} onChange={(e) => upd("execution_date", e.target.value || null)} />
          </div>
          <div>
            <label className={labelCls}>County</label>
            <select className={inputCls} value={row.county ?? "Lee"} onChange={(e) => upd("county", e.target.value)}>
              {FL_COUNTIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Owner 1 name</label>
            <input type="text" className={inputCls} value={row.owner1_name ?? ""} onChange={(e) => upd("owner1_name", e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Owner 2 name (optional)</label>
            <input type="text" className={inputCls} value={row.owner2_name ?? ""} onChange={(e) => upd("owner2_name", e.target.value || null)} />
          </div>
          <div className="md:col-span-2">
            <label className={labelCls}>Owner mailing address</label>
            <input type="text" className={inputCls} value={row.owner_mailing_address ?? ""} onChange={(e) => upd("owner_mailing_address", e.target.value)} />
          </div>
          <div className="md:col-span-2">
            <label className={labelCls}>Property address</label>
            <input type="text" className={inputCls} value={row.property_address ?? ""} onChange={(e) => upd("property_address", e.target.value)} />
          </div>
          <div className="md:col-span-2">
            <label className={labelCls}>STRAP number</label>
            <div className="flex items-center gap-3">
              <input type="text" className={inputCls} value={row.strap_number ?? ""} onChange={(e) => upd("strap_number", e.target.value)} />
              {strapLink && (
                <a href={strapLink} target="_blank" rel="noreferrer" className="text-[12px] text-primary hover:underline whitespace-nowrap">
                  Lookup ↗
                </a>
              )}
            </div>
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-[13px] font-semibold text-[#111] mb-3">Exhibit A</h3>
        <div className="grid grid-cols-1 gap-4">
          <div>
            <label className={labelCls}>Estimate title</label>
            <input type="text" className={inputCls} value={row.estimate_title ?? ""} onChange={(e) => upd("estimate_title", e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Estimate date</label>
            <input type="date" className={inputCls} value={row.estimate_date ?? ""} onChange={(e) => upd("estimate_date", e.target.value || null)} />
          </div>
        </div>
      </div>

      {isLumpSum && (
        <div>
          <h3 className="text-[13px] font-semibold text-[#111] mb-3">Scope</h3>
          <label className={labelCls}>Scope description</label>
          <textarea
            className={inputCls}
            rows={5}
            value={row.scope_description ?? ""}
            onChange={(e) => upd("scope_description", e.target.value)}
          />
          <p className="text-[11px] text-[var(--brand-muted)] mt-1.5">
            One line per bullet — each line prints as a bullet in the contract.
          </p>
        </div>
      )}

      <NegotiationPanel
        contractId={row.id}
        estimateId={row.estimate_id}
        contractType={row.contract_type}
        overheadPct={row.overhead_pct}
        isDraft={isDraft}
        onApplied={(next) => setRow((r) => ({ ...r, ...next }))}
      />



      {isCPM && (
        <div>
          <h3 className="text-[13px] font-semibold text-[#111] mb-3">Management</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Management rate ($/hr)</label>
              <input
                type="number"
                step="0.01"
                className={inputCls}
                value={row.management_hourly_rate ?? ""}
                onChange={(e) =>
                  upd(
                    "management_hourly_rate",
                    e.target.value === "" ? null : Number(e.target.value),
                  )
                }
              />
            </div>
          </div>
        </div>
      )}

      {!isLumpSum && (
        <div>
          <h3 className="text-[13px] font-semibold text-[#111] mb-3">Money</h3>
          <FeeLines
            contractType={row.contract_type}
            costAmount={row.cost_amount}
            grandTotal={row.grand_total}
            overheadPct={row.overhead_pct}
            managementHourlyRate={row.management_hourly_rate}
          />
          <p className="text-[11px] text-[var(--brand-muted)] mt-2">
            Fees are recomputed and saved when you Save the contract.
          </p>
        </div>
      )}

      <div>
        <h3 className="text-[13px] font-semibold text-[#111] mb-3">Draw Schedule</h3>
        <DrawSchedule
          contractId={row.id}
          grandTotal={row.grand_total}
          editable={isDraft}
        />
      </div>



      <div>
        <h3 className="text-[13px] font-semibold text-[#111] mb-3">Completion Terms</h3>
        <label className="flex items-center gap-2 text-[13px] text-[#111] mb-3">
          <input
            type="checkbox"
            checked={!!row.include_completion_terms}
            onChange={(e) => upd("include_completion_terms", e.target.checked)}
          />
          Include completion terms
        </label>
        {row.include_completion_terms && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Completion days</label>
              <input type="number" className={inputCls} value={row.completion_days ?? ""} onChange={(e) => upd("completion_days", e.target.value === "" ? null : Number(e.target.value))} />
            </div>
            <div>
              <label className={labelCls}>Start date</label>
              <input type="date" className={inputCls} value={row.start_date ?? ""} onChange={(e) => upd("start_date", e.target.value || null)} />
            </div>
          </div>
        )}
        <label className="mt-3 flex items-center gap-2 text-[13px] text-[#111]">
          <input
            type="checkbox"
            checked={!!row.include_notary}
            disabled={!isDraft}
            onChange={(e) => upd("include_notary", e.target.checked)}
          />
          Include notary section
        </label>
      </div>

      <div>
        <label className={labelCls}>Notes</label>
        <textarea className={inputCls} rows={4} value={row.notes ?? ""} onChange={(e) => upd("notes", e.target.value)} />
      </div>

      {err && <p className="text-[13px] text-red-600">{err}</p>}
      {msg && <p className="text-[13px] text-green-700">{msg}</p>}

      {!hideSaveButton && (
        <div className="flex justify-end">
          <button type="button" disabled={saving} onClick={save} className={actionButtonClasses("primary")}>
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      )}
    </section>
  );
});

