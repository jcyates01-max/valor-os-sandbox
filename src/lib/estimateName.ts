// Shared estimate-name logic. The single source of truth for:
//   {Customer} | {Type}[ V{n}]
// and the V2/V3 major-version bump used on collision. Both the create-
// estimate Setup step and the Duplicate flow import from here — do not
// re-derive naming elsewhere. There is intentionally NO date segment in
// generated names; legacy 3-part names ("... | Month Year") are still
// parsed for collision counting but never produced.

import { supabase } from "@/integrations/supabase/client";
import { JOB_TYPE_LABEL } from "@/lib/job-type";

export function suggestEstimateName(
  customerName: string | null,
  jobType: string | null | undefined,
): string {
  if (!customerName) return "";
  const label =
    jobType === "Other"
      ? "Project"
      : JOB_TYPE_LABEL[jobType ?? ""] ?? jobType ?? "Project";
  return `${customerName} | ${label}`;
}

/**
 * Parse a pipe name. Accepts:
 *   "A | B"          → { left: "A", mid: "B", right: null }  (current)
 *   "A | B | C"      → { left: "A", mid: "B", right: "C"  }  (legacy w/ date)
 */
export function parsePipeName(
  name: string,
): { left: string; mid: string; right: string | null } | null {
  const parts = name.split(" | ");
  if (parts.length === 2) return { left: parts[0], mid: parts[1], right: null };
  if (parts.length === 3) return { left: parts[0], mid: parts[1], right: parts[2] };
  return null;
}

export function stripMidVersion(mid: string): string {
  return mid.replace(/\s+V\d+$/, "");
}

/**
 * Return `base` when this customer has no other estimate of the SAME
 * project type; otherwise append " V{n}" where n = 1 + the highest major
 * token found across this customer's estimates of that type. Collision key
 * is (customer_id, job_type) only — no date is part of the name.
 *
 * Major-token parsing per existing name (checks the TRAILING token, which
 * for legacy 3-part names is on the mid segment, and for current 2-part
 * names is the mid segment itself):
 *   bare                 → 1
 *   trailing " V{k}"     → k
 *   trailing " V{k}.{m}" → k (minor ignored for majors)
 *   trailing " ({k})"    → k (legacy)
 *
 * Minor bumps (New Version / Restore / Apply) live in
 * derived at read time (src/lib/estimateVersionLabel.ts) and are NEVER
 * written into estimates.name.
 */
export async function uniqueEstimateName(
  base: string,
  currentEstimateId: string | null,
  opts?: { customerId: string | null; jobType: string | null | undefined },
): Promise<string> {
  if (!base) return base;

  const parsed = parsePipeName(base);
  const buildCandidate = (n: number): string => {
    if (parsed) {
      const midRoot = stripMidVersion(parsed.mid);
      const midWithV = n <= 1 ? midRoot : `${midRoot} V${n}`;
      return `${parsed.left} | ${midWithV}`;
    }
    const stripped = base.replace(/\s+(?:V\d+|\(\d+\))$/, "");
    return n <= 1 ? stripped : `${stripped} V${n}`;
  };

  if (!opts?.customerId || !opts?.jobType) {
    return buildCandidate(1);
  }

  const { data } = await supabase
    .from("estimates")
    .select("id, name")
    .eq("customer_id", opts.customerId)
    .eq("job_type", opts.jobType);

  const others = (data ?? []).filter((r) => r.id !== currentEstimateId);
  if (others.length === 0) return buildCandidate(1);

  const midTokenRe = /\sV(\d+)(?:\.\d+)?$/;
  const parenTokenRe = /\((\d+)\)\s*$/;
  let highest = 0;
  for (const r of others) {
    const nm = (r.name as string | null) ?? "";
    if (!nm) continue;
    const p = parsePipeName(nm);
    const midSeg = p ? p.mid : nm;
    let major = 1;
    const mV = midSeg.match(midTokenRe);
    if (mV) {
      major = Number(mV[1]);
    } else {
      const mP = nm.match(parenTokenRe);
      if (mP) major = Number(mP[1]);
    }
    if (Number.isFinite(major) && major > highest) highest = major;
  }
  return buildCandidate(highest + 1);
}
