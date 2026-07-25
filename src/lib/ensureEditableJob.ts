// Copy-on-write for estimate versions.
//
// Rule: the FIRST actual change to the current version in an editing session
// forks a new minor via the shared cloneEstimateVersion service and applies
// the change there — regardless of estimate status (drafts included).
// Later changes in the same session stay on that minor, and a session that
// changes nothing creates nothing (this helper is only called from write
// paths). A version born in the current session (initial build flow, or a
// fork made a moment ago) is edited in place.

import { supabase } from "@/integrations/supabase/client";
import { cloneEstimateVersion, type ChildIdMap } from "@/lib/cloneEstimateVersion";
import { claimSessionJob, ownsSessionJob } from "@/lib/editSession";
import { ESTIMATE_STATUS_LABEL } from "@/lib/customer-stage";
import { estimateVersionLabel } from "@/lib/estimateVersionLabel";

export type EnsureEditableJobResult = {
  jobId: string;
  forked: boolean;
  banner?: string;
  /** old row id → new row id, per job_* child table (only when forked). */
  idMap?: ChildIdMap;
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

  // Already ours for this session (built here, or forked earlier in it).
  if (ownsSessionJob(estimateId, jobId)) return { jobId, forked: false };

  const status = String((est.status as string | null) ?? "draft").toLowerCase();
  const estName = (est.name as string | null) ?? null;
  const fromLabel = await estimateVersionLabel(estimateId, jobId, estName);

  const idMap: ChildIdMap = {};
  const newJobId = await cloneEstimateVersion(estimateId, undefined, idMap);
  claimSessionJob(estimateId, newJobId);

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

  let banner: string;
  if (status === "draft") {
    banner = `Your edits created ${toLabel}. ${fromLabel} is kept unchanged.`;
  } else {
    const statusLabel = ESTIMATE_STATUS_LABEL[status] ?? status;
    banner = `${fromLabel} was ${statusLabel} — your edits created ${toLabel}.`;
    if (status === "approved") {
      banner += ` ${fromLabel} remains the customer-approved version; ${toLabel} has not been customer-approved — a signed contract (or re-approval) will be needed for the new figures.`;
    }
  }

  return { jobId: newJobId, forked: true, banner, idMap };
}
