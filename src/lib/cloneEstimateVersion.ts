import { supabase } from "@/integrations/supabase/client";

// Job-scoped child tables. Order does not matter for inserts (they only
// reference jobs), but keep the list exhaustive — a missing table would
// silently drop data from the clone.
const JOB_CHILD_TABLES = [
  "job_cabinets",
  "job_backwalls",
  "job_columns",
  "job_backsplashes",
  "job_countertop_selection",
  "job_manual_inputs",
  "job_electric",
  "job_electric_addons",
  "job_gas",
  "job_plumbing",
  "job_labor",
  "job_appliances",
  "job_secondary_finishes",
  "job_categories",
  "hdpe_job_inputs",
] as const;

// Columns we never carry across into the new row — PK/timestamps are
// server-generated.
const STRIP_KEYS = new Set(["id", "created_at", "updated_at"]);

function stripRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (STRIP_KEYS.has(k)) continue;
    out[k] = v;
  }
  return out;
}

/**
 * Bump the MINOR version segment in an estimate name.
 * Naming schema: "Customer Name | Project Type [version] | Month Year".
 *  - no token           → insert " V1.1"
 *  - existing " V{n}"   → replace with " V{n}.1"
 *  - existing " V{n}.{m}" → replace with " V{n}.{m+1}"
 * Majors (V2, V3, ...) are reserved for new-estimate collisions and are
 * NOT bumped here. Legacy names (no pipe format) fall back to a trailing
 * minor-bumped token.
 */
export function bumpEstimateVersionMinor(name: string): string {
  const tokenRe = /\s+V(\d+)(?:\.(\d+))?$/;
  const bumpSegment = (seg: string): string => {
    const m = seg.match(tokenRe);
    if (m) {
      const major = Number(m[1]);
      const minor = Number(m[2] ?? 0);
      return seg.replace(tokenRe, ` V${major}.${minor + 1}`);
    }
    return `${seg} V1.1`;
  };

  const parts = name.split(" | ");
  if (parts.length === 3) {
    // Legacy 3-part name ("... | Month Year") — bump mid, keep date tail.
    const [left, mid, right] = parts;
    return `${left} | ${bumpSegment(mid)} | ${right}`;
  }
  if (parts.length === 2) {
    const [left, mid] = parts;
    return `${left} | ${bumpSegment(mid)}`;
  }
  return bumpSegment(name);
}


/**
 * Maps source child-row ids to their clone's ids, per table:
 *   { job_cabinets: { "<old-id>": "<new-id>" } }
 * Callers holding row ids in local state use this to re-point after a fork.
 */
export type ChildIdMap = Record<string, Record<string, string>>;

/**
 * Copy a jobs row (with all job_* children AND line_items) into a NEW jobs
 * row. Manual lines and every display/override field are preserved exactly;
 * no recompute. Overrides let callers set the target estimate_id,
 * version_number, and is_current_version.
 *
 * Failure-safe: if any child/line insert fails, the just-inserted jobs row
 * and any partial children are cleaned up before throwing.
 *
 * @returns id of the newly inserted jobs row.
 */
export async function copyJobWithChildren(
  sourceJobId: string,
  overrides: {
    estimate_id?: string;
    version_number?: number;
    is_current_version?: boolean;
  },
  idMapOut?: ChildIdMap,
): Promise<string> {

  const { data: src, error: srcErr } = await supabase
    .from("jobs")
    .select("*")
    .eq("id", sourceJobId)
    .maybeSingle();
  if (srcErr) throw new Error("jobs source read failed: " + srcErr.message);
  if (!src) throw new Error("Source job row not found.");

  const payload: Record<string, unknown> = stripRow(src as Record<string, unknown>);
  if (overrides.estimate_id !== undefined) payload.estimate_id = overrides.estimate_id;
  if (overrides.version_number !== undefined) payload.version_number = overrides.version_number;
  if (overrides.is_current_version !== undefined) {
    payload.is_current_version = overrides.is_current_version;
  }

  const { data: inserted, error: insErr } = await supabase
    .from("jobs")
    .insert(payload)
    .select("id")
    .single();
  if (insErr) throw new Error("jobs insert failed: " + insErr.message);
  const newJobId = (inserted as { id: string }).id;

  const cleanup = async () => {
    try {
      await supabase.from("line_items").delete().eq("job_id", newJobId);
    } catch {
      /* swallow */
    }
    for (const t of JOB_CHILD_TABLES) {
      try {
        await supabase.from(t).delete().eq("job_id", newJobId);
      } catch {
        /* swallow */
      }
    }
    try {
      await supabase.from("jobs").delete().eq("id", newJobId);
    } catch {
      /* swallow */
    }
  };

  try {
    for (const table of JOB_CHILD_TABLES) {
      const { data: rows, error: rErr } = await supabase
        .from(table)
        .select("*")
        .eq("job_id", sourceJobId);
      if (rErr) throw new Error(`${table} read failed: ${rErr.message}`);
      if (!rows || rows.length === 0) continue;
      const payloadChildren = (rows as Array<Record<string, unknown>>).map((r) => {
        const out = stripRow(r);
        out.job_id = newJobId;
        return out;
      });
      const { data: insertedChildren, error: iErr } = await supabase
        .from(table)
        .insert(payloadChildren)
        .select("id");
      if (iErr) throw new Error(`${table} insert failed: ${iErr.message}`);
      if (idMapOut) {
        const newIds = (insertedChildren ?? []) as Array<{ id: string }>;
        const map: Record<string, string> = idMapOut[table] ?? {};
        (rows as Array<Record<string, unknown>>).forEach((r, i) => {
          const oldId = r.id as string | undefined;
          const newId = newIds[i]?.id;
          if (oldId && newId) map[oldId] = newId;
        });
        idMapOut[table] = map;
      }

    }

    const { data: liRows, error: liErr } = await supabase
      .from("line_items")
      .select("*")
      .eq("job_id", sourceJobId);
    if (liErr) throw new Error("line_items read failed: " + liErr.message);
    if (liRows && liRows.length > 0) {
      const liPayload = (liRows as Array<Record<string, unknown>>).map((r) => {
        const out = stripRow(r);
        out.job_id = newJobId;
        return out;
      });
      const { data: insertedLines, error: iErr } = await supabase
        .from("line_items")
        .insert(liPayload)
        .select("id");
      if (iErr) throw new Error("line_items insert failed: " + iErr.message);
      if (idMapOut) {
        const newIds = (insertedLines ?? []) as Array<{ id: string }>;
        const map: Record<string, string> = idMapOut.line_items ?? {};
        (liRows as Array<Record<string, unknown>>).forEach((r, i) => {
          const oldId = r.id as string | undefined;
          const newId = newIds[i]?.id;
          if (oldId && newId) map[oldId] = newId;
        });
        idMapOut.line_items = map;
      }

    }
  } catch (err) {
    await cleanup();
    throw err;
  }

  return newJobId;
}


