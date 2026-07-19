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

export type EnsureEditableJobResult = {
  jobId: string;
  forked: boolean;
  banner?: string;
};

function parseMajor(name: string | null | undefined): number {
  if (!name) return 1;
  const m = name.match(/\sV(\d+)(?:\.\d+)?(?=\s|$)/);
  return m ? Number(m[1]) || 1 : 1;
}

async function versionLabel(
  estimateId: string,
  jobId: string,
  estimateName: string | null,
): Promise<string> {
  const major = parseMajor(estimateName);
  const { data } = await supabase
    .from("jobs")
    .select("id, created_at")
    .eq("estimate_id", estimateId)
    .order("created_at", { ascending: true });
  const rows = (data ?? []) as Array<{ id: string }>;
  const idx = rows.findIndex((r) => r.id === jobId);
  if (idx <= 0) return `V${major}`;
  return `V${major}.${idx}`;
}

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
  const fromLabel = await versionLabel(estimateId, jobId, estName);

  const newJobId = await cloneEstimateVersion(estimateId);

  // Re-read name — cloneEstimateVersion bumped it.
  const { data: renamed } = await supabase
    .from("estimates")
    .select("name")
    .eq("id", estimateId)
    .maybeSingle();
  const toLabel = await versionLabel(
    estimateId,
    newJobId,
    (renamed?.name as string | null) ?? estName,
  );

  const statusLabel = ESTIMATE_STATUS_LABEL[status] ?? status;
  return {
    jobId: newJobId,
    forked: true,
    banner: `${fromLabel} was ${statusLabel} — your edits created ${toLabel}.`,
  };
}
