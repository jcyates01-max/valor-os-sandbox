// Shared estimate-name logic. The single source of truth for:
//   {Customer} | {Type}[ V{n}] | {Month Year}
// and the V2/V3 major-version bump used on collision. Both the create-
// estimate Setup step and the Duplicate flow import from here — do not
// re-derive naming elsewhere.

import { supabase } from "@/integrations/supabase/client";
import { JOB_TYPE_LABEL } from "@/lib/job-type";

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function suggestEstimateName(
  customerName: string | null,
  jobType: string | null | undefined,
): string {
  if (!customerName) return "";
  const now = new Date();
  const month = MONTHS[now.getMonth()];
  const year = now.getFullYear();
  const label =
    jobType === "Other"
      ? "Project"
      : JOB_TYPE_LABEL[jobType ?? ""] ?? jobType ?? "Project";
  return `${customerName} | ${label} | ${month} ${year}`;
}

export function parsePipeName(
  name: string,
): { left: string; mid: string; right: string } | null {
  const parts = name.split(" | ");
  if (parts.length !== 3) return null;
  return { left: parts[0], mid: parts[1], right: parts[2] };
}

export function stripMidVersion(mid: string): string {
  return mid.replace(/\s+V\d+$/, "");
}

/**
 * Return `base` if no estimate with that exact name exists, else bump the
 * major (V2, V3, ...) until unique. Used for both new-estimate creation and
 * duplication — the SAME collision path.
 *
 * @param base            the ideal name from suggestEstimateName().
 * @param currentEstimateId estimate id to ignore when checking (self-rename);
 *                        pass null for brand-new estimates.
 */
export async function uniqueEstimateName(
  base: string,
  currentEstimateId: string | null,
): Promise<string> {
  if (!base) return base;

  const parsed = parsePipeName(base);
  const buildCandidate = (n: number): string => {
    if (parsed) {
      const midRoot = stripMidVersion(parsed.mid);
      const midWithV = n <= 1 ? midRoot : `${midRoot} V${n}`;
      return `${parsed.left} | ${midWithV} | ${parsed.right}`;
    }
    const stripped = base.replace(/\s+(?:V\d+|\(\d+\))$/, "");
    return n <= 1 ? stripped : `${stripped} V${n}`;
  };

  const root = buildCandidate(1);
  const { data } = await supabase
    .from("estimates")
    .select("id, name")
    .eq("name", root)
    .limit(1);
  const conflict = (data ?? []).find((r) => r.id !== currentEstimateId);
  if (!conflict) return root;
  for (let i = 2; i < 100; i++) {
    const candidate = buildCandidate(i);
    const { data: d2 } = await supabase
      .from("estimates")
      .select("id, name")
      .eq("name", candidate)
      .limit(1);
    const c2 = (d2 ?? []).find((r) => r.id !== currentEstimateId);
    if (!c2) return candidate;
  }
  return root;
}
