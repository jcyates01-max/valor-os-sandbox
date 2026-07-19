// Duplicate an estimate to any customer. Creates a new estimates row and
// faithfully copies the SOURCE estimate's CURRENT jobs version (row +
// job_* children + line_items) as the new estimate's single version, using
// the shared copyJobWithChildren core. Naming goes through the shared
// suggest/uniqueEstimateName path — no parallel naming logic.
//
// No files copy, no contracts copy. Margin override rides along with the
// jobs row (jobs.markup_override_pct is copied by copyJobWithChildren).

import { supabase } from "@/integrations/supabase/client";
import { copyJobWithChildren } from "@/lib/cloneEstimateVersion";

export async function duplicateEstimate(args: {
  sourceEstimateId: string;
  targetCustomerId: string;
  name: string;
}): Promise<{ newEstimateId: string }> {
  const { sourceEstimateId, targetCustomerId, name } = args;

  // 1. Read source estimate (fields carried over) + its current job id.
  const [{ data: srcEst, error: srcErr }, { data: srcJob, error: jobErr }] =
    await Promise.all([
      supabase
        .from("estimates")
        .select("job_type, home_model")
        .eq("id", sourceEstimateId)
        .maybeSingle(),
      supabase
        .from("jobs")
        .select("id")
        .eq("estimate_id", sourceEstimateId)
        .eq("is_current_version", true)
        .maybeSingle(),
    ]);
  if (srcErr) throw new Error("source estimate read failed: " + srcErr.message);
  if (!srcEst) throw new Error("Source estimate not found.");
  if (jobErr) throw new Error("source job read failed: " + jobErr.message);
  if (!srcJob) throw new Error("Source estimate has no current version.");

  const src = srcEst as { job_type: string | null; home_model: string | null };
  const sourceJobId = (srcJob as { id: string }).id;

  // 2. Insert new estimates row. duplicated_from_estimate_id points back.
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Estimate name is required.");
  const { data: ins, error: insErr } = await supabase
    .from("estimates")
    .insert({
      customer_id: targetCustomerId,
      name: trimmed,
      job_type: src.job_type,
      home_model: src.home_model,
      status: "draft",
      status_changed_at: new Date().toISOString(),
      duplicated_from_estimate_id: sourceEstimateId,
    })

    .select("id")
    .single();
  if (insErr) throw new Error("estimates insert failed: " + insErr.message);
  const newEstimateId = (ins as { id: string }).id;

  // 3. Copy the source current job into the new estimate as version 1 current.
  //    On failure, remove the just-created estimate so we don't leave an
  //    orphaned name/collision behind.
  try {
    await copyJobWithChildren(sourceJobId, {
      estimate_id: newEstimateId,
      version_number: 1,
      is_current_version: true,
    });
  } catch (err) {
    try {
      await supabase.from("estimates").delete().eq("id", newEstimateId);
    } catch {
      /* swallow */
    }
    throw err;
  }

  return { newEstimateId };
}
