import { supabase } from "@/integrations/supabase/client";

const BUCKET = "customer-files";

export async function fetchContractPdfCount(contractId: string): Promise<number> {
  const { count, error } = await supabase
    .from("customer_files")
    .select("id", { count: "exact", head: true })
    .eq("contract_id", contractId)
    .eq("file_type", "contract");
  if (error) throw error;
  return count ?? 0;
}

export async function deleteContractCascade(contractId: string): Promise<void> {
  // 1. Fetch generated-PDF customer_files rows scoped to this contract.
  const filesRes = await supabase
    .from("customer_files")
    .select("id, storage_path")
    .eq("contract_id", contractId)
    .eq("file_type", "contract");
  if (filesRes.error) throw filesRes.error;
  const files = (filesRes.data ?? []) as { id: string; storage_path: string }[];

  if (files.length > 0) {
    const paths = files.map((f) => f.storage_path);
    const rm = await supabase.storage.from(BUCKET).remove(paths);
    if (rm.error) throw rm.error;

    const delFiles = await supabase
      .from("customer_files")
      .delete()
      .in(
        "id",
        files.map((f) => f.id),
      );
    if (delFiles.error) throw delFiles.error;
  }

  // 2. Delete the contract row (contract_draws cascade).
  const delContract = await supabase.from("contracts").delete().eq("id", contractId);
  if (delContract.error) throw delContract.error;
}