/**
 * Clone the CURRENT jobs row for `estimateId` — plus all job_* child tables
 * and its line_items — into a new jobs row, then flip is_current_version so
 * the new row becomes current. Bumps the estimate name's V-segment.
 *
 * Failure-safe order (no client-side transactions):
 *   1. Insert new jobs row + children + line_items (via copyJobWithChildren)
 *   2. Flip flags: old → false, new → true
 *   3. Rename estimate
 * If step 1 fails, current version is untouched (copyJobWithChildren cleans
 * up its own partial writes). If the flip fails after step 1, we try to
 * restore the old row as current.
 *
 * @returns the id of the newly-current jobs row.
 */
export async function cloneEstimateVersion(
  estimateId: string,
  fromJobId?: string,
  idMapOut?: ChildIdMap,
): Promise<string> {

  // 1. Load current job — needed for name/version_number bump and for the
  //    flip step, regardless of which version we clone content from.
  const { data: cur, error: curErr } = await supabase
    .from("jobs")
    .select("*")
    .eq("estimate_id", estimateId)
    .eq("is_current_version", true)
    .maybeSingle();
  if (curErr) throw new Error("jobs read failed: " + curErr.message);
  if (!cur) throw new Error("No current job version found for estimate.");

  const curRow = cur as Record<string, unknown>;
  const oldJobId = curRow.id as string;
  const curVersion = Number(curRow.version_number ?? 1);
  const newVersion = curVersion + 1;

  // Source version we actually clone content from. Defaults to the current row.
  let sourceJobId = oldJobId;
  if (fromJobId && fromJobId !== oldJobId) {
    const { data: src, error: srcErr } = await supabase
      .from("jobs")
      .select("id")
      .eq("id", fromJobId)
      .eq("estimate_id", estimateId)
      .maybeSingle();
    if (srcErr) throw new Error("jobs source read failed: " + srcErr.message);
    if (!src) throw new Error("Source version not found for estimate.");
    sourceJobId = fromJobId;
  }

  const newJobId = await copyJobWithChildren(sourceJobId, {
    version_number: newVersion,
    is_current_version: false,
  }, idMapOut);


  // Cleanup helper for post-copy failures (flip step). copyJobWithChildren
  // already handles its own partial-insert cleanup, but if the flip fails
  // we must roll back the fully-inserted new job + children + line_items.
  const cleanupNewJob = async () => {
    try {
      await supabase.from("line_items").delete().eq("job_id", newJobId);
    } catch { /* swallow */ }
    for (const t of JOB_CHILD_TABLES) {
      try {
        await supabase.from(t).delete().eq("job_id", newJobId);
      } catch { /* swallow */ }
    }
    try {
      await supabase.from("jobs").delete().eq("id", newJobId);
    } catch { /* swallow */ }
  };

  // 4. Flip flags — old off first, then new on (only one is_current_version=true allowed).
  const { error: offErr } = await supabase
    .from("jobs")
    .update({ is_current_version: false })
    .eq("id", oldJobId);
  if (offErr) {
    await cleanupNewJob();
    throw new Error("jobs flip (old→false) failed: " + offErr.message);
  }
  const { error: onErr } = await supabase
    .from("jobs")
    .update({ is_current_version: true })
    .eq("id", newJobId);
  if (onErr) {
    // Restore old row as current so the estimate is not left version-less.
    try {
      await supabase
        .from("jobs")
        .update({ is_current_version: true })
        .eq("id", oldJobId);
    } catch {
      /* swallow */
    }
    await cleanupNewJob();
    throw new Error("jobs flip (new→true) failed: " + onErr.message);
  }

  // 5. Bump estimate name.
  const { data: estRow, error: eErr } = await supabase
    .from("estimates")
    .select("name")
    .eq("id", estimateId)
    .maybeSingle();
  if (eErr) throw new Error("estimates read failed: " + eErr.message);
  const oldName = (estRow?.name as string | null) ?? "";
  if (oldName) {
    const nextName = bumpEstimateVersionMinor(oldName);
    if (nextName !== oldName) {
      const { error: uErr } = await supabase
        .from("estimates")
        .update({ name: nextName })
        .eq("id", estimateId);
      if (uErr) throw new Error("estimates rename failed: " + uErr.message);
    }
  }

  return newJobId;
}
