import { supabase } from "@/integrations/supabase/client";

/**
 * Version labels are DERIVED, never stored. `estimates.name` carries at most
 * a MAJOR token (" V<n>") assigned at creation/duplicate time; minors come
 * from the ordinal position of a jobs row within the estimate.
 *
 * This module is the single source of truth for that derivation — do not
 * re-implement label math anywhere else.
 */

export function parseMajor(name: string | null | undefined): number {
  if (!name) return 1;
  const m = name.match(/\sV(\d+)(?:\.\d+)?(?=\s|$)/);
  return m ? Number(m[1]) || 1 : 1;
}

/** Remove any trailing " V2" / " V2.3" token from a stored name. */
export function stripVersionSuffix(name: string | null | undefined): string {
  return (name ?? "").replace(/\s+V\d+(?:\.\d+)?\s*$/, "").trim();
}

/** Label for the idx-th (0-based, created_at ascending) version of an estimate. */
export function versionLabelForIndex(major: number, idx: number): string {
  return idx <= 0 ? `V${major}` : `V${major}.${idx}`;
}

/** "Customer | Kitchen V2" + "V2.3" → "Customer | Kitchen V2.3" */
export function displayEstimateName(
  name: string | null | undefined,
  label: string | null | undefined,
): string {
  const base = stripVersionSuffix(name) || "Estimate";
  return label ? `${base} ${label}` : base;
}

export type EstimateLabelInfo = {
  major: number;
  /** jobs row id → derived label */
  labelByJobId: Map<string, string>;
  currentJobId: string | null;
  /** label of the current version (falls back to "V<major>") */
  currentLabel: string;
};

/** Label for a pinned job id, falling back to the current version's label. */
export function labelForJob(
  info: EstimateLabelInfo | undefined,
  jobId: string | null | undefined,
): string | null {
  if (!info) return null;
  if (jobId) return info.labelByJobId.get(jobId) ?? info.currentLabel;
  return info.currentLabel;
}

/**
 * Batched label derivation for list surfaces. One jobs query for every
 * estimate passed in.
 */
export async function fetchEstimateLabels(
  estimates: Array<{ id: string; name: string | null }>,
): Promise<Map<string, EstimateLabelInfo>> {
  const out = new Map<string, EstimateLabelInfo>();
  const ids = estimates.map((e) => e.id);
  if (ids.length === 0) return out;

  const { data } = await supabase
    .from("jobs")
    .select("id, estimate_id, created_at, is_current_version")
    .in("estimate_id", ids)
    .order("created_at", { ascending: true });

  const rows = (data ?? []) as Array<{
    id: string;
    estimate_id: string;
    created_at: string;
    is_current_version: boolean;
  }>;

  const byEstimate = new Map<string, typeof rows>();
  for (const r of rows) {
    const list = byEstimate.get(r.estimate_id) ?? [];
    list.push(r);
    byEstimate.set(r.estimate_id, list);
  }

  for (const est of estimates) {
    const major = parseMajor(est.name);
    const jobs = byEstimate.get(est.id) ?? [];
    const labelByJobId = new Map<string, string>();
    let currentJobId: string | null = null;
    let currentLabel = `V${major}`;
    jobs.forEach((j, idx) => {
      const label = versionLabelForIndex(major, idx);
      labelByJobId.set(j.id, label);
      if (j.is_current_version) {
        currentJobId = j.id;
        currentLabel = label;
      }
    });
    out.set(est.id, { major, labelByJobId, currentJobId, currentLabel });
  }
  return out;
}

export async function estimateVersionLabel(
  estimateId: string,
  jobId: string,
  estimateName: string | null,
): Promise<string> {
  const map = await fetchEstimateLabels([{ id: estimateId, name: estimateName }]);
  const info = map.get(estimateId);
  return info?.labelByJobId.get(jobId) ?? `V${parseMajor(estimateName)}`;
}
