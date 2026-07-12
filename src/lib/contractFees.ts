// Shared helper: persist computed fee columns (overhead_amount, profit_amount,
// profit_pct) onto a contracts row. All math delegates to contract.ts
// (frozen). Lump Sum writes nulls — those columns are meaningless there.

import { supabase } from "@/integrations/supabase/client";
import { computeContractFees, type ContractFees } from "@/lib/contract";
import type { ContractType } from "@/components/valor/ContractPanel";

export type FeeSnapshot = {
  overhead_amount: number | null;
  profit_amount: number | null;
  profit_pct: number | null;
};

/**
 * Compute + write fee columns for a contract. Returns the values written so
 * the caller can update local UI without re-reading. Skips the math (writes
 * nulls) for lump_sum, or when the inputs are missing/invalid.
 */
export async function writeContractFees(
  contractId: string,
  input: {
    contract_type: ContractType;
    cost_amount: number | null;
    grand_total: number | null;
    overhead_pct: number | null;
  },
): Promise<FeeSnapshot & { fees: ContractFees | null }> {
  let payload: FeeSnapshot = {
    overhead_amount: null,
    profit_amount: null,
    profit_pct: null,
  };
  let fees: ContractFees | null = null;

  if (
    input.contract_type !== "lump_sum" &&
    input.cost_amount != null &&
    Number(input.cost_amount) > 0 &&
    input.grand_total != null &&
    Number.isFinite(Number(input.grand_total)) &&
    input.overhead_pct != null &&
    Number.isFinite(Number(input.overhead_pct))
  ) {
    fees = computeContractFees({
      costAmount: Number(input.cost_amount),
      grandTotal: Number(input.grand_total),
      overheadPct: Number(input.overhead_pct),
    });
    payload = {
      overhead_amount: fees.overheadAmount,
      profit_amount: fees.profitAmount,
      profit_pct: fees.profitPct,
    };
  }

  const upd = await supabase.from("contracts").update(payload).eq("id", contractId);
  if (upd.error) throw new Error("contract fees write failed: " + upd.error.message);

  return { ...payload, fees };
}
