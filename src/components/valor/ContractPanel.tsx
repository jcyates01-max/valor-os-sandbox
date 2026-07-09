import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { actionButtonClasses } from "@/components/valor/ActionButton";
import { estimatePdfFilename } from "@/lib/utils";

type ContractType = "lump_sum" | "cost_plus" | "cost_plus_management";

const CONTRACT_TYPES: { value: ContractType; label: string }[] = [
  { value: "lump_sum", label: "Lump Sum" },
  { value: "cost_plus", label: "Cost Plus" },
  { value: "cost_plus_management", label: "Cost Plus + Management" },
];

const FL_COUNTIES = [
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

const DEFAULT_ODK_SCOPE =
  "Fabrication and installation of outdoor cabinetry, countertops, and appliances. Electrical, plumbing, and gas hook-ups as specified in the estimate. Tile, stone, or cladding finishes. Non-structural framing or aluminum components.";

const ODK_JOB_TYPES = new Set(["ODK Aluminum", "ODK HDPE", "ODK Composite"]);

function strapLinkFor(county: string): string | null {
  if (county === "Lee") return "https://www.leepa.org";
  if (county === "Collier") return "https://www.collierappraiser.com";
  return null;
}

function today(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

type ContractRow = {
  id: string;
  estimate_id: string;
  contract_type: ContractType;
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
  completion_days: number | null;
  start_date: string | null;
  notes: string | null;
  created_at: string;
};

export type ContractPanelProps = {
  estimateId: string;
  estimateName: string | null;
  jobType: string | null;
  customerName: string | null;
  customerAddress: string;
  grandTotal: number;
  costAmount: number;
};

const labelCls = "text-[11px] font-sans font-semibold uppercase tracking-[0.08em] text-[var(--brand-muted)] mb-1 block";
const inputCls =
  "w-full rounded-[4px] border border-[var(--brand-border)] bg-white px-3 py-2 text-[13px] text-[#111] focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent,#111)]";

export function ContractPanel(props: ContractPanelProps) {
  const { estimateId, estimateName, jobType, customerName, customerAddress, grandTotal, costAmount } = props;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [contract, setContract] = useState<ContractRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [createType, setCreateType] = useState<ContractType>("lump_sum");

  async function loadLatest() {
    setLoading(true);
    setError(null);
    const { data, error } = await supabase
      .from("contracts")
      .select("*")
      .eq("estimate_id", estimateId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) setError(error.message);
    setContract((data as unknown as ContractRow) ?? null);
    setLoading(false);
  }

  useEffect(() => {
    loadLatest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estimateId]);

  async function createContract(type: ContractType) {
    setCreating(true);
    setError(null);
    try {
      const bs = await supabase
        .from("business_settings")
        .select("overhead_pct")
        .limit(1)
        .maybeSingle();
      if (bs.error) throw new Error(bs.error.message);
      const overheadPct = bs.data?.overhead_pct;
      if (overheadPct == null) {
        throw new Error("Could not read overhead_pct from business_settings.");
      }
      const propertyAddress = customerAddress;
      const isOdk = jobType != null && ODK_JOB_TYPES.has(jobType);
      const insert = {
        estimate_id: estimateId,
        contract_type: type,
        overhead_pct: overheadPct,
        owner1_name: customerName ?? "",
        property_address: propertyAddress,
        owner_mailing_address: propertyAddress,
        county: "Lee",
        estimate_title: estimatePdfFilename(estimateName ?? "Estimate"),
        estimate_date: today(),
        grand_total: grandTotal,
        cost_amount: costAmount,
        scope_description: isOdk ? DEFAULT_ODK_SCOPE : "",
      };
      const ins = await supabase.from("contracts").insert(insert).select("*").single();
      if (ins.error) throw new Error(ins.error.message);
      setContract(ins.data as unknown as ContractRow);
    } catch (e) {
      setError((e as { message?: string }).message ?? "Failed to create contract.");
    } finally {
      setCreating(false);
    }
  }

  if (loading) {
    return <p className="text-sm text-muted-foreground">Loading contract…</p>;
  }

  if (!contract) {
    return (
      <section className="rounded-[6px] border border-[var(--brand-border)] bg-white p-8 shadow-[var(--shadow-card)]">
        <h2 className="font-display font-bold text-[16px] uppercase tracking-[0.06em] text-[#111] mb-4">
          Create Contract
        </h2>
        <p className="text-[13px] text-[var(--brand-muted)] mb-4">
          No contract exists for this estimate. Choose a contract type to create one.
        </p>
        <div className="space-y-2 mb-6">
          {CONTRACT_TYPES.map((t) => (
            <label key={t.value} className="flex items-center gap-2 text-[13px] text-[#111]">
              <input
                type="radio"
                name="contract-type"
                value={t.value}
                checked={createType === t.value}
                onChange={() => setCreateType(t.value)}
              />
              {t.label}
            </label>
          ))}
        </div>
        {error && <p className="text-[13px] text-red-600 mb-3">{error}</p>}
        <button
          type="button"
          disabled={creating}
          onClick={() => createContract(createType)}
          className={actionButtonClasses("primary")}
        >
          {creating ? "Creating…" : "Create Contract"}
        </button>
      </section>
    );
  }

  return (
    <ContractForm
      key={contract.id}
      initial={contract}
      onSaved={(row) => setContract(row)}
      onNewContract={async () => {
        setContract(null);
        setCreateType("lump_sum");
      }}
      globalError={error}
    />
  );
}

function ContractForm({
  initial,
  onSaved,
  onNewContract,
  globalError,
}: {
  initial: ContractRow;
  onSaved: (row: ContractRow) => void;
  onNewContract: () => void;
  globalError: string | null;
}) {
  const [row, setRow] = useState<ContractRow>(initial);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(globalError);

  function upd<K extends keyof ContractRow>(k: K, v: ContractRow[K]) {
    setRow((r) => ({ ...r, [k]: v }));
  }

  async function save() {
    setSaving(true);
    setMsg(null);
    setErr(null);
    const payload = {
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
      completion_days: row.completion_days,
      start_date: row.start_date,
      notes: row.notes,
    };
    const res = await supabase.from("contracts").update(payload).eq("id", row.id).select("*").single();
    if (res.error) {
      setErr(res.error.message);
    } else {
      const updated = res.data as unknown as ContractRow;
      setRow(updated);
      onSaved(updated);
      setMsg("Saved.");
    }
    setSaving(false);
  }

  const strapLink = useMemo(() => strapLinkFor(row.county ?? ""), [row.county]);
  const isLumpSum = row.contract_type === "lump_sum";
  const isCostPlus = row.contract_type === "cost_plus";
  const isCPM = row.contract_type === "cost_plus_management";
  const typeLabel = CONTRACT_TYPES.find((t) => t.value === row.contract_type)?.label ?? row.contract_type;

  return (
    <section className="rounded-[6px] border border-[var(--brand-border)] bg-white p-6 shadow-[var(--shadow-card)] space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display font-bold text-[16px] uppercase tracking-[0.06em] text-[#111]">
            Contract — {typeLabel}
          </h2>
          <p className="text-[11px] text-[var(--brand-muted)] mt-1">
            Overhead % (snapshot): {row.overhead_pct ?? "—"}
          </p>
        </div>
        <button type="button" onClick={onNewContract} className={actionButtonClasses("secondary")}>
          New Contract
        </button>
      </div>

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
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
        </div>
      )}

      <div>
        <h3 className="text-[13px] font-semibold text-[#111] mb-3">Money</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className={labelCls}>Grand total ($)</label>
            <input type="number" step="0.01" className={inputCls} value={row.grand_total ?? ""} onChange={(e) => upd("grand_total", e.target.value === "" ? null : Number(e.target.value))} />
          </div>
          {(isCostPlus || isCPM) && (
            <div>
              <label className={labelCls}>Cost amount ($)</label>
              <input type="number" step="0.01" className={inputCls} value={row.cost_amount ?? ""} onChange={(e) => upd("cost_amount", e.target.value === "" ? null : Number(e.target.value))} />
            </div>
          )}
          {isCPM && (
            <div>
              <label className={labelCls}>Management rate ($/hr)</label>
              <input type="number" step="0.01" className={inputCls} value={row.management_hourly_rate ?? ""} onChange={(e) => upd("management_hourly_rate", e.target.value === "" ? null : Number(e.target.value))} />
            </div>
          )}
        </div>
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
      </div>

      <div>
        <label className={labelCls}>Notes</label>
        <textarea className={inputCls} rows={4} value={row.notes ?? ""} onChange={(e) => upd("notes", e.target.value)} />
      </div>

      {err && <p className="text-[13px] text-red-600">{err}</p>}
      {msg && <p className="text-[13px] text-green-700">{msg}</p>}

      <div className="flex justify-end">
        <button type="button" disabled={saving} onClick={save} className={actionButtonClasses("primary")}>
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
    </section>
  );
}
