// Switch a contract to a different estimate and refresh its snapshot from
// the new estimate's CURRENT version. Mirrors the Apply flow in
// NegotiationPanel — same fields, same conversions, same fee helper.
// Does NOT clone or recompute the estimate; it just reads the current
// version. Draws are intentionally not touched.

import { supabase } from "@/integrations/supabase/client";
import { estimatePdfFilename } from "@/lib/utils";
import { writeContractFees } from "@/lib/contractFees";
import { defaultScopeFor, isDefaultScope } from "@/lib/defaultScope";
import type { ContractType } from "@/components/valor/ContractPanel";


type LineItem = {
  section: string | null;
  quantity: number | null;
  unit_cost: number | null;
  line_total: number | null;
};

export type SwitchContractEstimateResult = {
  estimate_id: string;
  cost_amount: number;
  grand_total: number;
  appliance_price_total: number;
  appliance_cost_total: number;
  markup_override_pct: number | null; // whole percent on contracts
  estimate_title: string;
  estimate_date: string;
  overhead_amount: number | null;
  profit_amount: number | null;
  profit_pct: number | null;
  scope_description: string;
  scope_hand_edited: boolean; // true = kept user text; false = refreshed to default
};


function todayISO(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export async function switchContractEstimate(args: {
  contractId: string;
  newEstimateId: string;
  contractType: ContractType;
  overheadPct: number | null;
}): Promise<SwitchContractEstimateResult> {
  const { contractId, newEstimateId, contractType, overheadPct } = args;

  // 1. New estimate's current job (for markup override + line_items).
  const jobRes = await supabase
    .from("jobs")
    .select("id, markup_override_pct")
    .eq("estimate_id", newEstimateId)
    .eq("is_current_version", true)
    .maybeSingle();
  if (jobRes.error) throw new Error(jobRes.error.message);
  const job = jobRes.data as { id: string; markup_override_pct: number | null } | null;
  if (!job) throw new Error("No current job version found for the selected estimate.");

  // 2. Sum line_items for the snapshot totals.
  const liRes = await supabase
    .from("line_items")
    .select("section, quantity, unit_cost, line_total")
    .eq("job_id", job.id);
  if (liRes.error) throw new Error(liRes.error.message);
  const lines = (liRes.data ?? []) as LineItem[];

  let totalCost = 0;
  let grandTotal = 0;
  let appliancePriceTotal = 0;
  let applianceCostTotal = 0;
  for (const l of lines) {
    const qty = Number(l.quantity ?? 0);
    const uc = Number(l.unit_cost ?? 0);
    const lt = Number(l.line_total ?? 0);
    totalCost += qty * uc;
    grandTotal += lt;
    if ((l.section ?? "").toLowerCase() === "appliances") {
      appliancePriceTotal += lt;
      applianceCostTotal += qty * uc;
    }
  }

  // 3. Estimate title / date + job_type for the scope-refresh decision.
  const estRes = await supabase
    .from("estimates")
    .select("name, job_type")
    .eq("id", newEstimateId)
    .maybeSingle();
  if (estRes.error) throw new Error(estRes.error.message);
  const estData = estRes.data as { name: string | null; job_type: string | null } | null;
  const estName = estData?.name ?? "Estimate";
  const newJobType = estData?.job_type ?? null;
  const estimate_title = estimatePdfFilename(estName);
  const estimate_date = todayISO();

  // contracts.markup_override_pct is stored as WHOLE percent (25 = 25%);
  // jobs.markup_override_pct is a fraction (0.25). Preserve null.
  const markup_override_pct =
    job.markup_override_pct == null ? null : Number(job.markup_override_pct) * 100;

  // Scope: refresh only when blank OR still equal to a known default.
  const curRes = await supabase
    .from("contracts")
    .select("scope_description")
    .eq("id", contractId)
    .maybeSingle();
  if (curRes.error) throw new Error(curRes.error.message);
  const currentScope =
    (curRes.data as { scope_description: string | null } | null)?.scope_description ?? "";
  const scope_hand_edited = !isDefaultScope(currentScope);
  const scope_description = scope_hand_edited
    ? currentScope
    : defaultScopeFor(newJobType);

  // 4. Snapshot onto the contract (same fields Apply writes, plus estimate_id).
  const snapshot: Record<string, unknown> = {
    estimate_id: newEstimateId,
    cost_amount: totalCost,
    grand_total: grandTotal,
    markup_override_pct,
    appliance_price_total: appliancePriceTotal,
    appliance_cost_total: applianceCostTotal,
    estimate_title,
    estimate_date,
    source_job_id: job.id,
  };
  if (!scope_hand_edited) {
    snapshot.scope_description = scope_description;
  }
  const upd = await supabase.from("contracts").update(snapshot).eq("id", contractId);
  if (upd.error) throw new Error("contract snapshot failed: " + upd.error.message);

  // 5. Fees via the shared helper (writes nulls for lump_sum).
  const fee = await writeContractFees(contractId, {
    contract_type: contractType,
    cost_amount: totalCost,
    grand_total: grandTotal,
    overhead_pct: overheadPct,
  });

  return {
    estimate_id: newEstimateId,
    cost_amount: totalCost,
    grand_total: grandTotal,
    appliance_price_total: appliancePriceTotal,
    appliance_cost_total: applianceCostTotal,
    markup_override_pct,
    estimate_title,
    estimate_date,
    overhead_amount: fee.overhead_amount,
    profit_amount: fee.profit_amount,
    profit_pct: fee.profit_pct,
    scope_description,
    scope_hand_edited,
  };
}

