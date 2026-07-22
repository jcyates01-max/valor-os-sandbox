// Enforces the "non-draft estimates fork before edit" rule.
//
// Rule: if an estimate's status is not 'draft', and its current jobs row
// was created BEFORE estimates.status_changed_at, then any edit must land
// on a fresh forked version — not the frozen post-status version. This
// helper is a no-op for drafts, and a no-op for non-drafts whose current
// version already post-dates the status change (so the fork happens ONCE
// per status change, not per save).
//
// Forking goes through the single shared cloneEstimateVersion path.

import { supabase } from "@/integrations/supabase/client";
import { cloneEstimateVersion } from "@/lib/cloneEstimateVersion";
import { ESTIMATE_STATUS_LABEL } from "@/lib/customer-stage";
import {
  estimateVersionLabel,
  parseMajor,
} from "@/lib/estimateVersionLabel";

export type EnsureEditableJobResult = {
  jobId: string;
  forked: boolean;
  banner?: string;
};

export async function ensureEditableJob(
  estimateId: string,
): Promise<EnsureEditableJobResult> {
  const { data: est, error: eErr } = await supabase
    .from("estimates")
    .select("status, status_changed_at, name")
    .eq("id", estimateId)
    .maybeSingle();
  if (eErr) throw new Error("estimate read failed: " + eErr.message);
  if (!est) throw new Error("Estimate not found.");

  const { data: job, error: jErr } = await supabase
    .from("jobs")
    .select("id, created_at")
    .eq("estimate_id", estimateId)
    .eq("is_current_version", true)
    .maybeSingle();
  if (jErr) throw new Error("jobs read failed: " + jErr.message);
  if (!job) throw new Error("No current job version found.");

  const jobId = (job as { id: string }).id;
  const status = String((est.status as string | null) ?? "draft").toLowerCase();
  const changedAt = est.status_changed_at as string | null;

  if (status === "draft" || !changedAt) return { jobId, forked: false };

  const jobCreated = new Date((job as { created_at: string }).created_at).getTime();
  const statusChanged = new Date(changedAt).getTime();
  if (Number.isFinite(jobCreated) && jobCreated >= statusChanged) {
    return { jobId, forked: false };
  }

  const estName = (est.name as string | null) ?? null;
  const fromLabel = await estimateVersionLabel(estimateId, jobId, estName);

  const newJobId = await cloneEstimateVersion(estimateId);

  // Re-read name — cloneEstimateVersion bumped it.
  const { data: renamed } = await supabase
    .from("estimates")
    .select("name")
    .eq("id", estimateId)
    .maybeSingle();
  const toLabel = await estimateVersionLabel(
    estimateId,
    newJobId,
    (renamed?.name as string | null) ?? estName,
  );

  const statusLabel = ESTIMATE_STATUS_LABEL[status] ?? status;
  let banner = `${fromLabel} was ${statusLabel} — your edits created ${toLabel}.`;
  if (status === "approved") {
    banner += ` ${fromLabel} remains the customer-approved version; ${toLabel} has not been customer-approved — a signed contract (or re-approval) will be needed for the new figures.`;
  }
  return {
    jobId: newJobId,
    forked: true,
    banner,
  };
}
