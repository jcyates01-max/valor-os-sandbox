// Single source of truth for writing an estimate's status.
// Every status change MUST go through here so estimates.status_changed_at
// stays in sync — the copy-on-write forker (ensureEditableJob) reads that
// timestamp to decide whether an edit should fork a new minor version.

import { supabase } from "@/integrations/supabase/client";

export const ESTIMATE_STATUSES = [
  "draft",
  "sent",
  "approved",
  "scheduled",
  "completed",
  "archived",
  "lost",
] as const;

export type EstimateStatus = (typeof ESTIMATE_STATUSES)[number];

// Forward pipeline order (single-click "advance" chain).
export const ESTIMATE_STATUS_ORDER: EstimateStatus[] = [
  "draft",
  "sent",
  "approved",
  "scheduled",
  "completed",
];

// Terminal / off-pipeline statuses shown under a "More" control.
export const ESTIMATE_STATUS_TERMINAL: EstimateStatus[] = ["archived", "lost"];

// Statuses that require an explicit confirmation before applying.
export const ESTIMATE_STATUS_CONFIRM: ReadonlySet<EstimateStatus> = new Set([
  "approved",
  "scheduled",
  "completed",
  "archived",
  "lost",
]);

export function nextEstimateStatus(
  current: string | null | undefined,
): EstimateStatus | null {
  const cur = String(current ?? "draft").toLowerCase() as EstimateStatus;
  const idx = ESTIMATE_STATUS_ORDER.indexOf(cur);
  if (idx < 0 || idx >= ESTIMATE_STATUS_ORDER.length - 1) return null;
  return ESTIMATE_STATUS_ORDER[idx + 1];
}

export async function updateEstimateStatus(
  estimateId: string,
  next: EstimateStatus,
): Promise<{ status: string | null; status_changed_at: string | null }> {
  const { data, error } = await supabase
    .from("estimates")
    .update({ status: next, status_changed_at: new Date().toISOString() })
    .eq("id", estimateId)
    .select("status, status_changed_at")
    .single();
  if (error) throw new Error(error.message);
  return data as { status: string | null; status_changed_at: string | null };
}
